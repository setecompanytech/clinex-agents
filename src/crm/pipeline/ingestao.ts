import { agendamentos, orcamentos, type AgendamentoCrm, type OrcamentoCrm } from '../clinilink.js';
import { diaBRT, diffDia, funisPadrao, somaDia, topo } from './regras.js';
import { FunilError, type Atribuicao, type CardSnap, type EstadoFunis, type Funil } from './tipos.js';

/**
 * Ingestão do Clinilink (documento seção 4.1). Regras que valem sempre:
 *  - só a rotina cria cards nos funis de Orçamento e No-show; a tela nunca cria;
 *  - janela padrão = anteontem + ontem (America/Sao_Paulo), nunca o dia atual;
 *  - idempotente: card que já existe (em qualquer coluna, até removido) nunca é movido, reaberto nem alterado,
 *    exceto o topo de funil, que ainda reflete o dado vivo, e a etiqueta de status dos demais.
 */

/** Ids das unidades do Clinilink (agendamentos exigem uma chamada por unidade). Descobertos na API real. */
export const UNIDADES_CLINEX = [
  { id: 'ee920324-ad7a-4f5e-b407-e8c1cc84e75c', nome: 'CLINEX GUAMÁ' },
  { id: 'd209b2e7-4777-42b3-b28b-c5a82fcf82d4', nome: 'CLINEX TELEGRAFO' },
];

export type Janela = { de: string; ate: string };
export const janelaPadrao = (agora: Date): Janela => { const hoje = diaBRT(agora); return { de: somaDia(hoje, -2), ate: somaDia(hoje, -1) }; };
/** Orçamentos: só até ONTEM, como as faltas (pedido do usuário em 17/12/2026, que desfaz o de 09/12). O orçamento criado hoje NUNCA entra
 *  no Pipeline durante o dia: entra na rotina da madrugada (03:00), depois do fim do dia, e o time trabalha no dia seguinte (Em aberto do
 *  dia + Msg 1 às 08:30 do D1). Vale também para a sincronização manual: ver semHoje. */
export const janelaOrcamentos = (agora: Date): Janela => janelaPadrao(agora);
/** Corta a janela de orçamentos em ontem, seja qual for o pedido; null quando nada dela é de antes de hoje (aí não busca orçamento). */
export function semHoje(j: Janela, agora: Date): Janela | null {
  const ontem = somaDia(diaBRT(agora), -1), ate = j.ate > ontem ? ontem : j.ate;
  return j.de > ate ? null : { de: j.de, ate };
}

/** Corpo opcional da chamada manual: { dia } ou { de, ate } (máximo 60 dias). */
export function janelaDoPedido(agora: Date, corpo: unknown): Janela {
  const b = (corpo ?? {}) as { dia?: string; de?: string; ate?: string };
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  if (b.dia !== undefined) { if (!ok(b.dia)) throw new FunilError('janela', 'Dia inválido: use AAAA-MM-DD.'); return { de: b.dia, ate: b.dia }; }
  if (b.de !== undefined || b.ate !== undefined) {
    if (!ok(b.de) || !ok(b.ate)) throw new FunilError('janela', 'Informe "de" e "ate" no formato AAAA-MM-DD.');
    if (b.de! > b.ate!) throw new FunilError('janela', 'A data inicial é depois da final.');
    if (diffDia(b.de!, b.ate!) > 59) throw new FunilError('janela', 'A janela máxima é de 60 dias.');
    return { de: b.de!, ate: b.ate! };
  }
  return janelaPadrao(agora);
}

// ------------------------------------------------------------------------------------------------ mapeamento para o card

export function snapDeOrcamento(o: OrcamentoCrm): CardSnap {
  // o Clinilink manda cada item como texto simples (formato atual) ou como objeto com o nome do serviço
  const itens = (o.itens ?? []).map((i) => (typeof i === 'string' ? i : String(i?.nome ?? i?.servico ?? i?.descricao ?? '')).trim()).filter(Boolean);
  return {
    id: o.orcamentoId, codigo: o.codigo, paciente: o.paciente?.nome ?? 'Sem nome', contato: o.paciente?.telefone,
    subtitulo: itens.slice(0, 2).join(' · ') + (itens.length > 2 ? ` +${itens.length - 2}` : ''),
    valor: Number(o.valorLiquido ?? o.valorBruto ?? 0) || 0, itens, criadoEm: o.criadoEm, unidade: o.unidade?.nome, status: o.status,
    convenio: o.convenio, origem: o.origem, prioridade: o.prioridade, observacao: o.observacao,
  };
}
export function snapDeAgendamento(a: AgendamentoCrm): CardSnap {
  const procs = (a.procedimentos ?? []).map((p) => p.nome).filter(Boolean);
  return {
    id: a.agendamentoId, paciente: a.paciente?.nome ?? 'Sem nome', contato: a.paciente?.telefone,
    subtitulo: [procs.join(' · '), a.profissional?.nome].filter(Boolean).join(' — '),
    valor: Number(a.valorTotal ?? 0) || 0, itens: procs, criadoEm: a.dataHora, unidade: a.unidade?.nome, status: a.status, observacao: a.observacao,
  };
}

// ------------------------------------------------------------------------------------------------ combo: um card só

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const unicos = (xs: (string | undefined)[]) => [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))];

/**
 * No Clinilink cada serviço de um combo é um agendamento próprio. Quando o paciente falta, o combo não pode virar vários
 * cards "como se fossem vários serviços": agendamentos do MESMO paciente, na MESMA unidade e no MESMO horário viram UM card,
 * com todos os serviços, o valor somado e os ids de origem em agendamentoIds.
 * Id do card = o de um agendamento que já é card (assim a rotina não duplica); sem nenhum, o menor id do grupo.
 * Se mais de um agendamento do grupo já virou card separado (cards antigos, de antes do agrupamento), não mexe neles:
 * seguem como estão, para nunca contar o mesmo valor duas vezes.
 */
export function snapsDeAgendamentos(ags: AgendamentoCrm[], jaCards: Iterable<CardSnap> = []): CardSnap[] {
  const cards = [...jaCards], porId = new Map<string, CardSnap>();
  for (const c of cards) { porId.set(c.id, c); for (const i of c.agendamentoIds ?? []) if (!porId.has(i)) porId.set(i, c); }
  const grupos = new Map<string, AgendamentoCrm[]>(), saida: CardSnap[] = [], ordem: (CardSnap | string)[] = [];
  for (const a of ags) {
    const nome = semAcento(a.paciente?.nome ?? '');
    if (!nome || nome === 'SEM NOME' || !a.dataHora) { ordem.push(snapDeAgendamento(a)); continue; }
    const k = [nome, semAcento(a.unidade?.nome ?? ''), String(a.dataHora).slice(0, 16)].join('|');
    if (!grupos.has(k)) { grupos.set(k, []); ordem.push(k); }
    grupos.get(k)!.push(a);
  }
  for (const o of ordem) {
    if (typeof o !== 'string') { saida.push(o); continue; }
    const g = grupos.get(o)!.sort((x, y) => String(x.agendamentoId).localeCompare(String(y.agendamentoId)));
    if (g.length === 1) {
      const c = porId.get(g[0].agendamentoId);
      if (c && c.id !== g[0].agendamentoId) continue; // este serviço já está dentro de um card de combo
      saida.push(snapDeAgendamento(g[0])); continue;
    }
    const ids = g.map((x) => x.agendamentoId);
    const emCard = new Set(ids.map((i) => porId.get(i)?.id).filter((x): x is string => !!x));
    if (emCard.size > 1) { for (const x of g) saida.push(snapDeAgendamento(x)); continue; } // cards antigos separados: ficam como estão
    const id = [...emCard][0] ?? ids[0];
    const snaps = g.map(snapDeAgendamento);
    const itens = unicos(snaps.flatMap((s) => s.itens));
    const profs = unicos(g.map((x) => x.profissional?.nome));
    const base = snaps[0];
    saida.push({
      ...base, id, itens, valor: Math.round(snaps.reduce((t, s) => t + s.valor, 0) * 100) / 100,
      subtitulo: [itens.join(' · '), profs.join(' · ')].filter(Boolean).join(' — '),
      observacao: unicos(snaps.map((s) => s.observacao)).join(' | ') || undefined, agendamentoIds: ids,
    });
  }
  return saida;
}

// ------------------------------------------------------------------------------------------------ gravação idempotente

/** O funil que recebe os cards da rotina: pelo `dimensao` (+ nome no de orçamento); o mais antigo se houver mais de um. */
export function funilDestino(est: EstadoFunis, dimensao: 'orcamento' | 'agendamento', agora: Date): Funil {
  const doTipo = est.funis.filter((f) => f.dimensao === dimensao).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  const achado = (dimensao === 'orcamento' ? doTipo.find((f) => /or[cç]amentos? em aberto/i.test(f.nome)) : undefined) ?? doTipo[0];
  if (achado) return achado;
  const novo = funisPadrao(agora).find((f) => f.dimensao === dimensao)!;
  est.funis.push(novo);
  return novo;
}

export type ResultadoIngestao = { buscados: number; criados: number; ignorados: number; atualizados: number };

export function ingerir(est: EstadoFunis, f: Funil, snaps: CardSnap[], agora: Date): ResultadoIngestao {
  const existentes = new Map<string, Atribuicao>();
  for (const a of est.atribuicoes) if (a.funilId === f.id) existentes.set(a.cardId, a);
  const t = topo(f);
  const vistos = new Set<string>();
  let criados = 0, ignorados = 0, atualizados = 0;
  for (const s of snaps) {
    if (!s.id || vistos.has(s.id)) { ignorados++; continue; }
    vistos.add(s.id);
    const a = existentes.get(s.id);
    if (a) {
      // card existente nunca é movido nem reaberto. No topo (ainda não trabalhado) acompanha o dado vivo;
      // fora dele só a etiqueta de status muda (o resto fica congelado).
      if (a.caseStatus !== 'removido') {
        if (a.stageId === t.id) {
          // se o Clinilink passou a mandar o orçamento sem a lista de serviços, mantém os que já tínhamos (não apaga o que a equipe via)
          const novo = !s.itens.length && a.ultimoSnapshot.itens.length ? { ...s, itens: a.ultimoSnapshot.itens, subtitulo: a.ultimoSnapshot.subtitulo ?? s.subtitulo } : s;
          if (JSON.stringify(a.ultimoSnapshot) !== JSON.stringify(novo)) { a.ultimoSnapshot = novo; atualizados++; }
        }
        else if (a.ultimoSnapshot.status !== s.status || (!a.ultimoSnapshot.itens.length && s.itens.length)) {
          // fora do topo o card é congelado: só a etiqueta de status muda e, se ele ficou sem os serviços do orçamento, eles são repostos
          const semItens = !a.ultimoSnapshot.itens.length && s.itens.length;
          a.ultimoSnapshot = { ...a.ultimoSnapshot, status: s.status, ...(semItens ? { itens: s.itens, subtitulo: s.subtitulo } : {}) }; atualizados++;
        }
      }
      ignorados++;
      continue;
    }
    est.atribuicoes.push({
      funilId: f.id, cardId: s.id, stageId: t.id, enteredAt: agora.toISOString(), manual: false,
      historico: [{ stageId: t.id, em: agora.toISOString(), manual: false }],
      originSnapshot: s, ultimoSnapshot: s, originStatus: s.status, caseStatus: 'aberto',
    });
    criados++;
  }
  f.ultimaIngestaoDia = diaBRT(agora);
  return { buscados: snaps.length, criados, ignorados, atualizados };
}

/** Cards do funil que ficaram sem os serviços do orçamento (e quando o mais antigo deles foi criado, no máximo 60 dias atrás). */
export function cardsSemServicos(est: EstadoFunis, f: Funil, agora: Date): { ids: Set<string>; de: string } | null {
  const sem = est.atribuicoes.filter((a) => a.funilId === f.id && a.caseStatus !== 'removido' && !a.ultimoSnapshot.itens.length);
  if (!sem.length) return null;
  const limite = somaDia(diaBRT(agora), -60);
  const de = sem.map((a) => (a.ultimoSnapshot.criadoEm ? diaBRT(new Date(a.ultimoSnapshot.criadoEm)) : limite)).reduce((m, d) => (d < m ? d : m));
  return { ids: new Set(sem.map((a) => a.cardId)), de: de < limite ? limite : de };
}
/** Só repõe os serviços dos cards que estavam sem eles; não cria nem move nada. Devolve quantos foram reparados. */
export function reporServicos(est: EstadoFunis, f: Funil, snaps: CardSnap[]): number {
  const porId = new Map(snaps.filter((s) => s.itens.length).map((s) => [s.id, s]));
  let n = 0;
  for (const a of est.atribuicoes) {
    if (a.funilId !== f.id || a.caseStatus === 'removido' || a.ultimoSnapshot.itens.length) continue;
    const s = porId.get(a.cardId); if (!s) continue;
    a.ultimoSnapshot = { ...a.ultimoSnapshot, itens: s.itens, subtitulo: s.subtitulo ?? a.ultimoSnapshot.subtitulo }; n++;
  }
  return n;
}

// ------------------------------------------------------------------------------------------------ rotina (busca + grava)

export type Sincronizacao = { janela: Janela; orcamentos?: ResultadoIngestao; agendamentos?: ResultadoIngestao; convertidos?: { movidos: number; repetidos: number }; erros: string[] };

/**
 * A rodada da IA precisa dos orçamentos de ontem JÁ no CRM: card que entra um dia depois vira "passo atrasado" e ela não envia.
 * Em 29/11 os orçamentos de sábado não entraram na rotina das 03:00 e só chegaram no dia seguinte. Por isso, antes da primeira
 * rodada do dia (a partir das 7h) sincroniza de novo, mesmo que a rotina tenha rodado; se deu erro, tenta outra vez em 30 min.
 */
/** Da 7h às 19h o Clinilink é relido de hora em hora (com erro, depois de 30 min): atualiza o status dos cards e tira do Em aberto quem
 *  já converteu. NÃO traz orçamento de hoje (janelaOrcamentos/semHoje): esse só entra na rotina da madrugada. */
export const SINCRONIA_MS = 60 * 60_000;
export function precisaSincronizar(rotina: { ultimaExecucao?: string; erro?: string }, agora: Date): boolean {
  const corte = Date.parse(`${diaBRT(agora)}T07:00:00-03:00`), fim = Date.parse(`${diaBRT(agora)}T19:00:00-03:00`), ultima = Date.parse(rotina.ultimaExecucao ?? '') || 0;
  if (agora.getTime() < corte) return false;
  if (ultima < corte) return true;
  return agora.getTime() < fim && agora.getTime() - ultima >= (rotina.erro ? 30 * 60_000 : SINCRONIA_MS);
}

/** Busca no Clinilink (em paralelo) e grava. Um erro numa tarefa não desfaz a outra. */
export async function sincronizar(est: EstadoFunis, agora: Date, pedido?: unknown): Promise<Sincronizacao> {
  const janela = janelaDoPedido(agora, pedido);
  const pedida = janela.de !== janelaPadrao(agora).de || janela.ate !== janelaPadrao(agora).ate;
  const jo = semHoje(pedida ? janela : janelaOrcamentos(agora), agora);
  const out: Sincronizacao = { janela: jo ?? janela, erros: [] };
  const [orc, ag] = await Promise.allSettled([
    jo ? orcamentos({ status: 'aberto', dataInicial: jo.de, dataFinal: jo.ate }) : Promise.resolve([] as OrcamentoCrm[]),
    Promise.all(UNIDADES_CLINEX.map((u) => agendamentos({ unidadeId: u.id, dataInicial: janela.de, dataFinal: janela.ate, status: 'faltou' }))),
  ]);
  if (orc.status === 'fulfilled') {
    const fo = funilDestino(est, 'orcamento', agora);
    out.orcamentos = ingerir(est, fo, orc.value.map(snapDeOrcamento), agora);
    // cards antigos que ficaram sem os serviços (fora da janela de 2 dias): busca o período deles e repõe só os serviços
    const falta = cardsSemServicos(est, fo, agora);
    if (falta) {
      try { out.orcamentos.atualizados += reporServicos(est, fo, (await orcamentos({ status: 'aberto', dataInicial: falta.de, dataFinal: diaBRT(agora) })).map(snapDeOrcamento)); }
      catch (e) { out.erros.push(`Serviços dos cards antigos: ${(e as Error).message}`); }
    }
  }
  else out.erros.push(`Orçamentos: ${(orc.reason as Error).message}`);
  if (ag.status === 'fulfilled') {
    const fn = funilDestino(est, 'agendamento', agora);
    out.agendamentos = ingerir(est, fn, snapsDeAgendamentos(ag.value.flat(), est.atribuicoes.filter((a) => a.funilId === fn.id).map((a) => a.originSnapshot)), agora);
  }
  else out.erros.push(`No-show: ${(ag.reason as Error).message}`);
  est.rotina = { ultimaExecucao: agora.toISOString(), ultimoDia: diaBRT(agora), resultado: out, erro: out.erros.length ? out.erros.join(' | ') : undefined };
  return out;
}
