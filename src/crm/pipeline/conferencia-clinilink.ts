import { agendamentos, clinilinkConfigurado, orcamentos, type AgendamentoCrm, type OrcamentoCrm } from '../clinilink.js';
import { chaveFone } from '../whatsapp.js';
import { UNIDADES_CLINEX } from './ingestao.js';
import { classeDaEtapa, diaBRT, somaDia, topo, visiveis } from './regras.js';
import { FunilError, type Atribuicao, type EstadoFunis, type Funil } from './tipos.js';

/**
 * Conferência (SÓ LEITURA) dos cards da primeira coluna do funil de Orçamentos contra o Clinilink.
 *
 * Por que existe: o card guarda o status de quando o orçamento chegou e a rotina só busca orçamentos em aberto, então um orçamento
 * que fechou no Clinilink continua parado em Em aberto aqui. Esta conferência lê o status atual de cada orçamento e a agenda do
 * mesmo telefone. A tela de orçamentos do Clinilink mostra "Convertido" também quando TODOS os itens viraram OS paga com o status
 * ainda "aberto" no banco; a API do CRM não traz pagamento, então o sinal usado para isso é o agendamento quitado, com check-in ou
 * atendido de um serviço orçado, no dia do orçamento ou depois.
 */

/** Quem aparece no histórico do card e no evento do lead: não é pessoa (não vira responsável pelo lead). */
export const POR_CONFERENCIA = 'Conferência Clinilink';

export type Situacao = 'convertido' | 'aprovado' | 'pago_total' | 'pago_parcial' | 'agendado' | 'encerrado' | 'aberto' | 'nao_encontrado';
export const ROTULO_SITUACAO: Record<Situacao, string> = {
  convertido: 'Convertido no Clinilink',
  aprovado: 'Aprovado no Clinilink',
  pago_total: 'Em aberto no Clinilink, mas todos os serviços orçados já foram pagos ou atendidos',
  pago_parcial: 'Em aberto no Clinilink, com parte dos serviços orçados já paga ou atendida',
  agendado: 'Em aberto no Clinilink, com serviço orçado agendado',
  encerrado: 'Rejeitado, expirado, cancelado ou inativo no Clinilink',
  aberto: 'Continua em aberto no Clinilink',
  nao_encontrado: 'Não achei o orçamento no Clinilink',
};

const ENCERRADOS = new Set(['rejeitado', 'expirado', 'cancelado', 'inativo']);
const PAGOS = new Set(['quitado', 'checkin', 'atendido']);
const MARCADOS = new Set(['agendado', 'confirmado']);
const servico = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

export type AgendaDoCard = { dia: string; status: string; servicos: string[]; orcado: boolean };
export type ItemConferencia = {
  cardId: string; codigo?: string; paciente: string; valor: number; d0: string; unidade?: string;
  statusClinilink: string | null; situacao: Situacao; motivo: string;
  itens: string[]; itensPagos: string[]; agenda: AgendaDoCard[];
  /** coluna sugerida (null = fica para a equipe decidir) */
  sugestao: { stageId: string; label: string } | null;
};

/** No máximo `n` chamadas ao Clinilink ao mesmo tempo (o servidor dele é pequeno). */
async function emFila<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) { const k = i++; out[k] = await f(xs[k]); } }));
  return out;
}
function noPrazo<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([p, new Promise<undefined>((ok) => { t = setTimeout(() => ok(undefined), ms); })]).finally(() => clearTimeout(t));
}

const AGENDA_DIAS_ANTES = 120;
const AGENDA_DIAS_DEPOIS = 60;
const PRAZO_AGENDA_MS = 80_000;

export const d0DoCard = (a: Atribuicao) => diaBRT(a.ultimoSnapshot.criadoEm || a.originSnapshot.criadoEm || a.enteredAt);

export function destinosDoFunil(f: Funil) {
  const por = (c: string, re?: RegExp) => f.stages.find((s) => classeDaEtapa(s.label) === c && (!re || re.test(s.label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())));
  const ganho = por('ganho_organico'), perda = por('perda', /descart/) ?? por('perda'), agendado = por('agendado');
  const dto = (s?: { id: string; label: string }) => (s ? { stageId: s.id, label: s.label } : null);
  return { convertido: dto(ganho), pago_total: dto(ganho), encerrado: dto(perda), agendado: dto(agendado) } as Partial<Record<Situacao, { stageId: string; label: string } | null>>;
}

/** Classifica um card a partir do status do orçamento e da agenda do mesmo telefone (função pura, testável). */
export function classificar(a: Atribuicao, orc: OrcamentoCrm | undefined, agendaDoFone: { dia: string; status: string; servicos: string[] }[], hoje: string) {
  const d0 = d0DoCard(a);
  const itens = a.ultimoSnapshot.itens ?? [];
  const orcados = new Set(itens.map(servico));
  const depois = agendaDoFone.filter((x) => x.dia >= d0).sort((x, y) => x.dia.localeCompare(y.dia));
  const agenda: AgendaDoCard[] = depois.map((x) => ({ ...x, orcado: x.servicos.some((s) => orcados.has(servico(s))) }));
  const pagos = new Set<string>();
  for (const x of depois) if (PAGOS.has(x.status)) for (const s of x.servicos) if (orcados.has(servico(s))) pagos.add(servico(s));
  const itensPagos = itens.filter((i) => pagos.has(servico(i)));
  const st = orc?.status ?? null;
  let situacao: Situacao;
  if (st === 'convertido') situacao = 'convertido';
  else if (st === 'aprovado') situacao = 'aprovado';
  else if (st && ENCERRADOS.has(st)) situacao = 'encerrado';
  else if (itens.length && itensPagos.length === itens.length) situacao = 'pago_total';
  else if (itensPagos.length) situacao = 'pago_parcial';
  else if (agenda.some((x) => x.orcado && x.dia >= hoje && MARCADOS.has(x.status))) situacao = 'agendado';
  else situacao = st ? 'aberto' : 'nao_encontrado';
  const motivo = st && st !== 'aberto' ? `Status no Clinilink: ${st}` : ROTULO_SITUACAO[situacao];
  return { d0, itens, itensPagos, agenda: agenda.slice(0, 8), statusClinilink: st, situacao, motivo };
}

export type Conferencia = {
  funil: string; etapa: string; hoje: string; total: number;
  porSituacao: Partial<Record<Situacao, number>>;
  agendaConferida: boolean; janelaAgenda: { de: string; ate: string };
  itens: ItemConferencia[];
};

/** Lê no Clinilink os orçamentos dos cards de Em aberto (um pedido por dia de criação) e a agenda das unidades. Não move nada. */
export async function conferirNoClinilink(est: EstadoFunis, f: Funil, agora: Date, opc: { cardIds?: string[] } = {}): Promise<Conferencia> {
  if (f.dimensao !== 'orcamento') throw new FunilError('funil', 'A conferência no Clinilink é só para o funil de Orçamentos.');
  if (!clinilinkConfigurado()) throw new FunilError('clinilink', 'A chave do CRM no Clinilink (CRM_CLINILINK_API_KEY) não está configurada.');
  const hoje = diaBRT(agora), t = topo(f);
  const filtro = opc.cardIds ? new Set(opc.cardIds) : null;
  const cards = visiveis(f, est.atribuicoes).filter((a) => a.stageId === t.id && (!filtro || filtro.has(a.cardId)));
  const dias = [...new Set(cards.map(d0DoCard))].sort();
  const janelaAgenda = { de: dias[0] && dias[0] > somaDia(hoje, -AGENDA_DIAS_ANTES) ? dias[0] : somaDia(hoje, -AGENDA_DIAS_ANTES), ate: somaDia(hoje, AGENDA_DIAS_DEPOIS) };

  const agendaP = cards.length
    ? noPrazo(Promise.all(UNIDADES_CLINEX.map((u) => agendamentos({ unidadeId: u.id, dataInicial: janelaAgenda.de, dataFinal: janelaAgenda.ate }))).then((x) => x.flat()), PRAZO_AGENDA_MS)
    : Promise.resolve([] as AgendamentoCrm[]);
  agendaP.catch(() => {});
  const lotes = await emFila(dias, 4, (d) => orcamentos({ dataInicial: d, dataFinal: d }));
  const porId = new Map(lotes.flat().map((o) => [o.orcamentoId, o] as const));
  let ags: AgendamentoCrm[] | undefined;
  try { ags = await agendaP; } catch (e) { console.error('[crm] conferência: a agenda do Clinilink falhou:', (e as Error).message); }

  const porFone = new Map<string, { dia: string; status: string; servicos: string[] }[]>();
  for (const x of ags ?? []) {
    if (!x.paciente?.telefone || Number.isNaN(Date.parse(x.dataHora))) continue;
    const k = chaveFone(x.paciente.telefone);
    if (!porFone.has(k)) porFone.set(k, []);
    porFone.get(k)!.push({ dia: diaBRT(x.dataHora), status: String(x.status ?? '').toLowerCase(), servicos: (x.procedimentos ?? []).map((p) => p.nome ?? '').filter(Boolean) });
  }
  const destinos = destinosDoFunil(f);
  const itens: ItemConferencia[] = cards.map((a) => {
    const s = a.ultimoSnapshot;
    const c = classificar(a, porId.get(a.cardId), s.contato ? porFone.get(chaveFone(s.contato)) ?? [] : [], hoje);
    return { cardId: a.cardId, codigo: s.codigo, paciente: s.paciente, valor: s.valor, unidade: s.unidade, ...c, sugestao: destinos[c.situacao] ?? null };
  });
  const porSituacao: Partial<Record<Situacao, number>> = {};
  for (const x of itens) porSituacao[x.situacao] = (porSituacao[x.situacao] ?? 0) + 1;
  return { funil: f.nome, etapa: t.label, hoje, total: cards.length, porSituacao, agendaConferida: Boolean(ags), janelaAgenda, itens };
}
