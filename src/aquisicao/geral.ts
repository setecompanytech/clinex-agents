import { funilPorTelefonesEmLotes, listAgendamentosPeriodo, listClinicas, type AgendamentoFunil, type AgendamentoLista } from '../integrations/clinilink.js';
import { ehReacao, getHistory, usuarioDaIntegracao, type InovstarMessage } from '../integrations/inovstar.js';
import { sbAtualizar, sbLerEmOrdem, supabaseConfigurado } from '../lib/supabase.js';
import { cacheGravarVarios, cacheLerVarios, travaCurta } from '../lib/estado.js';
import { evt } from '../lib/log.js';
import { gravarEvento, T_EVENTOS, type EventoAq } from './campanhas.js';
import { chaveTel } from './funil.js';
import type { AdReferral } from './anuncios.js';
import { conversasJaCarregadas } from '../bi/fonte.js';
import { waitUntil } from '@vercel/functions';
import { ETAPAS_FUNIL } from '../bi/analise.js';

/**
 * ÚLTIMA MENSAGEM da conversa (pedido do usuário em 30/11/2026: "parou logo no início" é vago; saber quem falou por último e o quê).
 * de: paciente | amanda | equipe (com o nome do atendente). Nota interna, sistema e reação não contam.
 */
export type Ultima = { de: 'paciente' | 'amanda' | 'equipe'; nome?: string; texto: string; em: string; encerradaSemRetorno?: boolean };
/** Mensagens AUTOMÁTICAS de encerramento/pesquisa (saem no nome do atendente): não dizem onde a conversa parou, são puladas. */
const AUTOMATICA = /espero ter ajudado|falta de retorno|notamos que voc[eê] n[aã]o respondeu|obrigad[oa](\(a\))? por escolher|atendimento foi finalizado|mensagem autom[aá]tica|nosso hor[aá]rio de atendimento [eé]|participa[çc][aã]o na pesquisa|avalie (o|nosso) atendimento|^\[interactive\]$/i;
const FECHOU_SEM_RETORNO = /falta de retorno|notamos que voc[eê] n[aã]o respondeu/i;
export function ultimaMensagem(msgs: InovstarMessage[]): Ultima | undefined {
  const apiUser = usuarioDaIntegracao(msgs);
  let encerradaSemRetorno = false;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i] as InovstarMessage & { user?: { userId?: string; name?: string }; clientMessageId?: string; isPrivate?: boolean };
    if (m.type === 'system' || m.isWhisper || m.isPrivate || ehReacao(m)) continue;
    const t = texto(m).trim() || (m.type ? `[${m.type}]` : '');
    if (m.direction === 'out' && AUTOMATICA.test(t.replace(/^\*_?[^*:_\n]+:_?\*\s*/, ''))) { if (FECHOU_SEM_RETORNO.test(t)) encerradaSemRetorno = true; continue; }
    if (m.direction === 'in') return { de: 'paciente', texto: t.slice(0, 160), em: String(m.createdAt), encerradaSemRetorno };
    const daAmanda = /^agente-/.test(String(m.clientMessageId ?? '')) || /^\*?_?Amanda/i.test(t) || (apiUser && m.user?.userId === apiUser && !/^\*_/.test(t));
    if (daAmanda) return { de: 'amanda', texto: t.replace(/^\*?_?Amanda[^:\n]*:\*?_?\s*/i, '').slice(0, 160), em: String(m.createdAt), encerradaSemRetorno };
    const nome = t.match(/^\*_?([^*:_\n]+):_?\*/)?.[1]?.trim() ?? m.user?.name?.split(' ')[0];
    return { de: 'equipe', nome, texto: t.replace(/^\*_?[^*:_\n]+:_?\*\s*/, '').slice(0, 160), em: String(m.createdAt), encerradaSemRetorno };
  }
  return undefined;
}
/** O que a Amanda fez na última mensagem dela (para "parou depois que a Amanda ..."). */
function acaoDaAmanda(t: string): string {
  if (/unidade/i.test(t) && /(guam|tel[eé]graf)/i.test(t)) return 'perguntou a unidade';
  if (/consulta nova ou (um )?retorno/i.test(t)) return 'perguntou se é consulta nova ou retorno';
  if (/nome completo|data de nascimento/i.test(t)) return 'pediu os dados do paciente';
  if (/forma de pagamento/i.test(t)) return 'perguntou a forma de pagamento';
  if (/ainda quer seguir/i.test(t)) return 'mandou o lembrete (15 min)';
  if (/^(de nada|obrigad|que bom|tudo bem|se precisar|qualquer coisa)|tenha (um|uma) [oó]tim|at[eé] mais|estou (por aqui|[aà] disposi)/i.test(t)) return 'se despediu';
  if (/\b[1-3]\.\s.*(a partir das|\d{1,2}h)/is.test(t) || /hor[aá]rios?/i.test(t)) return 'mostrou os horários';
  if (/R\$\s?\d/.test(t)) return 'informou o valor';
  if (/equipe/i.test(t)) return 'avisou que a equipe ia continuar';
  if (/qual servi[çc]o|o que (voc[eê] )?(deseja|gostaria|precisa)/i.test(t)) return 'perguntou o que a pessoa precisa';
  return 'respondeu';
}
/** Motivo a partir da última mensagem (mais preciso que a etapa do BI) */
function motivoPelaUltima(u: Ultima): string {
  const fim = u.encerradaSemRetorno ? ' (encerrado por falta de retorno)' : '';
  if (u.de === 'paciente') return u.encerradaSemRetorno ? 'Paciente escreveu por último e o atendimento foi encerrado sem resposta' : 'Paciente escreveu por último e ficou SEM RESPOSTA nossa';
  if (u.de === 'amanda') { const a = acaoDaAmanda(u.texto); return a === 'se despediu' ? 'Encerrou a conversa sem agendar (a Amanda se despediu)' : `Parou de responder depois que a Amanda ${a}${fim}`; }
  return `Parou de responder depois da equipe${u.nome ? ` (${u.nome})` : ''}${fim}`;
}

/** Conversa da Amanda no BI (situação final, etapa e motivo da transferência) */
type ConvBI = { id: string; status: string; estagio?: number; etapa?: string; motivo?: string };
/**
 * MOTIVO DO NÃO AGENDAMENTO (pedido do usuário em 30/11/2026), a partir do que o BI registrou da conversa da Amanda:
 * transferida (e por quê), parou de responder (em que etapa), encerrou, urgência, em andamento; sem conversa no BI = equipe direto.
 */
export function motivoNaoAgendou(c: ConvBI | undefined, u?: Ultima): string {
  // parou de responder / sem conversa no BI: a última mensagem diz exatamente onde parou e quem falou por último
  if (u && (!c || c.status !== 'transferida')) return motivoPelaUltima(u);
  if (!c) return 'Atendida direto pela equipe (a Amanda não conversou)';
  const etapa = typeof c.estagio === 'number' ? ETAPAS_FUNIL[c.estagio] : c.etapa;
  const onde: Record<string, string> = { 'Iniciou a conversa': 'logo no início', 'Serviço identificado': 'depois de saber o serviço e o valor', 'Horários oferecidos': 'depois de ver os horários', 'Dados do paciente': 'na hora de passar os dados', 'Agendamento confirmado': 'depois de agendar' };
  const m = String(c.motivo ?? '');
  if (c.status === 'transferida') {
    const pq = /falha da amanda|cr[eé]dito|quota|timeout|indispon/i.test(m) ? 'falha técnica da IA'
      : /or[çc]amento/i.test(m) ? 'pedido de orçamento'
      : /retorno/i.test(m) ? 'retorno (a equipe agenda)'
      : /pedido|imagem|foto/i.test(m) ? 'enviou foto do pedido médico'
      : /link de cr[eé]dito/i.test(m) ? 'pagamento por link de crédito'
      : /j[aá] pag/i.test(m) ? 'disse que já pagou'
      : /conv[eê]nio|plano/i.test(m) ? 'convênio'
      : /n[aã]o conseguiu entender|[aá]udio/i.test(m) ? 'a Amanda não entendeu (áudio/foto)'
      : /veracidade/i.test(m) ? 'resposta bloqueada pela trava da IA'
      : /sem agenda|n[aã]o tem vaga|sem vaga/i.test(m) ? 'sem vaga na agenda'
      : /reagend|cancel/i.test(m) ? 'reagendar/cancelar'
      : /agendamento feito pela amanda/i.test(m) ? 'Amanda reservou, falta a equipe confirmar'
      : /atendente|humano|pessoa|equipe/i.test(m) ? 'pediu para falar com a equipe'
      : m ? m.replace(/\s+/g, ' ').slice(0, 60) : 'motivo não registrado';
    return `Passou para a equipe: ${pq}`;
  }
  if (c.status === 'abandonada') return `Parou de responder ${onde[etapa ?? ''] ?? (etapa ? `em "${etapa}"` : '')}`.trim();
  if (c.status === 'finalizada') return 'Encerrou a conversa sem agendar';
  if (c.status === 'emergencia') return 'Urgência: orientado a procurar atendimento de emergência';
  if (c.status === 'andamento') return `Conversa em andamento (${onde[etapa ?? ''] ?? etapa ?? 'sem etapa'})`;
  return 'Não agendou';
}


/**
 * FUNIL GERAL DE AQUISIÇÃO (pedido do usuário em 27/11/2026): todas as conversas que vieram de ANÚNCIO da Meta (as etiquetas "AD - ..."
 * da Inovstar), separado das campanhas do painel. Etapas: veio do anúncio (qual anúncio) e mandou mensagem -> agendou / não agendou
 * -> pagou na clínica -> foi atendido pelo médico.
 *   - cada conversa de anúncio vira uma linha em aquisicao_eventos (etapa 'lead', campanha 'ads:<id do anúncio>'), gravada pelo
 *     webhook na hora da 1ª mensagem (e as antigas, pelo scripts/importar-anuncios.ts);
 *   - "agendou" = a mensagem de CONFIRMAÇÃO (Paciente / Procedimento / Data) enviada no WhatsApp, procurada em segundo plano a cada
 *     10 min (sincronizarConfirmacoes) e guardada na linha; ou um agendamento no Clinilink com o mesmo telefone;
 *   - pagou / atendido: Clinilink ao vivo (rota /v1/agendamento/funil; se ela não responder, a lista de agendamentos das unidades).
 */
export const PREFIXO = 'ads:';

export type Confirmacao = { em: string; servico: string; data: string; quem: string; valor?: number; paciente?: string };
const texto = (m: { text?: unknown }) => String(typeof m.text === 'object' && m.text ? ((m.text as { text?: string; body?: string }).text ?? (m.text as { body?: string }).body ?? '') : (m.text ?? ''));
export const ehConfirmacao = (t: string) => /Procedimento:/i.test(t) && /(Data:|📆)/.test(t) && /Paciente:/i.test(t) && !/Or[çc]amento N/i.test(t);
/**
 * TODAS as mensagens de confirmação ENVIADAS ao paciente (nota interna não conta) depois de `desde`, uma por agendamento
 * (pedido do usuário em 30/11: a mesma pessoa agendou 2 pacientes na mesma conversa, e isso precisa aparecer).
 * A mesma confirmação reenviada (mesmo paciente, serviço e data) conta uma vez.
 */
export function confirmacoesNasMensagens(msgs: InovstarMessage[], desde: string): Confirmacao[] {
  const out: Confirmacao[] = [];
  const vistas = new Set<string>();
  for (const o of msgs) {
    if (o.direction !== 'out' || o.isWhisper || (o as { isPrivate?: boolean }).isPrivate) continue;
    const t = texto(o);
    if (!ehConfirmacao(t) || String(o.createdAt) < desde) continue;
    const c: Confirmacao = {
      em: String(o.createdAt), servico: (t.match(/Procedimento:\s*([^\n]+)/i)?.[1] ?? '').replace(/\*/g, '').trim(), data: t.match(/Data:\s*\**\s*(\d{2}\/\d{2}(?:\/\d{4})?)/i)?.[1] ?? '',
      quem: /^\*?_?Amanda/i.test(t) ? 'Amanda' : (t.match(/^\*_?([^*:_\n]+):/)?.[1]?.trim() ?? 'equipe'),
      paciente: (t.match(/Paciente:\s*([^\n]+)/i)?.[1] ?? '').replace(/\*/g, '').trim() || undefined,
      // "Valor particular: R$ 100,00" / "Valor no combo: R$ 180,00" (projeção de receita)
      valor: ((v) => (v ? Number(v.replace(/\./g, '').replace(',', '.')) : undefined))(t.match(/Valor[^:\n]*:\s*R\$\s*([\d.]+,\d{2}|[\d.]+)/i)?.[1]),
    };
    const k = `${(c.paciente ?? '').toLowerCase()}|${c.servico.toLowerCase()}|${c.data}`;
    if (vistas.has(k)) continue;
    vistas.add(k); out.push(c);
  }
  return out;
}
/** A 1ª confirmação (compatível com o que já estava gravado). */
export const confirmacaoNasMensagens = (msgs: InovstarMessage[], desde: string): Confirmacao | undefined => confirmacoesNasMensagens(msgs, desde)[0];

/** Webhook: a conversa veio de anúncio -> grava (uma vez por telefone por anúncio). */
export async function registrarConversaDeAnuncio(p: { ad: AdReferral; telefone: string; atendimento: string; contato?: string | null; etiqueta?: string; quando?: string }) {
  if (!supabaseConfigurado()) return false;
  const tel = chaveTel(p.telefone);
  const id = p.ad.sourceId || 'sem-id';
  return gravarEvento({
    campanha: `${PREFIXO}${id}`, etapa: 'lead', chave: `${PREFIXO}${tel}:${id}`, telefone: tel, atendimento: p.atendimento, contato: p.contato ?? null, t: p.quando,
    dados: { titulo: p.ad.headline ?? '(sem título)', origem: p.ad.source ?? null, anuncio: id, url: p.ad.sourceUrl ?? null, etiqueta: p.etiqueta ?? null },
  });
}

/**
 * Em segundo plano (de carona no webhook, no máximo a cada 10 min): procura as confirmações das conversas de anúncio.
 * Sem confirmação: confere até 30 dias. Com confirmação: continua conferindo por 14 dias (pode vir outro agendamento na mesma conversa)
 * e regrava as antigas que só tinham a 1ª confirmação (sem a lista `confirmacoes`).
 */
export async function sincronizarConfirmacoes(max = 25, forcar = false): Promise<number> {
  if (!supabaseConfigurado() || (!forcar && !(await travaCurta('aquisicao:sync-confirmacoes', 3 * 60_000)))) return 0;
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recente = Date.now() - 14 * 86_400_000;
  const leads = (await sbLerEmOrdem<EventoAq>(T_EVENTOS, { filtro: { campanha: `like.${PREFIXO}*`, etapa: 'eq.lead' }, desde, ritmo: { esperaMs: 20_000, tentativas: 1 } }))
    .filter((l) => { const d = l.dados as { confirmacao?: unknown; confirmacoes?: unknown }; return l.atendimento && (!d.confirmacao || !d.confirmacoes || Date.parse(l.t) >= recente); })
    // quem foi conferido há menos de 1 h espera a vez; os mais antigos sem conferência primeiro
    .filter((l) => forcar || !(l.dados as { conferidoEm?: string }).conferidoEm || Date.now() - Date.parse(String((l.dados as { conferidoEm?: string }).conferidoEm)) > 3_600_000)
    .sort((a, b) => Number(Boolean((a.dados as { ultima?: unknown }).ultima)) - Number(Boolean((b.dados as { ultima?: unknown }).ultima)) || String((a.dados as { conferidoEm?: string }).conferidoEm ?? '').localeCompare(String((b.dados as { conferidoEm?: string }).conferidoEm ?? '')))
    .slice(0, max);
  let achou = 0;
  for (const l of leads) {
    try {
      const { messages } = await getHistory(l.atendimento!, 50, true);
      const confs = confirmacoesNasMensagens(messages, l.t);
      if (confs.length) achou++;
      const ultima = ultimaMensagem(messages);
      await sbAtualizar(T_EVENTOS, { id: `eq.${l.id}` }, { dados: { ...l.dados, conferidoEm: new Date().toISOString(), ...(confs.length ? { confirmacao: confs[0], confirmacoes: confs } : {}), ...(ultima ? { ultima } : {}) } });
    } catch { /* tenta de novo na próxima rodada */ }
  }
  if (leads.length) evt('aquisicao', { sync: 'confirmacoes', conferidas: leads.length, achou });
  return achou;
}

/**
 * Importação das conversas de anúncio que aconteceram ANTES do funil geral existir (rota protegida, em lotes).
 * Só GRAVA no funil (com a confirmação, se já houver): não aplica etiqueta na Inovstar.
 */
export async function importarConversasDeAnuncio(ids: string[]): Promise<{ gravadas: number; jaExistiam: number; semAnuncio: number; falhas: number }> {
  const r = { gravadas: 0, jaExistiam: 0, semAnuncio: 0, falhas: 0 };
  for (const id of ids) {
    try {
      const { messages } = await getHistory(id, 50, true);
      const m = messages.find((x) => x.direction === 'in' && (x as { adReferral?: AdReferral }).adReferral) as (InovstarMessage & { adReferral: AdReferral; contact?: { waId?: string; name?: string } }) | undefined;
      if (!m) { r.semAnuncio++; continue; }
      const tel = chaveTel(String(m.contact?.waId ?? '').split('@')[0]);
      if (tel.length < 10) { r.falhas++; continue; }
      const idAd = m.adReferral.sourceId || 'sem-id';
      const confs = confirmacoesNasMensagens(messages, String(m.createdAt));
      const nova = await gravarEvento({
        campanha: `${PREFIXO}${idAd}`, etapa: 'lead', chave: `${PREFIXO}${tel}:${idAd}`, telefone: tel, atendimento: id, contato: m.contact?.name ?? null, t: String(m.createdAt),
        dados: { titulo: m.adReferral.headline ?? '(sem título)', origem: m.adReferral.source ?? null, anuncio: idAd, url: m.adReferral.sourceUrl ?? null, etiqueta: null, importado: true, conferidoEm: new Date().toISOString(), ...(confs.length ? { confirmacao: confs[0], confirmacoes: confs } : {}) },
      });
      if (nova) r.gravadas++; else r.jaExistiam++;
    } catch { r.falhas++; }
  }
  cache = null;
  return r;
}

// ------------------------------------------------------------------------------------------------ o funil
/**
 * REGRA (pedido do usuário em 30/11/2026): cada etapa conta NO DIA EM QUE ACONTECEU.
 *   mandou mensagem -> dia em que a conversa de anúncio chegou
 *   agendou         -> dia do agendamento (a mensagem de confirmação; sem ela, quando o agendamento foi criado no Clinilink)
 *   pagou           -> dia do pagamento da O.S. (sem a consulta completa do Clinilink: o dia do agendamento quitado)
 *   atendido        -> dia da consulta
 * Ex.: escreveu em 29/11 e foi agendada em 30/11 -> mensagem no dia 29, agendamento no dia 30.
 * Cada agendamento do Clinilink conta UMA vez: o mesmo telefone em mais de uma conversa reparte os agendamentos (repartirAgendamentos).
 */
export type LeadGeral = {
  quando: string; contato: string | null; telefone: string; origem: string | null; titulo: string; anuncio: string; etiqueta: string | null; atendimento: string | null;
  agendou: boolean; agendadoEm?: string; agendadoEmAprox?: boolean; confirmacao?: Confirmacao;
  /** todas as confirmações da conversa (uma por paciente/agendamento) e quantos agendamentos a pessoa fez */
  confirmacoes: Confirmacao[]; agendamentos: number;
  /** agendamentos do Clinilink que CONTAM no número mas não estão nas confirmações (ex.: retorno marcado pela equipe depois da consulta): a lista mostra para bater com o cartão */
  outrosAgendamentos?: { data: string; servico: string; profissional?: string; status: string; valor: number; retorno: boolean }[];
  /** quem não agendou: o motivo (última mensagem + o que o BI registrou) */
  motivo?: string;
  ultima?: Ultima;
  agendamento?: { data: string; servico: string; profissional?: string; especialidade?: string | null; unidade?: string | null; status: string; valor?: number };
  /** valor do que foi agendado (Clinilink; sem ele, o valor da mensagem de confirmação) */
  valorAgendado: number;
  pagou: boolean; pagoEm?: string; atendido: boolean; atendidoEm?: string; valorPago: number; operadora?: string | null;
  /** agendamento quitado na agenda do Clinilink sem O.S. paga confirmada (a consulta completa não respondeu para este telefone) */
  quitadoNaoConfirmado?: boolean;
  /** agendamentos desta conversa em que o paciente faltou (status "faltou" no Clinilink); `crm`: o card no funil No-show do CRM, se houver */
  faltas?: { id?: string; data: string; servico: string; valor: number; crm?: NoShowCrm | null }[];
  /** o agendamento foi achado pelo nome do paciente: o telefone do cadastro no Clinilink (mascarado), diferente do da conversa */
  telCadastro?: string;
  /** em quais métricas do período escolhido esta pessoa entra */
  noPeriodo: { mensagem: boolean; agendou: boolean; naoAgendou: boolean; pagou: boolean; atendido: boolean };
};
export type LinhaAnuncio = { titulo: string; anuncio: string; etiqueta: string | null; origens: Record<string, number>; pessoas: number; agendaram: number; naoAgendaram: number; pagaram: number; atendidos: number; receita: number; projecao: number; agendamentos: number; conversao: number | null };
/** Card do paciente no funil No-show do CRM: a coluna em que está agora e desde quando. */
export type NoShowCrm = { coluna: string; cor?: string; desde: string };
export type FunilGeral = { desde: string; ate: string; geradoEm: string; fonteClinilink: 'funil' | 'lista' | 'indisponivel'; avisoClinilink?: string; avisoAtualizacao?: string; total: { pessoas: number; agendaram: number; naoAgendaram: number; pagaram: number; atendidos: number; receita: number; projecao: number; agendamentos: number }; anuncios: LinhaAnuncio[]; leads: LeadGeral[] };

/** telefone completo, formatado: (91) 98372-3828 (a equipe precisa do número para retornar) */
const mascarar = (t: string) => (t.length >= 10 ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : t || '—');
const diaBelem = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date(iso));
const somaDias = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** quem escreveu até 60 dias antes do período pode ter agendado, pago ou sido atendido dentro dele */
const JANELA_ANTES = 60;

const semAc = (t: string) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** dd/mm do agendamento no fuso de Belém */
const diaMes = (iso: string) => diaBelem(iso).slice(5).split('-').reverse().join('/');
export type AgNorm = { telefone: string; /** agendamentoId do Clinilink (o card do No-show no CRM tem esse id) */ id?: string; quando: string; criadoEm?: string; status: string; valor: number; servico: string; profissional?: string; especialidade?: string | null; unidade?: string | null; pago: number; pagoEm?: string | null; operadora?: string | null; temOsPaga: boolean;
  /** só pela lista da agenda: status quitado/check-in/atendido, mas sem O.S. paga confirmada (não soma receita) */
  quitadoSemConfirmacao?: boolean;
  /** nome do paciente no Clinilink (só pela consulta completa) */ paciente?: string;
  /** achado pelo NOME do paciente: o telefone do cadastro no Clinilink, diferente do da conversa (caso Jackson, 15/12/2026) */ telCadastro?: string };
let cache: { chave: string; em: number; dados: FunilGeral } | null = null;

// ------------------------------------------------------------------------------------------------ o mesmo telefone em mais de uma conversa
/** palavras do título do anúncio (ou do serviço) que não dizem QUAL é o serviço */
const GENERICAS = new Set(['consulta', 'consultas', 'exame', 'exames', 'apenas', 'valor', 'valores', 'desconto', 'promocao', 'gratis', 'agende', 'agendar', 'agora', 'clinica', 'clinex', 'reais', 'completo', 'completa', 'total', 'hoje', 'unidade', 'especial', 'oferta', 'medico', 'medica', 'atendimento', 'particular']);
/** radical (6 letras) de cada palavra que diz o serviço: "Dermatologista" e "DERMATOLOGIA" -> "dermat"; "USG" -> "ultras" */
const radicais = (t: string) => new Set(semAc(t).split(/[^a-z]+/).map((w) => (w === 'usg' ? 'ultrassom' : w)).filter((w) => w.length >= 5 && !GENERICAS.has(w)).map((w) => w.slice(0, 6)));
const emComum = (a: Set<string>, b: Set<string>) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
const instante = (iso: string | undefined) => Date.parse(String(iso ?? '')) || 0;
/** o anúncio fala do serviço deste agendamento: a especialidade no título, ou anúncio de check-up/exames e agendamento de exame */
function anuncioDoServico(titulo: string, a: AgNorm): boolean {
  if (emComum(radicais(titulo), radicais(`${a.servico} ${a.especialidade ?? ''}`)) > 0) return true;
  return /check|exame/.test(semAc(titulo)) && !/consulta/.test(semAc(a.servico));
}
/** O agendamento que uma mensagem de confirmação marcou: o do mesmo dia, não cancelado, com o serviço mais parecido (a ordem dos exames muda entre a mensagem e o Clinilink). */
function agendamentoDaConfirmacao(c: Pick<Confirmacao, 'data' | 'servico'>, ags: AgNorm[]): AgNorm | undefined {
  if (!c.data) return undefined;
  const r = radicais(c.servico);
  let melhor: AgNorm | undefined, nota = -1;
  for (const a of ags) {
    if (diaMes(a.quando) !== c.data.slice(0, 5)) continue;
    const n = (a.status !== 'cancelado' ? 1000 : 0) + emComum(r, radicais(a.servico));
    if (n > nota || (n === nota && melhor && a.quando < melhor.quando)) { melhor = a; nota = n; }
  }
  return melhor;
}
/** Os agendamentos que já aparecem nas confirmações da conversa (cada confirmação casa com um só). */
export function casarConfirmacoes(confs: Pick<Confirmacao, 'data' | 'servico'>[], ags: AgNorm[]): Set<AgNorm> {
  const casados = new Set<AgNorm>();
  for (const c of confs) { const a = agendamentoDaConfirmacao(c, ags.filter((x) => !casados.has(x))); if (a) casados.add(a); }
  return casados;
}
export type ConversaDoTelefone = { t: string; titulo: string; confs: Confirmacao[] };
/**
 * O mesmo telefone em mais de uma conversa de anúncio (caso real: Rozilda, 07/12/2026, anúncio de dermatologista às 12:02 e de
 * check-up às 14:55): cada agendamento do Clinilink conta UMA vez, numa conversa só (pedido do usuário 09/12/2026; antes cada
 * conversa somava todos os agendamentos do telefone e o dia 07/12 deu 8 agendamentos em vez de 6). Para cada agendamento:
 *   1. a conversa em que ele foi confirmado (a mensagem de confirmação do mesmo dia);
 *   2. sem confirmação, a conversa do anúncio daquele serviço (o título com a especialidade; check-up/exames -> exames);
 *   3. entre as que sobrarem, a última conversa antes de o agendamento ser criado no Clinilink (sem a data de criação, a última
 *      antes da consulta).
 * Só concorrem as conversas que chegaram até o dia da consulta (a regra de sempre). Devolve os agendamentos de cada conversa.
 */
export function repartirAgendamentos(convs: ConversaDoTelefone[], ags: AgNorm[]): AgNorm[][] {
  const candidata = (i: number, a: AgNorm) => a.quando >= diaBelem(convs[i].t);
  if (convs.length <= 1) return convs.map((_, i) => ags.filter((a) => candidata(i, a)));
  const dono = new Map<AgNorm, number>();
  const confs = convs.flatMap((c, i) => c.confs.map((x) => ({ i, x }))).sort((p, q) => instante(p.x.em) - instante(q.x.em));
  for (const { i, x } of confs) {
    const a = agendamentoDaConfirmacao(x, ags.filter((g) => !dono.has(g) && candidata(i, g)));
    if (a) dono.set(a, i);
  }
  const ordem = convs.map((_, i) => i).sort((p, q) => instante(convs[p].t) - instante(convs[q].t));
  for (const a of ags) {
    if (dono.has(a)) continue;
    const cands = ordem.filter((i) => candidata(i, a));
    if (!cands.length) continue;
    const doServico = cands.filter((i) => anuncioDoServico(convs[i].titulo, a));
    const pool = doServico.length ? doServico : cands;
    const antes = a.criadoEm ? pool.filter((i) => instante(convs[i].t) <= instante(a.criadoEm)) : pool;
    dono.set(a, antes.length ? antes[antes.length - 1] : pool[0]);
  }
  const partes: AgNorm[][] = convs.map(() => []);
  for (const a of ags) { const i = dono.get(a); if (i !== undefined) partes[i].push(a); }
  return partes;
}

/** A consulta completa do Clinilink falhou para TODOS os telefones há pouco (Clinilink fora): não insiste por 10 min. */
let rotaFunilFalhouEm = 0;

/**
 * O QUE O CLINILINK TEM DE CADA TELEFONE, guardado no Redis (todas as instâncias da Vercel enxergam).
 * Lentidão de 14/12/2026: o funil levava 62 s para abrir, quase tudo esperando o Clinilink (lotes em fila; cada lote custa ~3 s no
 * banco dele, que confere o telefone de todos os pacientes a cada consulta). O cache era por instância e por período: instância nova
 * da Vercel, ou trocar de Hoje para 7 dias, refazia as ~300 consultas. Agora:
 * - cada telefone fica guardado 36 h com os agendamentos CRIADOS nos últimos 130 dias (cobre Mês passado com os 60 dias de janela);
 *   cada período filtra os seus pela data de criação, como a consulta faria;
 * - a tela usa o que está guardado e só espera telefone que nunca foi consultado (lead novo);
 * - o que tem mais de 10 min é atualizado em segundo plano, por UMA instância de cada vez (trava no Redis): o banco do Clinilink
 *   não aguenta consultas simultâneas (medido em 11/12: três ao mesmo tempo estouram as três).
 */
const RD_TEL = 'funil:clinilink:v1:';
const FRESCO_MS = 10 * 60_000;
const GUARDA_S = 36 * 3600;
const RECUO_DIAS = 130;
type TelGuardado = { em: number; desde: string; ags: AgNorm[] };
/** espelho do Redis nesta instância (poupa a ida ao Redis na atualização automática de 30 s da tela) */
const memTel = new Map<string, TelGuardado>();
async function lerTels(chaves: string[]): Promise<Map<string, TelGuardado>> {
  const agora = Date.now(), out = new Map<string, TelGuardado>(), ir: string[] = [];
  for (const [k, g] of memTel) if (agora - g.em > GUARDA_S * 1000) memTel.delete(k);
  for (const k of chaves) { const m = memTel.get(k); if (m && agora - m.em < FRESCO_MS) out.set(k, m); else ir.push(k); }
  const brutos = await cacheLerVarios(ir.map((k) => RD_TEL + k));
  ir.forEach((k, i) => {
    let g: TelGuardado | undefined;
    try { g = brutos[i] ? (JSON.parse(brutos[i]!) as TelGuardado) : undefined; } catch { /* corrompido: consulta de novo */ }
    const m = memTel.get(k), melhor = g && (!m || g.em > m.em) ? g : m;
    if (melhor) { memTel.set(k, melhor); out.set(k, melhor); }
  });
  return out;
}
async function guardarTels(chaves: string[], desde: string, ags: AgNorm[]) {
  const em = Date.now(), porTel = new Map<string, AgNorm[]>();
  for (const a of ags) porTel.set(a.telefone, [...(porTel.get(a.telefone) ?? []), a]);
  const itens: [string, string][] = chaves.map((k) => { const g = { em, desde, ags: porTel.get(k) ?? [] }; memTel.set(k, g); return [RD_TEL + k, JSON.stringify(g)]; });
  await cacheGravarVarios(itens, GUARDA_S);
}
/** Atualiza em segundo plano os telefones com dado velho. Uma instância por vez; se outra já está atualizando, não faz nada. */
function atualizarTelsEmSegundoPlano(chaves: string[], desde: string) {
  waitUntil((async () => {
    if (!(await travaCurta('funil:clinilink:atualizando', 70_000))) return;
    await funilPorTelefonesEmLotes(chaves, desde, 50_000, (lote, ags) => guardarTels(lote.map(chaveTel), desde, ags.map(doFunil)));
  })().catch(() => { /* fica o dado anterior; a próxima abertura tenta de novo */ }));
}
const doFunil =(a: AgendamentoFunil): AgNorm => {
  const pagas = (a.os ?? []).filter((o) => o.status === 'paga' || o.valorPago > 0);
  const pagoEm = pagas.map((o) => o.pagaEm).filter(Boolean).sort()[0] ?? null;
  return { telefone: chaveTel(a.telefone), id: a.agendamentoId, quando: a.dataHora, criadoEm: a.criadoEm, status: a.status, valor: Number(a.valor) || 0, servico: (a.procedimentos ?? []).join(' + '), profissional: a.profissional?.nome, especialidade: a.profissional?.especialidade, unidade: a.unidade, pago: pagas.reduce((s, o) => s + (Number(o.valorPago) || 0), 0), pagoEm, operadora: pagas[0]?.operadora ?? null, temOsPaga: pagas.length > 0, paciente: a.paciente?.nome || undefined };
};
/**
 * Agendamentos do Clinilink pela lista das unidades (sem O.S. e sem pagamento), só para os telefones que a consulta completa não trouxe.
 * Pedido de 11/12/2026: aqui NÃO se inventa pagamento. Antes, "quitado" virava "Pago" com a data da CONSULTA (paciente que pagou hoje
 * para janeiro aparecia "Pago 12/01" e fora da receita do dia). Agora fica "quitado na agenda, pagamento não confirmado" e não soma receita.
 */
async function pelaLista(telefones: string[], desde: string, ate: string): Promise<AgNorm[]> {
  const alvo = new Set(telefones.map(chaveTel));
  const ags: AgNorm[] = [];
  const fimLista = somaDias(ate, 60);
  for (const u of await listClinicas()) {
    // a lista vai por data da consulta, em janelas de até 60 dias
    for (let ini = desde; ini <= fimLista; ini = somaDias(ini, 60)) {
      const fim = somaDias(ini, 59) < fimLista ? somaDias(ini, 59) : fimLista;
      for (const a of await listAgendamentosPeriodo(u.id, ini, fim)) {
        const t = chaveTel(a.paciente?.telefone);
        if (!alvo.has(t)) continue;
        const quitado = ['quitado', 'checkin', 'atendido'].includes(a.status);
        ags.push({ telefone: t, id: a.agendamentoId, quando: a.dataHora, status: a.status, valor: Number(a.valorTotal) || 0, servico: (a.procedimentos ?? []).map((p) => p.nome).join(' + '), profissional: a.profissional?.nome, especialidade: null, unidade: a.unidade?.nome ?? u.nome, pago: 0, pagoEm: null, operadora: null, temOsPaga: false, quitadoSemConfirmacao: quitado || undefined });
      }
    }
  }
  return ags;
}
/** Agendamentos do Clinilink para os telefones: rota do funil (com O.S., pagamento e data de criação), em lotes pequenos; o que não responder, pela lista das unidades. */
export async function agendamentosDoClinilink(telefones: string[], desde: string, ate: string): Promise<{ ags: AgNorm[]; fonte: FunilGeral['fonteClinilink']; aviso?: string }> {
  // na ordem recebida (o lead mais recente primeiro): se o prazo acabar, quem fica sem confirmação é o lead antigo
  const chaves = [...new Set(telefones.map(chaveTel).filter((k) => k.length >= 10))];
  if (!chaves.length) return { ags: [], fonte: 'funil' };
  const agora = Date.now();
  const recuo = somaDias(diaBelem(new Date(agora).toISOString()), -RECUO_DIAS);
  const desdeConsulta = desde < recuo ? desde : recuo;
  const guardados = await lerTels(chaves);
  const serve = (k: string) => { const g = memTel.get(k) ?? guardados.get(k); return g && g.desde <= desde ? g : undefined; };
  const nunca = chaves.filter((k) => !serve(k));
  const velhos = chaves.filter((k) => { const g = serve(k); return g && agora - g.em >= FRESCO_MS; });
  let faltam: string[] = [], motivo = 'a consulta completa falhou há pouco';
  if (nunca.length && Date.now() - rotaFunilFalhouEm < 10 * 60_000) faltam = nunca;
  else if (nunca.length) {
    try {
      const r = await funilPorTelefonesEmLotes(nunca, desdeConsulta, 55_000, (lote, ags) => guardarTels(lote.map(chaveTel), desdeConsulta, ags.map(doFunil))); // prazo: a função da Vercel tem 120 s
      faltam = r.falharam.map(chaveTel);
      motivo = r.erro ?? motivo;
      if (faltam.length === nunca.length) rotaFunilFalhouEm = Date.now();
    } catch (e) { motivo = (e as Error).message; faltam = nunca; rotaFunilFalhouEm = Date.now(); }
  }
  if (velhos.length && Date.now() - rotaFunilFalhouEm >= 10 * 60_000) atualizarTelsEmSegundoPlano(velhos, desdeConsulta);
  // a consulta pega desde `desdeConsulta`; este período só quer os agendamentos criados a partir de `desde` (o mesmo corte da consulta)
  const doFunilOk = chaves.flatMap((k) => serve(k)?.ags ?? []).filter((a) => !a.criadoEm || diaBelem(a.criadoEm) >= desde);
  if (!faltam.length) return { ags: doFunilOk, fonte: 'funil' };
  const parcial = faltam.length < chaves.length;
  const aviso = `A consulta completa do Clinilink não respondeu para ${parcial ? `${faltam.length} de ${chaves.length} telefones` : 'nenhum telefone'} (${motivo.slice(0, 80)}): para ${parcial ? 'esses' : 'todos'}, pagamento e operadora ficam sem confirmação (agendamento quitado aparece como "pagamento não confirmado" e não entra na receita) e, sem a mensagem de confirmação, a data do agendamento é aproximada.`;
  try {
    return { ags: [...doFunilOk, ...(await pelaLista(faltam, desde, ate))], fonte: parcial ? 'funil' : 'lista', aviso };
  } catch (e2) {
    if (parcial) return { ags: doFunilOk, fonte: 'funil', aviso };
    return { ags: [], fonte: 'indisponivel', aviso: `O Clinilink não respondeu (${(e2 as Error).message.slice(0, 80)}): só a confirmação no WhatsApp conta como agendado.` };
  }
}

// ------------------------------------------------------------------------------------------------ o paciente com outro telefone no Clinilink
/*
 * Caso Jackson (15/12/2026): a confirmação saiu pelo WhatsApp da conversa (98506-3306), mas o cadastro dele no Clinilink tem outro
 * telefone. Pelo telefone o funil não achava o agendamento e a linha ficava sem Atendido, Pago e No-show (ele faltou no dia 14/12).
 * Agora: confirmação sem agendamento no mesmo dia pelo telefone da conversa -> procura na agenda daquele dia (todas as unidades) o
 * paciente com o mesmo nome; achou UM telefone, os agendamentos DESTE paciente nesse telefone entram na conversa (com pagamento e O.S.,
 * pela consulta completa). A busca na agenda roda em segundo plano, na mesma fila da atualização dos telefones (o banco do Clinilink não
 * aguenta consultas simultâneas), e fica guardada: a tela mostra na atualização seguinte.
 */
const CONECTIVOS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
export const tokensNome = (n?: string | null) => semAc(n ?? '').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w && !CONECTIVOS.has(w));
/**
 * Mesmo paciente pelo nome: o nome inteiro igual; ou (com 2 palavras ou mais nos dois) o mesmo primeiro nome e o mesmo último, ou
 * todas as palavras do nome mais curto no mais longo ("Jackson Rodrigues" e "Jackson Rodrigues Ferreira"). Sem acento, sem "de/da/dos".
 */
export function mesmoNome(a?: string | null, b?: string | null): boolean {
  const x = tokensNome(a), y = tokensNome(b);
  if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  if (x.length < 2 || y.length < 2 || x[0] !== y[0]) return false;
  if (x[x.length - 1] === y[y.length - 1]) return true;
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  return curto.every((w) => longo.includes(w));
}
/** Dia (AAAA-MM-DD) da consulta na confirmação: "dd/mm/aaaa"; sem o ano, o primeiro dd/mm a partir do dia em que a mensagem saiu. */
export function diaDaConfirmacao(c: Pick<Confirmacao, 'data' | 'em'>): string | undefined {
  const m = String(c.data ?? '').match(/^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/);
  if (!m) return undefined;
  if (m[3]) return `${m[3]}-${m[2]}-${m[1]}`;
  if (!Date.parse(c.em)) return undefined;
  const base = diaBelem(c.em), ano = Number(base.slice(0, 4)), d = `${ano}-${m[2]}-${m[1]}`;
  return d >= somaDias(base, -2) ? d : `${ano + 1}-${m[2]}-${m[1]}`;
}
export type AchadoPeloNome = { tel: string; paciente: string };
/**
 * O paciente da confirmação na agenda do dia: mesmo dia, mesmo nome, com telefone. Mais de um telefone (homônimos no mesmo dia): fica o
 * do serviço da confirmação; se ainda sobrar mais de um, não arrisca (null).
 */
export function pacienteNaAgenda(nome: string, dia: string, servico: string, itens: Pick<AgendamentoLista, 'dataHora' | 'paciente' | 'procedimentos'>[]): AchadoPeloNome | null {
  const cands = itens.filter((a) => a.dataHora && Date.parse(a.dataHora) && diaBelem(a.dataHora) === dia && mesmoNome(a.paciente?.nome, nome) && chaveTel(a.paciente?.telefone).length >= 10);
  const tels = (l: typeof cands) => [...new Set(l.map((a) => chaveTel(a.paciente?.telefone)))];
  let ts = tels(cands);
  if (ts.length > 1) {
    const r = radicais(servico);
    const doServico = tels(cands.filter((a) => emComum(r, radicais((a.procedimentos ?? []).map((p) => p.nome).join(' '))) > 0));
    if (doServico.length === 1) ts = doServico;
  }
  if (ts.length !== 1) return null;
  return { tel: ts[0], paciente: cands.find((a) => chaveTel(a.paciente?.telefone) === ts[0])?.paciente?.nome ?? nome };
}
const RD_NOME = 'funil:nome:v1:';
const memNome = new Map<string, { em: number; v: AchadoPeloNome | null }>();
async function lerNomes(chaves: string[]): Promise<Map<string, AchadoPeloNome | null>> {
  const out = new Map<string, AchadoPeloNome | null>(), ir: string[] = [];
  for (const k of chaves) { const m = memNome.get(k); if (m && Date.now() - m.em < FRESCO_MS) out.set(k, m.v); else ir.push(k); }
  const brutos = ir.length ? await cacheLerVarios(ir.map((k) => RD_NOME + k)) : [];
  ir.forEach((k, i) => {
    if (brutos[i] == null) return;
    try { const v = JSON.parse(brutos[i]!) as AchadoPeloNome | null; memNome.set(k, { em: Date.now(), v }); out.set(k, v); } catch { /* procura de novo */ }
  });
  return out;
}
type PendenteNome = { chave: string; telLead: string; nome: string; dia: string; servico: string };
let procurandoNomes = false;
/** Procura na agenda os pacientes das confirmações pendentes e já guarda a consulta completa dos telefones achados. Uma por vez. */
function procurarNomesEmSegundoPlano(pend: PendenteNome[], desdeConsulta: string) {
  if (procurandoNomes || !pend.length) return;
  procurandoNomes = true;
  waitUntil((async () => {
    if (!(await travaCurta('funil:clinilink:atualizando', 100_000))) return;
    const t0 = Date.now();
    // a agenda vai por janelas de até 7 dias seguidos (dias soltos viram janelas de 1 dia)
    const janelas: [string, string][] = [];
    for (const d of [...new Set(pend.map((p) => p.dia))].sort()) { const j = janelas[janelas.length - 1]; if (j && d <= somaDias(j[0], 6)) j[1] = d; else janelas.push([d, d]); }
    const unidades = await listClinicas();
    const itens: AgendamentoLista[] = [], lidos = new Set<string>();
    for (const [ini, fim] of janelas) {
      if (Date.now() - t0 > 45_000) break;
      try { for (const u of unidades) itens.push(...(await listAgendamentosPeriodo(u.id, ini, fim))); }
      catch { continue; } // dia que não foi lido inteiro não vira "não achou"
      for (let d = ini; d <= fim; d = somaDias(d, 1)) lidos.add(d);
    }
    const achados = pend.filter((p) => lidos.has(p.dia)).map((p): [string, AchadoPeloNome | null] => [p.chave, ((r) => (r && r.tel !== p.telLead ? r : null))(pacienteNaAgenda(p.nome, p.dia, p.servico, itens))]);
    for (const [k, v] of achados) memNome.set(k, { em: Date.now(), v });
    // achou: guarda 60 dias (o cadastro não muda); não achou: tenta de novo amanhã (o nome pode ter sido corrigido no cadastro)
    await cacheGravarVarios(achados.filter(([, v]) => v).map(([k, v]) => [RD_NOME + k, JSON.stringify(v)]), 60 * 86_400);
    await cacheGravarVarios(achados.filter(([, v]) => !v).map(([k]) => [RD_NOME + k, 'null']), 20 * 3600);
    const tels = [...new Set(achados.map(([, v]) => v?.tel).filter((t): t is string => Boolean(t)))];
    evt('aquisicao', { busca: 'pelo_nome', pendentes: pend.length, lidos: lidos.size, achados: tels.length, ms: Date.now() - t0 });
    if (tels.length) await funilPorTelefonesEmLotes(tels, desdeConsulta, 25_000, (lote, ags) => guardarTels(lote.map(chaveTel), desdeConsulta, ags.map(doFunil)));
  })().catch(() => { /* tenta de novo na próxima montagem */ }).finally(() => { procurandoNomes = false; }));
}
/**
 * Agendamentos achados pelo nome do paciente, já com o telefone da CONVERSA (entram na conta dela como os outros). Só as confirmações
 * sem nenhum agendamento no mesmo dia pelo telefone da conversa; o telefone achado que também é de outra conversa de anúncio fica com
 * ela (não conta duas vezes).
 */
async function agendamentosPeloNome(leads: EventoAq[], porTel: Map<string, AgNorm[]>, desde: string): Promise<AgNorm[]> {
  const hoje = diaBelem(new Date().toISOString());
  const desdeConsulta = ((r) => (desde < r ? desde : r))(somaDias(hoje, -RECUO_DIAS));
  const telsLeads = new Set(leads.map((l) => chaveTel(l.telefone)).filter(Boolean));
  const pend = new Map<string, PendenteNome>();
  for (const l of leads) {
    const k = chaveTel(l.telefone);
    if (k.length < 10) continue;
    const d = l.dados as { confirmacao?: Confirmacao; confirmacoes?: Confirmacao[] };
    for (const c of d.confirmacoes?.length ? d.confirmacoes : d.confirmacao ? [d.confirmacao] : []) {
      if (!c.paciente || tokensNome(c.paciente).length < 2) continue;
      const dia = diaDaConfirmacao(c);
      if (!dia || dia < desdeConsulta || dia > somaDias(hoje, 120) || agendamentoDaConfirmacao(c, porTel.get(k) ?? [])) continue;
      const chave = `${k}|${tokensNome(c.paciente).join(' ')}|${dia}`;
      pend.set(chave, { chave, telLead: k, nome: c.paciente, dia, servico: c.servico });
    }
  }
  if (!pend.size) return [];
  const achados = await lerNomes([...pend.keys()]);
  procurarNomesEmSegundoPlano([...pend.values()].filter((p) => !achados.has(p.chave)), desdeConsulta);
  const alvos = [...pend.values()].flatMap((p) => { const v = achados.get(p.chave); return v && !telsLeads.has(v.tel) ? [{ p, v }] : []; });
  if (!alvos.length) return [];
  const guard = await lerTels([...new Set(alvos.map((a) => a.v.tel))]);
  const out: AgNorm[] = [], vistos = new Set<string>(), atualizar = new Set<string>();
  for (const { p, v } of alvos) {
    const g = memTel.get(v.tel) ?? guard.get(v.tel);
    if (!g || g.desde > desde) { atualizar.add(v.tel); continue; }
    if (Date.now() - g.em >= FRESCO_MS) atualizar.add(v.tel);
    for (const a of g.ags) {
      if (a.criadoEm && diaBelem(a.criadoEm) < desde) continue;
      // só os agendamentos DESTE paciente (o telefone pode ser da família); guardado sem o nome: só o do dia da confirmação
      if (a.paciente ? !mesmoNome(a.paciente, v.paciente) : diaBelem(a.quando) !== p.dia) continue;
      const id = a.id ?? `${a.telefone}|${a.quando}|${a.servico}`;
      if (vistos.has(id)) continue;
      vistos.add(id);
      out.push({ ...a, telefone: p.telLead, telCadastro: v.tel });
    }
  }
  if (atualizar.size && Date.now() - rotaFunilFalhouEm >= 10 * 60_000) atualizarTelsEmSegundoPlano([...atualizar], desdeConsulta);
  return out;
}

/** Tempos da última montagem (cabeçalho Server-Timing do geral.json). */
export const temposFunil: Record<string, number> = {};
const montando = new Map<string, Promise<FunilGeral>>();
const guardados = new Map<string, { em: number; dados: FunilGeral }>();
/**
 * A tela atualiza sozinha a cada 30 s. Com dado de até 25 s responde na hora; com dado mais velho (até 15 min) também responde na
 * hora e recalcula em segundo plano (a próxima atualização já vem nova). Só a primeira consulta do período espera o cálculo.
 */
export async function montarFunilGeral(desde: string, ate: string): Promise<FunilGeral> {
  const chave = `${desde}|${ate}`;
  if (cache && cache.chave === chave) guardados.set(chave, { em: cache.em, dados: cache.dados });
  if (!cache) guardados.clear(); // importação nova zera o cache
  const g = guardados.get(chave);
  const calcular = () => {
    let p = montando.get(chave);
    if (!p) { p = calcularFunilGeral(desde, ate).finally(() => montando.delete(chave)); montando.set(chave, p); }
    return p;
  };
  if (g && Date.now() - g.em < 25_000) return g.dados;
  if (g && Date.now() - g.em < 15 * 60_000) { waitUntil(calcular().catch(() => { /* fica o anterior */ })); return g.dados; }
  try { return await calcular(); }
  catch (e) {
    // banco lento: entrega o último cálculo do período (com aviso) em vez de erro; sem nenhum, a tela mostra o que já tinha
    if (!g) throw e;
    const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit' }).format(new Date(g.em));
    return { ...g.dados, avisoAtualizacao: `Não consegui atualizar agora (${(e as Error).message}). Mostrando os números das ${hora}.` };
  }
}

async function calcularFunilGeral(desde: string, ate: string): Promise<FunilGeral> {
  const chave = `${desde}|${ate}`;
  const t0 = Date.now();
  const noPer = (iso?: string | null) => Boolean(iso) && diaBelem(iso!) >= desde && diaBelem(iso!) <= ate;
  const fim = new Date(Date.parse(`${ate}T00:00:00-03:00`) + 86_400_000).toISOString();
  // paginação por tempo (sem offset, que refazia a varredura a cada página) e prazo de 20 s sem repetir por tempo esgotado
  // (repetir somava outra consulta igual no banco já lento: caso real 09/12/2026)
  const leads = (await sbLerEmOrdem<EventoAq>(T_EVENTOS, { filtro: { campanha: `like.${PREFIXO}*`, etapa: 'eq.lead' }, desde: `${somaDias(desde, -JANELA_ANTES)}T00:00:00-03:00`, ate: fim, ritmo: { esperaMs: 20_000, tentativas: 1 } })).filter((l) => l.t < fim);
  temposFunil.leads = Date.now() - t0;
  const primeiroDia = leads.length ? diaBelem(leads.map((l) => l.t).sort()[0]) : desde;
  // Conversas da Amanda (só para o motivo de quem não agendou): o que esta instância já tem do BI, sem ler o banco. Antes o funil
  // esperava o BI carregar o período inteiro (30 dias = 30 dias de eventos) e travou o banco (caso real 09/12/2026); sem a conversa,
  // o motivo sai da última mensagem guardada no próprio lead.
  const convs = new Map<string, ConvBI>(conversasJaCarregadas(Date.parse(`${desde}T00:00:00-03:00`)).map((c) => [c.id, c]));
  const { ags, fonte, aviso } = await agendamentosDoClinilink([...new Set([...leads].sort((x, y) => y.t.localeCompare(x.t)).map((l) => l.telefone!).filter(Boolean))], primeiroDia, ate) /* mais recentes primeiro: se o prazo acabar, quem fica sem confirmação é lead antigo */.finally(() => { temposFunil.clinilink = Date.now() - t0; });
  const porTel = new Map<string, AgNorm[]>();
  for (const a of ags) porTel.set(a.telefone, [...(porTel.get(a.telefone) ?? []), a]);
  // confirmação sem agendamento pelo telefone da conversa: o paciente pelo nome na agenda do dia (caso Jackson, 15/12/2026)
  for (const a of await agendamentosPeloNome(leads, porTel, primeiroDia).catch(() => [] as AgNorm[])) porTel.set(a.telefone, [...(porTel.get(a.telefone) ?? []), a]);
  temposFunil.peloNome = Date.now() - t0;
  type DadosLead = { titulo?: string; origem?: string; etiqueta?: string; confirmacao?: Confirmacao; confirmacoes?: Confirmacao[]; ultima?: Ultima };
  const confsDe = (d: DadosLead) => (d.confirmacoes?.length ? d.confirmacoes : d.confirmacao ? [d.confirmacao] : []);
  // o mesmo telefone em mais de uma conversa de anúncio: cada agendamento do Clinilink fica com UMA conversa (repartirAgendamentos)
  const conversasDoTel = new Map<string, EventoAq[]>();
  for (const l of leads) { const k = chaveTel(l.telefone); if (k) conversasDoTel.set(k, [...(conversasDoTel.get(k) ?? []), l]); }
  const agsDaConversa = new Map<EventoAq, AgNorm[]>();
  for (const [k, ls] of conversasDoTel) {
    const partes = repartirAgendamentos(ls.map((l) => { const d = l.dados as DadosLead; return { t: l.t, titulo: d.titulo ?? '', confs: confsDe(d) }; }), porTel.get(k) ?? []);
    ls.forEach((l, i) => agsDaConversa.set(l, partes[i]));
  }

  const todos: LeadGeral[] = leads.map((l) => {
    const d = l.dados as DadosLead;
    const confs = confsDe(d);
    // agendamentos da pessoa marcados para o dia do contato ou depois (com outra conversa do mesmo telefone, só os que ficaram com esta)
    const meus = [...(agsDaConversa.get(l) ?? [])].sort((a, b) => a.quando.localeCompare(b.quando));
    const validos = meus.filter((a) => a.status !== 'cancelado');
    const valido = validos[0];
    const pagos = meus.filter((a) => a.temOsPaga);
    const atendido = meus.find((a) => a.status === 'atendido');
    // data do agendamento: a confirmação enviada; sem ela, a criação no Clinilink; sem nenhuma das duas, o dia do contato (aproximado)
    const agendadoEm = d.confirmacao?.em ?? valido?.criadoEm ?? (valido ? l.t : undefined);
    const agendou = Boolean(d.confirmacao || valido);
    const pagoEm = pagos.map((a) => a.pagoEm).filter(Boolean).sort()[0] ?? undefined;
    const lead: LeadGeral = {
      quando: l.t, contato: l.contato, telefone: mascarar(chaveTel(l.telefone)), origem: d.origem ?? null, titulo: d.titulo ?? '(sem título)', anuncio: l.campanha.slice(PREFIXO.length), etiqueta: d.etiqueta ?? null, atendimento: l.atendimento,
      agendou, agendadoEm, agendadoEmAprox: Boolean(agendou && !d.confirmacao && !valido?.criadoEm), confirmacao: d.confirmacao,
      agendamento: valido ? { data: valido.quando, servico: valido.servico, profissional: valido.profissional, especialidade: valido.especialidade, unidade: valido.unidade, status: valido.status, valor: valido.valor } : undefined,
      confirmacoes: confs,
      // os agendamentos que entram na conta e não aparecem nas confirmações (pedido do usuário 02/12: o cartão dizia 5 e a lista mostrava 4;
      // era o retorno da paciente, marcado pela equipe depois da consulta). Sem confirmação, o 1º já é o `agendamento` da linha.
      // (cada confirmação casa com um agendamento do mesmo dia: a mesma coleta não aparece duas vezes, caso Rozilda 07/12/2026)
      outrosAgendamentos: agendou ? ((casados: Set<AgNorm>) => validos.filter((a, i) => (confs.length ? !casados.has(a) : i > 0)))(casarConfirmacoes(confs, validos))
        .map((a) => ({ data: a.quando, servico: a.servico, profissional: a.profissional, status: a.status, valor: a.valor, retorno: /retorno/i.test(a.servico) })) : undefined,
      // nº de agendamentos: as confirmações (uma por paciente); sem confirmação, os agendamentos do Clinilink desta conversa
      agendamentos: agendou ? Math.max(confs.length, validos.length, 1) : 0,
      // valor: soma das confirmações que têm valor; sem isso, a soma dos agendamentos do Clinilink desta conversa
      valorAgendado: agendou ? (confs.some((c) => c.valor) ? confs.reduce((s2, c) => s2 + (c.valor ?? 0), 0) : validos.reduce((s2, a) => s2 + a.valor, 0) || d.confirmacao?.valor || 0) : 0,
      pagou: pagos.length > 0, pagoEm, quitadoNaoConfirmado: !pagos.length && meus.some((a) => a.quitadoSemConfirmacao) ? true : undefined, atendido: Boolean(atendido), atendidoEm: atendido?.quando, valorPago: pagos.reduce((s, a) => s + a.pago, 0), operadora: pagos[0]?.operadora ?? null,
      faltas: ((f) => (f.length ? f : undefined))(meus.filter((a) => a.status === 'faltou').map((a) => ({ id: a.id, data: a.quando, servico: a.servico, valor: a.valor }))),
      telCadastro: ((t) => (t ? mascarar(t) : undefined))(meus.find((a) => a.telCadastro)?.telCadastro),
      motivo: agendou ? undefined : motivoNaoAgendou(l.atendimento ? convs.get(l.atendimento) : undefined, d.ultima),
      ultima: d.ultima,
      noPeriodo: { mensagem: noPer(l.t), agendou: agendou && noPer(agendadoEm), naoAgendou: noPer(l.t) && !agendou, pagou: noPer(pagoEm), atendido: noPer(atendido?.quando) },
    };
    return lead;
  });
  // só quem entra em alguma métrica do período
  const lista = todos.filter((l) => Object.values(l.noPeriodo).some(Boolean)).sort((a, b) => b.quando.localeCompare(a.quando));

  const mapa = new Map<string, LinhaAnuncio>();
  for (const l of lista) {
    const k = l.titulo;
    const v = mapa.get(k) ?? { titulo: k, anuncio: l.anuncio, etiqueta: l.etiqueta, origens: {}, pessoas: 0, agendaram: 0, naoAgendaram: 0, pagaram: 0, atendidos: 0, receita: 0, projecao: 0, agendamentos: 0, conversao: null };
    const p = l.noPeriodo;
    if (p.mensagem) { v.pessoas++; if (l.origem) v.origens[l.origem] = (v.origens[l.origem] ?? 0) + 1; }
    if (p.agendou) { v.agendaram++; v.agendamentos += l.agendamentos; v.projecao += l.valorAgendado; }
    if (p.naoAgendou) v.naoAgendaram++;
    if (p.pagou) { v.pagaram++; v.receita += l.valorPago; }
    if (p.atendido) v.atendidos++;
    if (!v.etiqueta && l.etiqueta) v.etiqueta = l.etiqueta;
    mapa.set(k, v);
  }
  const anuncios = [...mapa.values()].map((v) => ({ ...v, conversao: v.pessoas ? (v.agendaram / v.pessoas) * 100 : null })).sort((a, b) => b.pessoas - a.pessoas || b.agendaram - a.agendaram);
  const soma = (f: (a: LinhaAnuncio) => number) => anuncios.reduce((s, a) => s + f(a), 0);
  const dados: FunilGeral = {
    desde, ate, geradoEm: new Date().toISOString(), fonteClinilink: fonte, avisoClinilink: aviso,
    total: { pessoas: soma((a) => a.pessoas), agendaram: soma((a) => a.agendaram), naoAgendaram: soma((a) => a.naoAgendaram), pagaram: soma((a) => a.pagaram), atendidos: soma((a) => a.atendidos), receita: soma((a) => a.receita), projecao: soma((a) => a.projecao), agendamentos: soma((a) => a.agendamentos) },
    anuncios, leads: lista,
  };
  cache = { chave, em: Date.now(), dados };
  guardados.set(chave, { em: cache.em, dados });
  temposFunil.total = Date.now() - t0;
  return dados;
}
