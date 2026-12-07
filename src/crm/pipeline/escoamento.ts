/**
 * Escoamento do pipeline (pedido do usuário 07/12/2026: "preciso entender para onde estão indo os orçamentos, as negociações,
 * para onde eles estão escoando; só o kanban não é suficiente").
 *
 * Base = os cards que ENTRARAM no funil no período (coorte pelo dia da entrada, horário de Belém). Para cada um vai o caminho
 * real pelas colunas (histórico de movimentações), a coluna de hoje e o tempo até o 1º movimento. A tela monta com isso o fluxo
 * (entrada → 1º movimento → onde está agora), a saída de cada etapa, a coorte por dia e a lista de travados.
 */
import type { Atribuicao, EstadoFunis, Funil } from './tipos.js';
import { atrasado, classeDaEtapa, diaBRT, diasNaEtapa, stageIdDoHistorico, valorExibido } from './regras.js';
import type { Lead } from '../motor.js';
import { ehCobertura } from '../mesmo-paciente.js';

/** Primeira mensagem de WhatsApp ao paciente depois que o card entrou. por: ia, equipe ou outro (saiu pelo outro orçamento do mesmo paciente). */
export type MsgEscoamento = { em: string; msg: number | null; por: 'ia' | 'equipe' | 'outro'; naEntrada: boolean; total: number };
/** a IA envia e só depois o card anda: a mensagem que saiu até alguns minutos depois da saída da coluna ainda é "na entrada" */
const FOLGA_MS = 15 * 60_000;

export type CardEscoamento = {
  id: string; paciente: string; valor: number; unidade: string | null; responsavel: string | null; itens: string;
  entrada: string; dia: string;
  /** colunas por onde passou, em ordem (sem repetir a mesma coluna seguida), com a hora em que entrou em cada uma */
  caminho: { s: string; em: string; por?: string }[];
  atual: string; removido: boolean; atrasado: boolean; diasNaEtapa: number;
  /** horas entre a entrada e o 1º movimento (null = ainda não saiu da coluna de entrada) */
  h1: number | null;
  /** WhatsApp ao paciente desde a entrada (null = nenhum). naEntrada: saiu enquanto o card estava na coluna de entrada (novos leads) */
  msg: MsgEscoamento | null;
};

function mensagemDoCard(l: Lead | undefined, caminho: CardEscoamento['caminho'], topo: string | null): MsgEscoamento | null {
  if (!l) return null;
  const desde = Date.parse(caminho[0].em) - 60_000;
  const ws = l.eventos.filter((e) => e.tipo === 'contato' && e.canal === 'whatsapp' && Date.parse(e.quando) >= desde).sort((a, b) => a.quando.localeCompare(b.quando));
  if (!ws.length) return null;
  const e = ws[0], t = Date.parse(e.quando);
  const saiu = caminho[1] ? Date.parse(caminho[1].em) + FOLGA_MS : Infinity;
  return { em: e.quando, msg: e.msg ?? null, por: ehCobertura(e) ? 'outro' : e.auto ? 'ia' : 'equipe', naEntrada: caminho[0].s === topo && t <= saiu, total: ws.length };
}

export function escoamento(P: EstadoFunis, f: Funil, de: string | null, ate: string | null, filtro: { unidade?: string; responsavel?: string }, agora = new Date(), leadsPorCard?: Map<string, Lead>) {
  const etapas = [...f.stages.map((s, i) => ({ ...s, ordem: i, removida: false })), ...(f.removidas ?? []).map((s, i) => ({ ...s, ordem: 100 + i, removida: true }))]
    .map((s) => ({ id: s.id, label: s.label, color: s.color, ordem: s.ordem, removida: s.removida, classe: classeDaEtapa(s.label), cadenciaDias: s.cadenciaDias ?? null }));
  const doFunil = P.atribuicoes.filter((a) => a.funilId === f.id);
  const entradaDe = (a: Atribuicao) => a.historico[0]?.em ?? a.enteredAt;
  const cards: CardEscoamento[] = [];
  for (const a of doFunil) {
    const ent = entradaDe(a); const dia = diaBRT(ent);
    if ((de && dia < de) || (ate && dia > ate)) continue;
    const x = P.extras[a.cardId];
    if (filtro.unidade && (a.ultimoSnapshot.unidade ?? '') !== filtro.unidade) continue;
    if (filtro.responsavel && (x?.responsavel ?? '') !== filtro.responsavel) continue;
    const caminho: CardEscoamento['caminho'] = [];
    for (const m of a.historico) {
      const s = stageIdDoHistorico(m);
      if (!s || caminho[caminho.length - 1]?.s === s) continue;
      caminho.push({ s, em: m.em, ...(m.por ? { por: m.por } : {}) });
    }
    if (!caminho.length) caminho.push({ s: a.stageId, em: ent });
    const snap = a.ultimoSnapshot;
    cards.push({
      id: a.cardId, paciente: snap.paciente, valor: valorExibido(a, x), unidade: snap.unidade ?? null, responsavel: x?.responsavel ?? null,
      itens: (snap.itens ?? []).slice(0, 3).join(', ').slice(0, 120),
      entrada: ent, dia, caminho, atual: a.stageId, removido: a.caseStatus === 'removido', atrasado: atrasado(a, f, agora), diasNaEtapa: diasNaEtapa(a, agora),
      h1: caminho.length > 1 ? Math.max(0, (Date.parse(caminho[1].em) - Date.parse(caminho[0].em)) / 3_600_000) : null,
      msg: mensagemDoCard(leadsPorCard?.get(a.cardId), caminho, f.stages[0]?.id ?? null),
    });
  }
  cards.sort((a, b) => b.entrada.localeCompare(a.entrada));
  const unidades = [...new Set(doFunil.map((a) => a.ultimoSnapshot.unidade).filter(Boolean) as string[])].sort();
  const responsaveis = [...new Set(doFunil.map((a) => P.extras[a.cardId]?.responsavel).filter(Boolean) as string[])].sort();
  return {
    funil: { id: f.id, nome: f.nome, dimensao: f.dimensao, topo: f.stages[0]?.id ?? null },
    funis: P.funis.filter((x) => !x.oculto).map((x) => ({ id: x.id, nome: x.nome, dimensao: x.dimensao })),
    etapas, cards, unidades, responsaveis, de, ate, hoje: diaBRT(agora), geradoEm: agora.toISOString(),
  };
}
