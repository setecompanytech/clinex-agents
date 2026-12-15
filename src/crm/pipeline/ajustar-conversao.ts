import type { Estado } from '../banco.js';
import { aplicar } from '../motor.js';
import { classeDaEtapa, diaBRT, etapaDe } from './regras.js';
import { FunilError, type Atribuicao } from './tipos.js';

/**
 * Ajusta a DATA de uma conversão que já existe (conciliação com os lançamentos do mês, pedido de 15/12/2026): o card continua na mesma
 * coluna (convertido ativo, orgânico ou recuperado), só muda o dia em que entrou nela. Mantém a hora do dia original e a ordem do
 * histórico: a conversão não pode ficar antes do orçamento nem antes do movimento anterior. Se o movimento anterior é só a entrada no
 * kanban, a entrada vai junto (o card "entrou e converteu" no novo dia). O lead acompanha (status desde e o evento da conversão) e
 * ganha uma nota com a data antiga. Devolve o que havia antes, para poder desfazer.
 */
export type AjusteConversao = { cardId: string; paciente: string; coluna: string; de: string; para: string; entradaJunto: boolean; antes: { enteredAt: string; historico: Atribuicao['historico']; lead?: { statusDesde: string; faseId: string; evento?: { id: string; quando: string } } } };

const CLASSES_FINAIS = new Set(['ganho_ativo', 'ganho_organico', 'recuperado']);
const instante = (dia: string, modelo: string) => {
  const hora = new Date(Date.parse(modelo) - 3 * 3_600_000).toISOString().slice(11, 19); // hora de Belém do original
  return new Date(`${dia}T${hora}-03:00`);
};

export function planejarAjuste(e: Estado, cardId: string, dia: string, agora: Date): { a: Atribuicao; ajuste: AjusteConversao; novo: Date; entrada?: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new FunilError('dados', `Dia inválido para o card ${cardId}.`);
  const cands = e.pipelines.atribuicoes.filter((x) => x.cardId === cardId && x.caseStatus !== 'removido');
  const achado = cands.map((a) => ({ a, f: e.pipelines.funis.find((f) => f.id === a.funilId) })).find(({ a, f }) => { const st = f && etapaDe(f, a.stageId); return !!st && CLASSES_FINAIS.has(classeDaEtapa(st.label)); });
  if (!achado?.f) throw new FunilError('card', `O card ${cardId} não está numa coluna de conversão.`);
  const { a, f } = achado; const h = a.historico, idx = h.length - 1;
  if (idx < 0 || (h[idx].stageId ?? (h[idx] as { para?: string }).para) !== a.stageId) throw new FunilError('historico', `O histórico do card ${cardId} não termina na coluna atual.`);
  let novo = instante(dia, h[idx].em);
  const criado = a.ultimoSnapshot.criadoEm || a.originSnapshot.criadoEm;
  if (novo > agora) throw new FunilError('dados', `${a.ultimoSnapshot.paciente}: a nova data é no futuro.`);
  if (criado && dia < diaBRT(criado)) throw new FunilError('ordem', `${a.ultimoSnapshot.paciente}: o orçamento é de ${diaBRT(criado)}, a conversão não pode ficar antes.`);
  let entrada: Date | undefined;
  // mesmo dia do movimento anterior, só que numa hora antes dele: a conversão fica 1 minuto depois (continua no dia pedido)
  if (idx > 0 && novo.getTime() <= Date.parse(h[idx - 1].em) && idx - 1 !== 0 && diaBRT(h[idx - 1].em) === dia && diaBRT(new Date(Date.parse(h[idx - 1].em) + 60_000)) === dia) novo = new Date(Date.parse(h[idx - 1].em) + 60_000);
  if (idx > 0 && novo.getTime() <= Date.parse(h[idx - 1].em)) {
    if (idx - 1 !== 0) throw new FunilError('ordem', `${a.ultimoSnapshot.paciente}: o card foi movido em ${diaBRT(h[idx - 1].em)} antes de converter; a conversão não pode ficar antes disso.`);
    entrada = new Date(Math.max(novo.getTime() - 60_000, criado ? Date.parse(criado) : 0));
    if (entrada > novo) entrada = novo;
  }
  const l = e.leads.find((x) => x.cardId === cardId);
  const ev = l ? [...l.eventos].reverse().find((x) => x.tipo === 'comparecimento' || x.tipo === 'recepcao') : undefined;
  const ajuste: AjusteConversao = {
    cardId, paciente: a.ultimoSnapshot.paciente, coluna: etapaDe(f, a.stageId)!.label, de: diaBRT(h[idx].em), para: dia, entradaJunto: !!entrada,
    antes: { enteredAt: a.enteredAt, historico: h.map((m) => ({ ...m })), ...(l ? { lead: { statusDesde: l.statusDesde, faseId: l.faseId, ...(ev ? { evento: { id: ev.id, quando: ev.quando } } : {}) } } : {}) },
  };
  return { a, ajuste, novo, entrada };
}

/** Aplica um ajuste planejado (planejarAjuste). Quem chama grava e libera a reescrita do histórico desse card no banco. */
export function aplicarAjuste(e: Estado, p: ReturnType<typeof planejarAjuste>, quem: string, motivo: string, agora: Date) {
  const { a, ajuste, novo, entrada } = p; const h = a.historico;
  h[h.length - 1] = { ...h[h.length - 1], em: novo.toISOString() };
  if (entrada) h[0] = { ...h[0], em: entrada.toISOString() };
  a.enteredAt = novo.toISOString();
  const l = e.leads.find((x) => x.cardId === a.cardId);
  if (l && /^convertido_/.test(l.status)) {
    l.statusDesde = ajuste.para; l.faseId = `${l.status}:${ajuste.para}:${l.seqFase}`;
    const ev = [...l.eventos].reverse().find((x) => x.tipo === 'comparecimento' || x.tipo === 'recepcao');
    if (ev) ev.quando = novo.toISOString();
  }
  if (l) aplicar(l, { tipo: 'nota', texto: `Data da conversão ajustada de ${ajuste.de.split('-').reverse().join('/')} para ${ajuste.para.split('-').reverse().join('/')} por ${quem}${motivo ? ` (${motivo})` : ''}.`, atendente: 'CRM' } as never, agora);
}
