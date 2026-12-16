import { waitUntil } from '@vercel/functions';
import { estado, gravarAntesDeResponder, salvar, type Estado } from './banco.js';
import { agendamentos, type AgendamentoCrm } from './clinilink.js';
import { acompanharCard, diaDoInstante, diffDias, hojeDe, horaDe, noShowEmSemRetorno, somaDias, type Lead } from './motor.js';
import { chaveDaEtapa, funilNoShow } from './noshow.js';
import { UNIDADES_CLINEX } from './pipeline/ingestao.js';
import { etapaDe, moverCard } from './pipeline/regras.js';
import type { Atribuicao, Etapa, Funil } from './pipeline/tipos.js';
import { chaveFone } from './whatsapp.js';
import { travaCurta } from '../lib/estado.js';

/**
 * O funil de No-show andando sozinho, pelo guia (pedido do usuário em 16/12/2026). Antes nada tirava o card da Retomada 1 nem do
 * Sem retorno: em 16/12 eram 287 cards em Sem retorno, 143 de novembro, e o lead de no-show ficava em Em negociação, sem a nova
 * tentativa (msg 2) nem o encerramento (msg 4). Agora, a cada rodada (abrir o CRM e a rodada da IA, a cada 10 min):
 *  1. Retomada 1 -> Sem retorno: o convite (msg 10) saiu há 1 dia ou mais e o paciente não respondeu (o guia: "não respondeu em 1 dia").
 *  2. Card em Sem retorno (sozinho ou arrastado) -> o lead entra na cadência de Sem retorno (motor.noShowEmSemRetorno): msg 2 no D3 e
 *     msg 4 no D7, pela IA; no D8 sem resposta o motor descarta o lead.
 *  3. Lead descartado (D8) -> o card vai para Perdido; lead que converteu -> Recuperado.
 *  4. Respondeu enquanto o card estava em Sem retorno -> o card volta para Retomada 1 (a equipe responde e move conforme a resposta).
 *  5. Card fechado pela equipe (Perdido, Recuperado, Agendado) com o lead na cadência -> o lead sai dela (a IA para de mandar).
 * 1 e 2 só das 8h às 12h: a entrada acontece de manhã e o passo do dia (11:30 ou 16:00) ainda sai no mesmo dia.
 * E uma vez por dia, a partir das 7h: quem faltou e já VOLTOU no Clinilink (o mesmo agendamento remarcado e atendido, ou outro
 * agendamento do mesmo serviço, pago ou atendido) vai para Recuperado, no dia em que veio (recuperadosNoClinilink).
 */

const POR = 'CRM (No-show)';
const ABERTOS = new Set(['aberto', 'sem_retorno', 'negociacao']);
const MUDANCAS = new Set(['etapa', 'agendamento', 'descarte', 'recepcao', 'comparecimento']);
/** Última mudança de status do lead (o card só acompanha o lead que mudou depois do último movimento do card). */
const quandoMudou = (l: Lead) => l.eventos.reduce((m, e) => (MUDANCAS.has(e.tipo) ? Math.max(m, Date.parse(e.quando) || 0) : m), 0);
const respondeuDesde = (l: Lead, iso: string) => l.eventos.some((e) => e.tipo === 'resposta' && e.quando >= iso);

type Colunas = Partial<Record<'noshow' | 'retomada' | 'semretorno' | 'perdido' | 'recuperado' | 'agendado', Etapa>>;
function colunas(f: Funil): Colunas {
  const c: Colunas = {};
  for (const s of f.stages) { const k = chaveDaEtapa(s.label) as keyof Colunas | null; if (k && !c[k]) c[k] = s; }
  return c;
}
/** Move no instante pedido, sem passar para trás do último movimento do card (o histórico fica em ordem). */
function moverEm(a: Atribuicao, f: Funil, para: Etapa, quando: number, por: string): boolean {
  const ult = Math.max(...a.historico.map((m) => Date.parse(m.em) || 0), Date.parse(a.enteredAt) || 0);
  try { return moverCard(a, f, para.id, new Date(Math.max(quando, ult + 1000)), { por, manual: false }); } catch { return false; }
}

export function andarNoShow(est: Estado, agora: Date): number {
  const f = funilNoShow(est.pipelines);
  if (!f) return 0;
  const col = colunas(f);
  const atribs = new Map(est.pipelines.atribuicoes.filter((a) => a.funilId === f.id).map((a) => [a.cardId, a]));
  const hoje = hojeDe(agora), h = horaDe(agora).h, manha = h >= 8 && h < 12;
  let n = 0;
  for (const l of est.leads) {
    if (l.fonte !== 'noshow' || !l.cardId || l.demo) continue;
    const a = atribs.get(l.cardId);
    if (!a || a.caseStatus === 'removido') continue;
    let k = chaveDaEtapa(etapaDe(f, a.stageId)?.label ?? '');
    const entrou = Date.parse(a.enteredAt) || 0;
    // 3. o lead fechou depois do último movimento do card: o card vai junto
    if (k === 'noshow' || k === 'retomada' || k === 'semretorno') {
      const alvo = l.status === 'descarte' ? col.perdido : l.status === 'convertido_ativo' || l.status === 'convertido_organico' ? col.recuperado : l.status === 'agendado' ? col.agendado : undefined;
      const t = quandoMudou(l);
      if (alvo && t > entrou) { if (moverEm(a, f, alvo, Math.min(t, agora.getTime()), POR)) n++; continue; }
    }
    // 5. a equipe fechou o card (Perdido, Recuperado, Agendado) com o lead na cadência do Sem retorno: o lead sai dela (a IA para)
    if ((k === 'perdido' || k === 'recuperado' || k === 'agendado') && l.status === 'sem_retorno' && entrou >= quandoMudou(l)) {
      const et = etapaDe(f, a.stageId)!, por = a.historico[a.historico.length - 1]?.por;
      if (acompanharCard(l, k === 'perdido' ? 'descarte' : 'negociacao', agora, et.label, por && por !== POR ? por : undefined, 'No-show')) n++;
      continue;
    }
    // 1. Retomada 1 há 1 dia sem resposta ao convite -> Sem retorno (a não ser que a equipe tenha arrastado o card depois do convite)
    if (k === 'retomada' && manha && col.semretorno && l.status === 'negociacao') {
      const conv = l.eventos.filter((e) => e.tipo === 'contato').pop();
      const arrastado = a.manual && entrou > Date.parse(conv?.quando ?? '');
      if (conv && !arrastado && diffDias(diaDoInstante(conv.quando), hoje) >= 1 && !respondeuDesde(l, conv.quando)) {
        if (moverEm(a, f, col.semretorno, agora.getTime(), POR)) { n++; k = 'semretorno'; }
      }
    }
    if (k !== 'semretorno') continue;
    // 4. respondeu depois de o card entrar em Sem retorno -> volta para Retomada 1, para a equipe
    if (l.status === 'negociacao' && col.retomada && respondeuDesde(l, a.enteredAt)) { if (moverEm(a, f, col.retomada, agora.getTime(), POR)) n++; continue; }
    // 2. card em Sem retorno e o lead fora da cadência -> entra nela
    if (manha && l.status === 'negociacao') {
      const ult = l.eventos.filter((e) => e.tipo === 'contato').pop();
      if (!ult || !respondeuDesde(l, ult.quando)) if (noShowEmSemRetorno(l, agora, 'O card do no-show está em Sem retorno.')) n++;
    }
  }
  return n;
}

// ------------------------------------------------------------------------------------------------ quem voltou no Clinilink

const PAGOS = new Set(['quitado', 'checkin', 'atendido']);
const norm = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const LIG = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);
const tk = (s: string) => norm(s).split(' ').filter((x) => x && !LIG.has(x));
/** Mesmo paciente: o mesmo primeiro nome e pelo menos um sobrenome em comum (o telefone pode ser da família). */
export function mesmaPessoa(a: string, b: string): boolean {
  const x = tk(a), y = tk(b);
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  const sy = new Set(y.slice(1));
  return x.length === 1 || y.length === 1 || x.slice(1).some((t) => sy.has(t));
}
const VAZIAS = new Set(['CONSULTA', 'RETORNO', 'EXAME', 'USG', 'RX', 'COM', 'SEM', 'OU', 'PERFIL', 'TOTAL', 'DE', 'DA', 'DO', 'E']);
const serv = (s: string) => norm(s).replace(/ RETORNO\b/g, '').trim();
const toks = (s: string) => new Set(serv(s).split(' ').filter((x) => x.length > 2 && !VAZIAS.has(x)));
/** Mesmo serviço: o nome igual (sem "retorno") ou 60% das palavras que dizem o serviço em comum. */
export function mesmoServico(a: string, b: string): boolean {
  if (serv(a) === serv(b)) return true;
  const x = toks(a), y = toks(b);
  if (!x.size || !y.size) return false;
  let n = 0;
  for (const t of x) if (y.has(t)) n++;
  return n / Math.min(x.size, y.size) >= 0.6;
}
export type CardFalta = { cardId: string; ids: string[]; contato?: string; paciente: string; itens: string[]; falta: number };
/**
 * Quando o paciente que faltou voltou (o instante do agendamento), ou null: o MESMO agendamento remarcado e pago/atendido depois da
 * falta, ou outro agendamento do mesmo paciente (telefone + nome) para o mesmo serviço, pago ou atendido. Futuro não conta.
 */
export function voltouEm(c: CardFalta, porId: Map<string, AgendamentoCrm>, porFone: Map<string, AgendamentoCrm[]>, agora: number): number | null {
  const quando = (x: AgendamentoCrm) => Date.parse(x.dataHora) || 0;
  const ok = (x: AgendamentoCrm) => PAGOS.has(String(x.status ?? '').toLowerCase()) && quando(x) > c.falta + 60_000 && quando(x) <= agora;
  const achados: number[] = [];
  for (const id of c.ids) { const x = porId.get(id); if (x && ok(x)) achados.push(quando(x)); }
  const k = c.contato ? chaveFone(c.contato) : '';
  for (const x of (k && porFone.get(k)) || []) {
    if (c.ids.includes(x.agendamentoId) || !ok(x) || !mesmaPessoa(x.paciente?.nome ?? '', c.paciente)) continue;
    if ((x.procedimentos ?? []).some((p) => c.itens.some((i) => mesmoServico(p.nome ?? '', i)))) achados.push(quando(x));
  }
  return achados.length ? Math.min(...achados) : null;
}

let rodandoHoje = '';
/** Uma vez por dia (trava no Redis; sem Redis não roda). Chamado em segundo plano pela rodada das automações. */
export function recuperadosEmSegundoPlano(agora: Date) {
  const hoje = hojeDe(agora);
  if (rodandoHoje === hoje || horaDe(agora).h < 7) return;
  rodandoHoje = hoje;
  waitUntil(recuperadosNoClinilink(agora).catch((e) => { console.error('[crm] no-show: conferência de quem voltou falhou:', (e as Error).message); }));
}

export async function recuperadosNoClinilink(agora: Date, opc: { forcar?: boolean } = {}): Promise<{ conferidos: number; recuperados: number }> {
  const hoje = hojeDe(agora);
  if (!opc.forcar && !(await travaCurta(`crm:noshow:recuperados:${hoje}`, 26 * 3_600_000))) return { conferidos: 0, recuperados: 0 };
  const f = funilNoShow(estado.pipelines), col = f && colunas(f);
  if (!f || !col?.recuperado) return { conferidos: 0, recuperados: 0 };
  const limite = somaDias(hoje, -60);
  const abertas = new Set(['noshow', 'retomada', 'semretorno', 'agendado']);
  const cards: CardFalta[] = estado.pipelines.atribuicoes
    .filter((a) => a.funilId === f.id && a.caseStatus === 'aberto' && abertas.has(chaveDaEtapa(etapaDe(f, a.stageId)?.label ?? '') ?? '') && a.ultimoSnapshot.criadoEm && diaDoInstante(a.ultimoSnapshot.criadoEm) >= limite)
    .map((a) => ({ cardId: a.cardId, ids: [a.cardId, ...(a.ultimoSnapshot.agendamentoIds ?? [])], contato: a.ultimoSnapshot.contato, paciente: a.ultimoSnapshot.paciente ?? '', itens: a.ultimoSnapshot.itens ?? [], falta: Date.parse(a.ultimoSnapshot.criadoEm!) }));
  if (!cards.length) return { conferidos: 0, recuperados: 0 };
  // a agenda do Clinilink da falta mais antiga até hoje, em janelas de até 31 dias (uma unidade por vez)
  const ags: AgendamentoCrm[] = [];
  for (let de = cards.map((c) => diaDoInstante(new Date(c.falta).toISOString())).sort()[0]; de <= hoje; de = somaDias(de, 31)) {
    const ate = somaDias(de, 30) < hoje ? somaDias(de, 30) : hoje;
    for (const u of UNIDADES_CLINEX) ags.push(...(await agendamentos({ unidadeId: u.id, dataInicial: de, dataFinal: ate })));
  }
  const porId = new Map(ags.map((x) => [x.agendamentoId, x]));
  const porFone = new Map<string, AgendamentoCrm[]>();
  for (const x of ags) { const k = x.paciente?.telefone ? chaveFone(x.paciente.telefone) : ''; if (k) porFone.set(k, [...(porFone.get(k) ?? []), x]); }
  // o estado pode ter sido relido do banco durante a consulta: move o card que está lá agora, se ainda estiver aberto
  const f2 = funilNoShow(estado.pipelines), rec = f2 && colunas(f2).recuperado;
  if (!f2 || !rec) return { conferidos: cards.length, recuperados: 0 };
  let n = 0;
  for (const c of cards) {
    const t = voltouEm(c, porId, porFone, agora.getTime());
    if (t === null) continue;
    const a = estado.pipelines.atribuicoes.find((x) => x.funilId === f2.id && x.cardId === c.cardId);
    if (!a || a.caseStatus !== 'aberto' || !abertas.has(chaveDaEtapa(etapaDe(f2, a.stageId)?.label ?? '') ?? '')) continue;
    if (!moverEm(a, f2, rec, t, 'Conferência Clinilink')) continue;
    n++;
    // o lead sai da cadência (a IA não manda mais nada); fica em Em negociação, como os recuperados de antes
    const l = estado.leads.find((x) => x.cardId === c.cardId && x.fonte === 'noshow');
    if (l && ABERTOS.has(l.status) && l.status !== 'negociacao') acompanharCard(l, 'negociacao', agora, rec.label, undefined, 'No-show');
  }
  if (n) { salvar(); await gravarAntesDeResponder(); }
  console.log(`[crm] no-show: ${cards.length} faltas conferidas no Clinilink, ${n} voltaram e foram para ${rec.label}`);
  return { conferidos: cards.length, recuperados: n };
}
