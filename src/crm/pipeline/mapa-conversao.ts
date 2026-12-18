/**
 * Mapa de conversão (pedido de 15/12/2026: "um calendário com quanto foi convertido por dia, visualização mensal, e ao clicar ver os
 * detalhes"). Tela Pipeline > Mapa de conversão da V2.
 *
 * A data é a MESMA do kanban (regras.ts diaDoPeriodo): o dia em que o card entrou na coluna de convertido em que está hoje (arraste da
 * equipe ou conferência do Clinilink), a data do selo "Conversão" do card. Não é o dia do pagamento no caixa. Cards removidos ficam
 * fora, como no kanban. No funil de No-show, a coluna Recuperado conta como conversão (tipo "recuperado").
 */
import type { Atribuicao, EstadoFunis, Funil } from './tipos.js';
import { classeDaEtapa, diaBRT, diffDia, etapaDe, somaDia, stageIdDoHistorico, valorExibido, visiveis } from './regras.js';

export type TipoConversao = 'ativo' | 'organico' | 'recuperado';
export type Conversao = {
  cardId: string; funilId: string; funil: string; paciente: string; codigo: string | null; valor: number; itens: string;
  /** valor = o negociado no card quando a equipe preencheu (negociado = true); sem ele, o do orçamento no Clinilink (já com desconto) */
  negociado: boolean; valorOrcamento: number;
  unidade: string | null; tipo: TipoConversao; coluna: string;
  /** quando entrou na coluna de convertido (ISO) e o dia em Belém */
  em: string; dia: string;
  /** quem moveu o card para a coluna (null = automação sem autor) */
  por: string | null; responsavel: string | null;
  /** dia do orçamento (ou da falta, no No-show) e quantos dias levou até converter */
  criado: string | null; diasAteConverter: number | null;
};

const tipoDa = (label: string): TipoConversao | null => {
  const c = classeDaEtapa(label);
  return c === 'ganho_ativo' ? 'ativo' : c === 'ganho_organico' ? 'organico' : c === 'recuperado' ? 'recuperado' : null;
};
const mesValido = (m: unknown): m is string => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const ultimoDia = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
const mesAnterior = (mes: string) => somaDia(`${mes}-01`, -1).slice(0, 7);

/** Todos os cards que estão hoje numa coluna de conversão, com o dia em que entraram nela (sem recorte de período). */
function conversoesDoFunil(P: EstadoFunis, f: Funil): Conversao[] {
  const out: Conversao[] = [];
  for (const a of visiveis(f, P.atribuicoes)) {
    const e = etapaDe(f, a.stageId); if (!e) continue;
    const tipo = tipoDa(e.label); if (!tipo) continue;
    out.push(linha(P, f, a, e.label, tipo));
  }
  return out;
}
function linha(P: EstadoFunis, f: Funil, a: Atribuicao, coluna: string, tipo: TipoConversao): Conversao {
  const snap = a.ultimoSnapshot, x = P.extras[a.cardId];
  const mov = [...a.historico].reverse().find((m) => stageIdDoHistorico(m) === a.stageId);
  const dia = diaBRT(a.enteredAt), criado = snap.criadoEm ? diaBRT(snap.criadoEm) : null;
  return {
    cardId: a.cardId, funilId: f.id, funil: f.nome, paciente: snap.paciente, codigo: snap.codigo ?? null, valor: valorExibido(a, x),
    negociado: x?.valorNegociado !== undefined && x?.valorNegociado !== null, valorOrcamento: snap.valor ?? 0,
    itens: (snap.itens ?? []).slice(0, 4).join(', ').slice(0, 160), unidade: snap.unidade ?? null, tipo, coluna,
    em: a.enteredAt, dia, por: mov?.por?.trim() || null, responsavel: x?.responsavel ?? null,
    criado, diasAteConverter: criado ? Math.max(0, diffDia(criado, dia)) : null,
  };
}

/** totais por tipo (a tela filtra o tipo sem nova chamada e a comparação com o mês anterior acompanha) */
function somaPorTipo(cs: Conversao[]) {
  const t: Record<TipoConversao, { n: number; valor: number }> = { ativo: { n: 0, valor: 0 }, organico: { n: 0, valor: 0 }, recuperado: { n: 0, valor: 0 } };
  for (const c of cs) { t[c.tipo].n++; t[c.tipo].valor += c.valor; }
  return t;
}

export type FiltroMapa ={ funilId?: string; unidade?: string; responsavel?: string };

export function mapaConversao(P: EstadoFunis, mesPedido: unknown, filtro: FiltroMapa, agora = new Date()) {
  const hoje = diaBRT(agora);
  const mes = mesValido(mesPedido) ? mesPedido : hoje.slice(0, 7);
  const de = `${mes}-01`, ate = `${mes}-${String(ultimoDia(mes)).padStart(2, '0')}`;
  const funis = P.funis.filter((f) => !f.oculto);
  const alvo = filtro.funilId ? funis.filter((f) => f.id === filtro.funilId) : funis;
  const todas = alvo.flatMap((f) => conversoesDoFunil(P, f));
  const unidades = [...new Set(todas.map((c) => c.unidade).filter(Boolean) as string[])].sort();
  const responsaveis = [...new Set(todas.map((c) => c.responsavel).filter(Boolean) as string[])].sort();
  const filtradas = todas.filter((c) => (!filtro.unidade || c.unidade === filtro.unidade) && (!filtro.responsavel || c.responsavel === filtro.responsavel));

  const conversoes = filtradas.filter((c) => c.dia >= de && c.dia <= ate).sort((a, b) => b.em.localeCompare(a.em));
  /* comparação justa com o mês anterior: no mês corrente, os mesmos dias já passados (ex.: 1 a 15) */
  const mesAnt = mesAnterior(mes);
  const diaCorte = mes === hoje.slice(0, 7) ? Math.min(Number(hoje.slice(8, 10)), ultimoDia(mesAnt)) : ultimoDia(mesAnt);
  const ateAnt = `${mesAnt}-${String(diaCorte).padStart(2, '0')}`;
  const ant = filtradas.filter((c) => c.dia >= `${mesAnt}-01` && c.dia <= ateAnt);
  const primeiro = todas.reduce<string | null>((m, c) => (!m || c.dia < m ? c.dia : m), null);

  return {
    mes, de, ate, hoje,
    funis: funis.map((f) => ({ id: f.id, nome: f.nome, dimensao: f.dimensao })),
    unidades, responsaveis, conversoes,
    anterior: { mes: mesAnt, de: `${mesAnt}-01`, ate: ateAnt, n: ant.length, valor: ant.reduce((t, c) => t + c.valor, 0), porTipo: somaPorTipo(ant) },
    /** 1º mês com conversão (a navegação não passa dele) */
    primeiroMes: primeiro ? primeiro.slice(0, 7) : mes,
    geradoEm: agora.toISOString(),
  };
}
