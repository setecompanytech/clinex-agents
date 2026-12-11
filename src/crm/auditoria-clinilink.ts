import { estado } from './banco.js';
import { agendamentos, orcamentos, type AgendamentoCrm } from './clinilink.js';
import type { Lead } from './motor.js';
import { chaveFone } from './whatsapp.js';
import { UNIDADES_CLINEX } from './pipeline/ingestao.js';
import { classeDaEtapa, diaBRT, ehGanho, etapaHist } from './pipeline/regras.js';
import type { Atribuicao, Funil } from './pipeline/tipos.js';

/**
 * Auditoria (SÓ LEITURA) pedida em 11/12/2026: o CRM guarda o dia em que o card foi arrastado para Convertido, não o dia em que o
 * paciente pagou ou foi atendido. Aqui a agenda do Clinilink do período (quem veio, pagou ou foi atendido) é cruzada pelo telefone
 * com os leads e cards do CRM: se o CRM falou com a pessoa antes, em que coluna o card está e quando (e por quem) ele entrou em
 * Convertido. Não move nada, não grava nada e não manda mensagem a ninguém.
 */

const PAGOS = new Set(['quitado', 'checkin', 'atendido']);
const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

/** No máximo `n` chamadas ao Clinilink ao mesmo tempo (o servidor dele é pequeno). */
async function emFila<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) { const k = i++; out[k] = await f(xs[k]); } }));
  return out;
}

function agrupar<T>(xs: T[], chave: (x: T) => string | undefined) {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = chave(x); if (!k) continue; const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return m;
}

function resumoLead(l: Lead, dia: string) {
  const ate = l.eventos.filter((e) => diaBRT(e.quando) <= dia);
  const contatos = ate.filter((e) => e.tipo === 'contato'), respostas = ate.filter((e) => e.tipo === 'resposta');
  const ult = contatos.at(-1);
  return {
    id: l.id, nome: l.nome, fonte: l.fonte ?? null, status: l.status, statusDesde: l.statusDesde, criadoEm: l.criadoEm, cardId: l.cardId ?? null,
    contatosAteODia: contatos.length, respostasAteODia: respostas.length,
    primeiroContato: contatos[0]?.quando ?? null, ultimoContatoAteODia: ult?.quando ?? null,
    ultimoContatoPor: ult ? (ult.atendente ?? (ult.auto ? 'IA' : null)) : null,
  };
}

function resumoCard(a: Atribuicao, f: Funil | undefined, servicos: string[], statusClinilink: Map<string, string>) {
  const s = a.ultimoSnapshot, orcados = new Set((s.itens ?? []).map(norm));
  const entradas = f ? a.historico.flatMap((m) => {
    const st = etapaHist(f, (m.stageId ?? m.para) as string);
    return st && ehGanho(classeDaEtapa(st.label)) ? [{ em: m.em, coluna: st.label, por: m.por ?? null, manual: m.manual }] : [];
  }) : [];
  return {
    cardId: a.cardId, funil: f?.nome ?? null, dimensao: f?.dimensao ?? null, codigo: s.codigo ?? null, criadoEm: s.criadoEm ?? null, valor: s.valor,
    coluna: (f && etapaHist(f, a.stageId)?.label) ?? null, caseStatus: a.caseStatus, itens: s.itens ?? [],
    orcado: servicos.some((x) => orcados.has(norm(x))),
    statusClinilink: statusClinilink.get(a.cardId) ?? null,
    entradasEmConvertido: entradas,
  };
}

export async function auditarAgendaClinilink(de: string, ate: string) {
  const ags: AgendamentoCrm[] = (await Promise.all(UNIDADES_CLINEX.map((u) =>
    agendamentos({ unidadeId: u.id, dataInicial: de, dataFinal: ate }).then((xs) => xs.map((x) => ({ ...x, unidade: x.unidade ?? u })))))).flat();

  const leadsPorFone = agrupar(estado.leads.filter((l) => !l.demo), (l) => (l.telefone ? chaveFone(l.telefone) : undefined));
  const cardsPorFone = agrupar(estado.pipelines.atribuicoes, (a) => (a.ultimoSnapshot?.contato ? chaveFone(a.ultimoSnapshot.contato) : undefined));
  const funis = new Map(estado.pipelines.funis.map((f) => [f.id, f] as const));

  // status atual no Clinilink dos orçamentos ligados a quem veio (um pedido por dia de criação, 4 por vez)
  const fones = new Set(ags.map((x) => (x.paciente?.telefone ? chaveFone(x.paciente.telefone) : '')).filter(Boolean));
  const orcCards = [...fones].flatMap((k) => cardsPorFone.get(k) ?? []).filter((a) => funis.get(a.funilId)?.dimensao === 'orcamento');
  const dias = [...new Set(orcCards.map((a) => (a.ultimoSnapshot.criadoEm ? diaBRT(a.ultimoSnapshot.criadoEm) : '')).filter(Boolean))].sort().slice(-60);
  const statusClinilink = new Map<string, string>();
  let orcamentosConferidos = true;
  try {
    const lotes = await emFila(dias, 4, (d) => orcamentos({ dataInicial: d, dataFinal: d }));
    for (const o of lotes.flat()) statusClinilink.set(o.orcamentoId, o.status);
  } catch (e) { orcamentosConferidos = false; console.error('[crm] auditoria: orçamentos do Clinilink falharam:', (e as Error).message); }

  const itens = ags.map((x) => {
    const dia = diaBRT(x.dataHora), k = x.paciente?.telefone ? chaveFone(x.paciente.telefone) : '';
    const servicos = (x.procedimentos ?? []).map((p) => p.nome ?? '').filter(Boolean);
    return {
      agendamentoId: x.agendamentoId, dia, dataHora: x.dataHora, status: String(x.status ?? '').toLowerCase(), pago: PAGOS.has(String(x.status ?? '').toLowerCase()),
      unidade: x.unidade?.nome ?? null, paciente: x.paciente?.nome ?? null, valorTotal: x.valorTotal ?? null, servicos, profissional: x.profissional?.nome ?? null,
      leads: (k ? leadsPorFone.get(k) ?? [] : []).map((l) => resumoLead(l, dia)),
      cards: (k ? cardsPorFone.get(k) ?? [] : []).map((a) => resumoCard(a, funis.get(a.funilId), servicos, statusClinilink)),
    };
  }).sort((a, b) => a.dataHora.localeCompare(b.dataHora));

  const porStatus: Record<string, number> = {};
  for (const x of itens) porStatus[x.status] = (porStatus[x.status] ?? 0) + 1;
  return { de, ate, geradoEm: new Date().toISOString(), total: itens.length, porStatus, orcamentosConferidos, itens };
}
