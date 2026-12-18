/**
 * CRM v2 (branch feat/crm-novo-layout): o layout novo é o protótipo "Minha operação geral" (operacao.html), que traz o próprio
 * motor de métricas. Este arquivo converte os leads REAIS do CRM para o formato de lead que esse motor lê, para os números da
 * tela nova saírem dos dados de verdade com as mesmas fórmulas do protótipo.
 *
 * Datas viram deslocamento em dias a partir de hoje (Belém): 0 = hoje, -1 = ontem, 2 = depois de amanhã.
 * Os eventos são reescritos no vocabulário do protótipo ("Msg 1 · Primeiro contato enviada", "Agendou para", "Compareceu e pagou"...),
 * que é o que o histórico, o placar e as listas do protótipo reconhecem.
 */
import type { Estado } from '../banco.js';
import { diffDias, ehConversaoAtiva, ehEspelho, hojeDe, vistaDoLead, type Lead } from '../motor.js';
import { MENSAGENS, MOTIVOS_DESCARTE, PASSOS } from '../modelo.js';
import { responsaveis } from '../../lib/usuarios.js';
import { atrasado, classeDaEtapa, diaDoPeriodo, diasNaEtapa, estrelas, etapaDe, valorExibido, visiveis } from '../pipeline/regras.js';
import type { Atribuicao } from '../pipeline/tipos.js';
import { porQueParado, TETO_SEM_RETORNO } from '../prazo-coluna.js';
/** dia em que o card entrou no pipeline (1º registro do histórico), relativo a hoje: "Leads" do Painel geral e a lista que o número abre */
const entradaDoCard = (a: Atribuicao, hoje: string) => { const em = a.historico[0]?.em ?? a.enteredAt; return em ? diffDias(hoje, hojeDe(new Date(em))) : null; };

type MsgV2 = { n: number; day: number; by: string; hour: number; resp: boolean; kind: string };
type EvV2 = { day: number; txt: string; by: string };
export type LeadV2 = {
  id: string; name: string; phone: string; unit: string; exams: string[]; value: number; resp: string | null; origem: string; d0: number;
  stage: string; tipo: 'orcamento' | 'agendamento'; isTest: boolean;
  /** dia em que entrou na etapa atual (statusDesde; com retorno combinado em Em negociação, o dia combinado), relativo a hoje: o
   *  "dias na etapa" da tela conta daqui, igual ao prazo que o motor cumpre (enxugamento v4, 17/12/2026) */
  sd?: number;
  contactDay: number | null; contactBy: string | null; respondDay: number | null; respHour: number | null;
  bookDay: number | null; apptDay: number | null; convDay: number | null; convType: 'ativo' | 'organico' | null;
  noShowDay: number | null; recovered: boolean; discardDay: number | null; motivo: string | null; motivoTxt: string;
  msgs: MsgV2[]; events: EvV2[]; checkAttend: boolean; calls: number; discount: boolean;
  fu: unknown[]; obs: string; nextDay: number | null;
  _m: { cod: string; conv: string; stars: number; prio: string };
  /** Versão do lead (quantos eventos ele tem): a tela não troca a cópia que acabou de salvar por uma mais velha vinda de outra instância */
  _ver?: number;
  /** REGRAS DO MOTOR (Rubens): o passo atual da cadência (o contato registrado na V2 vai preso a ele, como na V1) e se pode contatar agora (2 por dia, janela de horário...) */
  /** prox = o próximo passo da cadência do motor, mesmo futuro (mini-mapa "para onde eles vão" das listas): rótulo, msg, dia (0 = hoje), hora e se é decisão da equipe */
  _v: { passo: { id: string; rotulo: string; msg?: number; canais: string[] } | null; contato: { ok: boolean; motivo?: string }; prox?: { r: string; m: number | null; d: number; h: string | null; dec: boolean } | null };
  /** A coluna em que o card do lead está AGORA no Pipelines (f = dimensão do funil, u = unidade do card). É o que a Jornada do paciente
   *  conta, para os números baterem com o Kanban. null = o lead não tem card visível. */
  /** o card no Pipelines: dimensão, coluna, unidade e valor; fid/sid = funil e coluna; dp = dia que o filtro de período do kanban olha (null = coluna de trabalho, aparece sempre) */
  /** e0 = dia em que o card entrou no pipeline; st = estrelas do card (pelo valor, como no Kanban) */
  /** at = 1 quando o card passou do prazo da coluna e não saiu dela (a mesma regra do "N fora" do Kanban); dc = dias na coluna */
  /** pq = por que o card acima do prazo continua na coluna (a regra da automação do prazo, em texto) */
  _c?: { f: string; col: string; u: string; v: number; fid: string; sid: string; dp: number | null; e0?: number | null; st?: number; at?: number; dc?: number; pq?: string } | null;
  /** Card do Pipelines que não tem lead (ex.: cards do funil No-show): só entra na Jornada e nas listas dela. */
  _card?: boolean;
};

const FUSO_MS = -3 * 3600_000;
const horaBelem = (iso: string) => new Date(Date.parse(iso) + FUSO_MS).getUTCHours();
const reais = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const TITULO_MSG = new Map(MENSAGENS.map((m) => [m.n, m.titulo]));
const AGENDAMENTO = /consulta|ultrass|usg|tomograf|resson|raio|rx\b|mamograf|pccu|preventivo|ecocard|eletrocard|endoscop|colonoscop|densitom|doppler/i;
const ESTRELAS = [300, 800, 1500, 3000];

function etapaDoLead(l: Lead): string {
  if (l.status === 'negociacao' && l.noShow) return 'No-show';
  if (l.fonte === 'noshow' && (l.status === 'aberto' || l.status === 'sem_retorno')) return 'No-show';
  return { aberto: 'Em aberto', sem_retorno: 'Sem retorno', negociacao: 'Em negociação', agendado: 'Agendado', convertido_ativo: 'Convertido ativo', convertido_organico: 'Convertido orgânico', descarte: 'Descarte' }[l.status];
}

export function leadParaV2(l: Lead, agora: Date, hoje: string, cards: Map<string, { codigo?: string; convenio?: string; prioridade?: string }>): LeadV2 {
  const dia = (iso: string) => diffDias(hoje, iso.length > 10 ? hojeDe(new Date(iso)) : iso);
  const quem = (e: { atendente?: string; auto?: boolean }) => (e.auto ? 'IA CRM' : e.atendente || l.atendente || 'Sistema');
  const evs = l.eventos.filter((e) => !ehEspelho(e) || e.tipo === 'contato' || e.tipo === 'comparecimento' || e.tipo === 'recepcao' || e.tipo === 'descarte' || e.tipo === 'agendamento');
  const msgs: MsgV2[] = [];
  const events: EvV2[] = [];
  let contactDay: number | null = null, contactBy: string | null = null, respondDay: number | null = null, respHour: number | null = null;
  let bookDay: number | null = null, noShowDay: number | null = null, calls = 0, discount = false, ultimaMsg: MsgV2 | undefined;
  for (const e of evs) {
    const d = dia(e.quando);
    const por = quem(e);
    switch (e.tipo) {
      case 'criado':
        events.push({ day: d, txt: `Lead entrou · ${l.exame || 'orçamento'} · ${reais(l.valor)}`, by: l.fonte === 'clinilink' || l.fonte === 'noshow' ? 'Clinilink' : por });
        break;
      case 'contato': {
        if (contactDay === null) { contactDay = d; contactBy = por; }
        if (e.canal === 'ligacao') { calls++; events.push({ day: d, txt: 'Ligação registrada', by: por }); break; }
        const n = e.msg && e.msg >= 1 && e.msg <= 11 ? e.msg : 0;
        if (n === 3) discount = true;
        if (n) { ultimaMsg = { n, day: d, by: por, hour: horaBelem(e.quando), resp: false, kind: 'WhatsApp' }; msgs.push(ultimaMsg); }
        events.push({ day: d, txt: n ? `Msg ${n} · ${TITULO_MSG.get(n) ?? 'Mensagem'} enviada (WhatsApp)` : 'Mensagem enviada (WhatsApp)', by: por });
        break;
      }
      case 'resposta':
        if (respondDay === null) { respondDay = d; respHour = horaBelem(e.quando); }
        if (ultimaMsg) ultimaMsg.resp = true;
        events.push({ day: d, txt: `Paciente respondeu${ultimaMsg ? ` à Msg ${ultimaMsg.n}` : ''} às ${horaBelem(e.quando)}h`, by: 'Paciente' });
        break;
      case 'agendamento':
        bookDay = d;
        events.push({ day: d, txt: `Agendou para ${l.agendamento?.data ? ddmm(l.agendamento.data) : 'a data combinada'} · confirmado no Clinilink`, by: por });
        break;
      case 'comparecimento':
        if (/^No show/i.test(e.texto)) { noShowDay = d; events.push({ day: d, txt: 'Não compareceu (no-show)', by: 'Clinilink' }); }
        else if (ehConversaoAtiva(e)) events.push({ day: d, txt: `${noShowDay !== null ? 'No-show recuperado · ' : ''}Compareceu e pagou ${reais(l.valor)}`, by: 'Clinilink' });
        else events.push({ day: d, txt: e.texto, by: por });
        break;
      case 'recepcao':
        events.push({ day: d, txt: 'Foi à recepção sem contato do comercial · compareceu e pagou', by: 'Clinilink' });
        break;
      case 'descarte': {
        const mot = /Motivo: ([^.]+)/.exec(e.texto)?.[1] ?? l.descarte?.motivo ?? 'Outro';
        events.push({ day: d, txt: e.auto ? `Descarte automático · motivo: ${mot}` : `Descartado · motivo: ${mot}`, by: por });
        break;
      }
      default:
        events.push({ day: d, txt: e.texto, by: por });
    }
  }
  if (l.fonte === 'noshow' && noShowDay === null) noShowDay = diffDias(hoje, l.d0);
  const stage = etapaDoLead(l);
  const convType = l.status === 'convertido_ativo' ? 'ativo' : l.status === 'convertido_organico' ? 'organico' : null;
  const apptDay = l.agendamento?.data ? diffDias(hoje, l.agendamento.data) : null;
  const card = l.cardId ? cards.get(l.cardId) : undefined;
  const estrelas = 1 + ESTRELAS.filter((c) => l.valor >= c).length;
  const motivo = l.status === 'descarte' ? l.descarte?.motivo ?? null : null;
  return {
    id: l.id, name: l.nome, phone: l.telefone, unit: l.unidade || 'Sem unidade', exams: [l.exame || 'Orçamento'], value: l.valor, resp: l.atendente || null,
    origem: l.origem || (l.fonte === 'noshow' ? 'No-show do Clinilink' : l.fonte === 'site' ? 'Site' : 'Não informada'), d0: diffDias(hoje, l.d0),
    stage, tipo: l.fonte === 'noshow' || AGENDAMENTO.test(l.exame) ? 'agendamento' : 'orcamento', isTest: Boolean(l.demo),
    sd: diffDias(hoje, l.status === 'negociacao' && l.retornoData && l.retornoData > l.statusDesde ? l.retornoData : l.status === 'aberto' ? l.d0 : l.statusDesde),
    contactDay, contactBy, respondDay, respHour, bookDay, apptDay, convDay: convType ? diffDias(hoje, l.statusDesde) : null, convType,
    noShowDay, recovered: noShowDay !== null && convType === 'ativo', discardDay: l.status === 'descarte' ? diffDias(hoje, l.statusDesde) : null,
    motivo: motivo && (MOTIVOS_DESCARTE as readonly string[]).includes(motivo) ? motivo : motivo ? 'Outro' : null, motivoTxt: motivo && !(MOTIVOS_DESCARTE as readonly string[]).includes(motivo) ? motivo : '',
    msgs, events, checkAttend: l.status === 'agendado' && apptDay !== null && apptDay < 0, calls, discount,
    fu: [], obs: l.obs ?? '', nextDay: l.retornoData ? diffDias(hoje, l.retornoData) : null,
    _v: passoV2(l, agora), _ver: l.eventos.length,
    _m: { cod: card?.codigo ?? '—', conv: card?.convenio || 'não informado', stars: estrelas, prio: card?.prioridade || (l.valor >= 1000 ? 'Alta' : 'Normal') },
  };
}

/** Um lead só, no formato da V2 e com a coluna do card no Pipelines (_c), igual ao /v2/dados: a resposta de uma ação já traz o lead
 *  pronto e a tela o troca na hora, sem baixar os ~3 MB de novo (pedido de 15/12: mudar o status e o lead ir na hora para a coluna). */
export function umLeadV2(estado: Estado, l: Lead, agora: Date): LeadV2 {
  const ats = l.cardId ? estado.pipelines.atribuicoes.filter((a) => a.cardId === l.cardId) : [];
  const s0 = ats[0]?.ultimoSnapshot;
  const cards = new Map(s0 && l.cardId ? [[l.cardId, { codigo: s0.codigo, convenio: s0.convenio, prioridade: s0.prioridade }]] : []);
  const v = leadParaV2(l, agora, hojeDe(agora), cards);
  for (const f of estado.pipelines.funis) {
    if (f.oculto || (f.dimensao !== 'orcamento' && f.dimensao !== 'agendamento')) continue;
    for (const a of visiveis(f, ats)) {
      const e = etapaDe(f, a.stageId);
      if (!e) continue;
      const dp = diaDoPeriodo(a, f);
      v._c = { f: f.dimensao, col: e.label, u: a.ultimoSnapshot.unidade || 'Sem unidade', v: valorExibido(a, estado.pipelines.extras[a.cardId]), fid: f.id, sid: e.id, dp: dp === null ? null : diffDias(hojeDe(agora), dp),
        e0: entradaDoCard(a, hojeDe(agora)), st: estrelas(valorExibido(a, estado.pipelines.extras[a.cardId]), f.valorEstrela), at: atrasado(a, f, agora) ? 1 : 0, dc: diasNaEtapa(a, agora), pq: porQueParado(f, a, l, agora) ?? undefined };
      return v;
    }
  }
  return v;
}

/** O mesmo passo que a V1 usa no diálogo de contato: o próximo da cadência, se já venceu e não é decisão. */
function passoV2(l: Lead, agora: Date): LeadV2['_v'] {
  const v = vistaDoLead(l, agora);
  const px = v.proximo && !v.proximo.passo.decisao && v.proximo.situacao !== 'futura' ? v.proximo : null;
  const p = v.proximo;
  const prox = p ? { r: p.passo.rotulo, m: p.msg ?? p.passo.msg ?? null, d: diffDias(hojeDe(agora), p.vence), h: p.passo.hora ?? null, dec: Boolean(p.passo.decisao) } : null;
  return { passo: px ? { id: px.passo.id, rotulo: px.passo.rotulo, msg: px.msg ?? px.passo.msg, canais: px.passo.canais } : null, contato: v.contato, prox };
}

/** Tudo o que a tela nova precisa: leads no formato do protótipo + cadastros reais (equipe, unidades, mensagens do guia). */
export function dadosV2(estado: Estado, agora: Date, usuario: { nome: string; perfil: string } | null) {
  const hoje = hojeDe(agora);
  const cards = new Map(estado.pipelines.atribuicoes.map((a) => [a.cardId, { codigo: a.ultimoSnapshot.codigo, convenio: a.ultimoSnapshot.convenio, prioridade: a.ultimoSnapshot.prioridade }]));
  const leads = estado.leads.map((l) => leadParaV2(l, agora, hoje, cards));
  // Jornada do paciente = as colunas do Pipelines (pedido do usuário 04/12/2026: os números têm que bater com o Kanban e a lista tem que
  // trazer exatamente aqueles cards). Mesmos cards do Kanban (visiveis: sem os removidos), em qualquer período.
  const porCard = new Map(leads.flatMap((v, i) => (estado.leads[i].cardId ? [[estado.leads[i].cardId as string, v] as const] : [])));
  const leadDoCard = new Map(estado.leads.filter((l) => l.cardId && !l.demo).map((l) => [l.cardId as string, l] as const));
  const cardsSemLead: LeadV2[] = [];
  for (const f of estado.pipelines.funis) {
    if (f.oculto || (f.dimensao !== 'orcamento' && f.dimensao !== 'agendamento')) continue;
    for (const a of visiveis(f, estado.pipelines.atribuicoes)) {
      const e = etapaDe(f, a.stageId);
      if (!e) continue;
      const s = a.ultimoSnapshot;
      const x = estado.pipelines.extras[a.cardId];
      const valor = valorExibido(a, x);
      const dp = diaDoPeriodo(a, f);
      const c = { f: f.dimensao, col: e.label, u: s.unidade || 'Sem unidade', v: valor, fid: f.id, sid: e.id, dp: dp === null ? null : diffDias(hoje, dp), e0: entradaDoCard(a, hoje), st: estrelas(valor, f.valorEstrela), at: atrasado(a, f, agora) ? 1 : 0, dc: diasNaEtapa(a, agora), pq: porQueParado(f, a, leadDoCard.get(a.cardId), agora) ?? undefined };
      const v = porCard.get(a.cardId);
      if (v) { if (!v._c) v._c = c; else cardsSemLead.push({ ...v, _c: c }); continue; } // o mesmo lead em dois funis conta nos dois
      const classe = classeDaEtapa(e.label);
      const stage = classe === 'ganho_ativo' || classe === 'recuperado' ? 'Convertido ativo' : classe === 'ganho_organico' ? 'Convertido orgânico' : classe === 'agendado' ? 'Agendado'
        : classe === 'perda' ? 'Descarte' : f.dimensao === 'agendamento' ? 'No-show' : /negocia/i.test(e.label.normalize('NFD').replace(/[̀-ͯ]/g, '')) ? 'Em negociação' : 'Em aberto';
      const d0 = diffDias(hoje, hojeDe(new Date(s.criadoEm || a.enteredAt)));
      cardsSemLead.push({
        id: `card:${a.cardId}`, name: s.paciente || 'Paciente', phone: s.contato || '', unit: c.u, exams: [s.itens.join(' · ') || s.subtitulo || 'Orçamento'], value: valor,
        resp: x?.responsavel || null, origem: s.origem || (f.dimensao === 'agendamento' ? 'No-show do Clinilink' : 'Não informada'), d0,
        stage, tipo: f.dimensao === 'agendamento' ? 'agendamento' : 'orcamento', isTest: false,
        contactDay: null, contactBy: null, respondDay: null, respHour: null, bookDay: null, apptDay: null, convDay: null, convType: null,
        noShowDay: f.dimensao === 'agendamento' ? d0 : null, recovered: classe === 'recuperado', discardDay: null, motivo: null, motivoTxt: '',
        msgs: [], events: [{ day: diffDias(hoje, hojeDe(new Date(a.enteredAt))), txt: `No Pipelines (${f.nome}) na coluna ${e.label}`, by: 'Clinilink' }],
        checkAttend: false, calls: 0, discount: false, fu: [], obs: x?.observacoesCrm ?? '', nextDay: null,
        _m: { cod: s.codigo ?? '—', conv: s.convenio || 'não informado', stars: 1 + ESTRELAS.filter((k) => valor >= k).length, prio: s.prioridade || 'Normal' },
        _v: { passo: null, contato: { ok: false, motivo: 'Card do Pipelines sem lead no CRM: abra no Pipelines.' } },
        _c: c, _card: true,
      });
    }
  }
  const hora = (msg: number) => Number((PASSOS.find((p) => p.msg === msg)?.hora ?? '10:00').slice(0, 2));
  const msgs = Object.fromEntries(MENSAGENS.filter((m) => m.n <= 11).map((m) => [m.n, [m.titulo, m.quando, hora(m.n), m.corpo, m.botoes]]));
  const meta = Object.fromEntries(MENSAGENS.filter((m) => m.situacao).map((m) => [m.n, m.situacao === 'aprovada' ? 'Aprovada' : 'Pendente']));
  /** "Leads" do Painel geral = cards que ENTRARAM nos pipelines (Em aberto do Orçamentos e do No-show), pelo dia em que entraram (pedido do usuário 02/12/2026). [dia relativo, tipo, unidade, quantos] */
  const ent = new Map<string, number>();
  const funis = new Map(estado.pipelines.funis.map((f) => [f.id, f]));
  for (const a of estado.pipelines.atribuicoes) {
    const f = funis.get(a.funilId);
    if (!f || f.oculto || (f.dimensao !== 'orcamento' && f.dimensao !== 'agendamento')) continue;
    const em = a.historico[0]?.em ?? a.enteredAt;
    if (!em) continue;
    const off = diffDias(hoje, hojeDe(new Date(em)));
    if (off < -400) continue;
    const k = `${off}|${f.dimensao}|${a.originSnapshot.unidade || 'Sem unidade'}`;
    ent.set(k, (ent.get(k) ?? 0) + 1);
  }
  const entradas = [...ent].map(([k, n]) => { const [d, t, u] = k.split('|'); return [Number(d), t, u, n] as const; });
  const contar = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  return {
    hoje, agora: agora.toISOString(), usuario,
    equipe: responsaveis(estado.atendentes),
    unidades: [...new Set(leads.map((l) => l.unit))].sort(),
    exames: contar(leads.map((l) => l.exams[0])).slice(0, 40).map(([n, q]) => [n, q]),
    origens: contar(leads.map((l) => l.origem)).map(([n, q]) => [n, q]),
    msgs, meta, leads, entradas, cardsSemLead,
    funis: estado.pipelines.funis.filter((f) => !f.oculto && (f.dimensao === 'orcamento' || f.dimensao === 'agendamento'))
      .map((f) => ({ id: f.id, nome: f.nome, dim: f.dimensao, cols: f.stages.map((e) => ({ id: e.id, label: e.label, classe: classeDaEtapa(e.label), topo: e.id === f.stages[0]?.id, cad: e.cadenciaDias ?? null })) })),
    /** prazo da coluna Sem retorno (sai no 8º dia): a Jornada mostra no selo da etapa */
    tetoSemRetorno: TETO_SEM_RETORNO,
  };
}
