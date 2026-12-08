import { createHmac } from 'node:crypto';
import type { Plano } from './tipos.js';

/**
 * Meta Marketing API (Facebook/Instagram): leitura de gasto e criação de campanhas de clique para o WhatsApp.
 * Guia: developers.facebook.com > Marketing API > Click to WhatsApp (lido em 08/12/2026).
 * Tudo nasce PAUSADO: ativar é uma segunda ação, de um administrador.
 */
const token = () => process.env.META_ADS_TOKEN ?? '';
const conta = () => (process.env.META_AD_ACCOUNT_ID ?? '').replace(/^act_/, '');
const pagina = () => process.env.META_PAGE_ID ?? '';
const versao = () => process.env.META_GRAPH_VERSION ?? 'v26.0';

export const VARIAVEIS_META: { nome: string; oque: string; ok: () => boolean }[] = [
  { nome: 'META_ADS_TOKEN', oque: 'Token do usuário do sistema, com ads_management, pages_manage_ads, pages_read_engagement e pages_show_list', ok: () => Boolean(token()) },
  { nome: 'META_AD_ACCOUNT_ID', oque: 'Número da conta de anúncios', ok: () => Boolean(conta()) },
  { nome: 'META_PAGE_ID', oque: 'Número da página do Facebook ligada ao WhatsApp da clínica', ok: () => Boolean(pagina()) },
];
/** Ler gasto só precisa do token e da conta; publicar precisa também da página. */
export const metaLe = () => Boolean(token() && conta());
export const metaPublica = () => metaLe() && Boolean(pagina());

export class MetaError extends Error { constructor(msg: string, public codigo = 0) { super(msg); } }

async function chamar<T>(metodo: 'GET' | 'POST', caminho: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!token()) throw new MetaError('A Meta não está conectada.');
  const u = new URL(`https://graph.facebook.com/${versao()}/${caminho}`);
  const campos: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (v !== undefined) campos[k] = typeof v === 'string' ? v : JSON.stringify(v);
  // prova de que a chamada saiu do servidor (opcional, quando o app exige appsecret_proof)
  if (process.env.META_APP_SECRET) campos.appsecret_proof = createHmac('sha256', process.env.META_APP_SECRET).update(token()).digest('hex');
  if (metodo === 'GET') for (const [k, v] of Object.entries(campos)) u.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(u, { method: metodo, signal: AbortSignal.timeout(25_000), headers: { Authorization: `Bearer ${token()}` }, ...(metodo === 'POST' ? { body: new URLSearchParams(campos) } : {}) });
  } catch { throw new MetaError('A Meta não respondeu a tempo.'); }
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_title?: string; error_user_msg?: string; code?: number } };
  if (!res.ok || j.error) {
    const e = j.error ?? {};
    const texto = e.error_user_msg ? `${e.error_user_title ? `${e.error_user_title}: ` : ''}${e.error_user_msg}` : e.message ?? `erro ${res.status}`;
    throw new MetaError(e.code === 190 ? 'O token da Meta venceu ou foi revogado. Gere outro e atualize META_ADS_TOKEN.' : `A Meta recusou: ${texto}`.slice(0, 400), e.code ?? res.status);
  }
  return j;
}

// ------------------------------------------------------------------------------------------------ leitura

export const contaDeAnuncios = () => chamar<{ name: string; account_status: number; currency: string }>('GET', `act_${conta()}`, { fields: 'name,account_status,currency' });

export type Gasto = { anuncioId: string; campanhaId: string; nome: string; gasto: number; impressoes: number; cliques: number; frequencia: number };
type Bruto = { ad_id: string; ad_name: string; campaign_id: string; spend?: string; impressions?: string; clicks?: string; frequency?: string };

/** Gasto por anúncio no período (dias inclusive, fuso da conta). */
export async function gastos(desde: string, ate: string): Promise<Gasto[]> {
  const out: Gasto[] = [];
  let depois: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await chamar<{ data: Bruto[]; paging?: { cursors?: { after?: string }; next?: string } }>('GET', `act_${conta()}/insights`, { level: 'ad', fields: 'ad_id,ad_name,campaign_id,spend,impressions,clicks,frequency', time_range: { since: desde, until: ate }, limit: '200', after: depois });
    for (const b of r.data ?? []) out.push({ anuncioId: b.ad_id, campanhaId: b.campaign_id, nome: b.ad_name, gasto: Number(b.spend) || 0, impressoes: Number(b.impressions) || 0, cliques: Number(b.clicks) || 0, frequencia: Number(b.frequency) || 0 });
    depois = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!depois) break;
  }
  return out;
}

/** Ids dos anúncios no ar agora (um anúncio já pausado não vira sugestão de pausar). */
export async function anunciosNoAr(): Promise<Set<string>> {
  const out = new Set<string>();
  let depois: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await chamar<{ data: { id: string }[]; paging?: { cursors?: { after?: string }; next?: string } }>('GET', `act_${conta()}/ads`, { fields: 'id', effective_status: ['ACTIVE'], limit: '200', after: depois });
    for (const a of r.data ?? []) out.add(a.id);
    depois = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!depois) break;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ criação (sempre pausada)

export async function enviarImagem(base64: string): Promise<string> {
  const r = await chamar<{ images: Record<string, { hash: string }> }>('POST', `act_${conta()}/adimages`, { bytes: base64 });
  const hash = Object.values(r.images ?? {})[0]?.hash;
  if (!hash) throw new MetaError('A Meta não devolveu o código da imagem.');
  return hash;
}

const centavos = (reais: number) => String(Math.round(reais * 100));
const CENTRO = { latitude: Number(process.env.META_CENTRO_LAT ?? -1.4558), longitude: Number(process.env.META_CENTRO_LNG ?? -48.4902) }; // Belém

export const campanhaMeta = (p: Plano) => ({ name: `Clinex IA · ${p.nome} · ${p.codigo}`, objective: 'OUTCOME_ENGAGEMENT', buying_type: 'AUCTION', special_ad_categories: [], is_adset_budget_sharing_enabled: false, status: 'PAUSED' });

/** Público só por lugar, idade e gênero: nada de interesse ou condição de saúde. */
export function conjuntoMeta(p: Plano, campanhaId: string, agora: Date) {
  const b = p.briefing;
  return {
    name: p.nome, campaign_id: campanhaId, status: 'PAUSED', destination_type: 'WHATSAPP', optimization_goal: 'CONVERSATIONS', billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    daily_budget: centavos(b.orcamentoDia), end_time: new Date(agora.getTime() + b.dias * 86_400_000).toISOString(),
    promoted_object: { page_id: pagina(), ...(process.env.META_WHATSAPP_NUMERO ? { whatsapp_phone_number: process.env.META_WHATSAPP_NUMERO } : {}) },
    targeting: {
      geo_locations: { custom_locations: [{ ...CENTRO, radius: b.raioKm, distance_unit: 'kilometer' }] }, age_min: b.idadeMin, age_max: b.idadeMax,
      ...(b.genero === 'todos' ? {} : { genders: [b.genero === 'masculino' ? 1 : 2] }), targeting_automation: { advantage_audience: 0 },
    },
  };
}

export function criativoMeta(p: Plano, i: number, rodape: string, textoInicial: string) {
  const v = p.variacoes[i];
  return {
    name: `${p.nome} · ${v.angulo}`.slice(0, 100),
    object_story_spec: {
      page_id: pagina(),
      link_data: {
        name: v.titulo, message: `${v.texto}\n\n${rodape}`, description: v.descricao, image_hash: v.imagemHash, link: 'https://api.whatsapp.com/send',
        // o código "(ref: XXX)" vai na mensagem pronta: é o que liga a conversa à campanha no funil
        page_welcome_message: JSON.stringify({ type: 'VISUAL_EDITOR', version: 2, landing_screen_type: 'welcome_message', media_type: 'text', text_format: { customer_action_type: 'autofill_message', message: { autofill_message: { content: textoInicial }, text: p.saudacao } } }),
        call_to_action: { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } },
      },
    },
  };
}

/**
 * Cria campanha, conjunto e anúncios, tudo pausado. Guarda cada id no plano logo que a Meta devolve (`guardar`): se cair no meio,
 * tentar de novo continua de onde parou, sem duplicar.
 */
export async function publicar(p: Plano, rodape: string, textoInicial: string, guardar: () => Promise<void>, agora = new Date()): Promise<void> {
  p.meta ??= {};
  if (!p.meta.campanhaId) { p.meta.campanhaId = (await chamar<{ id: string }>('POST', `act_${conta()}/campaigns`, campanhaMeta(p))).id; await guardar(); }
  if (!p.meta.conjuntoId) { p.meta.conjuntoId = (await chamar<{ id: string }>('POST', `act_${conta()}/adsets`, conjuntoMeta(p, p.meta.campanhaId, agora))).id; await guardar(); }
  for (const [i, v] of p.variacoes.entries()) {
    if (!v.metaCriativoId) { v.metaCriativoId = (await chamar<{ id: string }>('POST', `act_${conta()}/adcreatives`, criativoMeta(p, i, rodape, textoInicial))).id; await guardar(); }
    if (!v.metaAnuncioId) { v.metaAnuncioId = (await chamar<{ id: string }>('POST', `act_${conta()}/ads`, { name: `${p.codigo} · ${v.angulo}`.slice(0, 100), adset_id: p.meta.conjuntoId, creative: { creative_id: v.metaCriativoId }, status: 'PAUSED' })).id; await guardar(); }
  }
}

/** Liga: anúncios e conjunto primeiro, a campanha por último (se algo falhar antes, nada gasta). */
export async function ligar(p: Plano, agora = new Date()) {
  if (!p.meta?.campanhaId || !p.meta.conjuntoId) throw new MetaError('Esta campanha ainda não foi publicada na Meta.');
  for (const v of p.variacoes) if (v.metaAnuncioId) await chamar('POST', v.metaAnuncioId, { status: 'ACTIVE' });
  await chamar('POST', p.meta.conjuntoId, { status: 'ACTIVE', ...(p.ativadoEm ? {} : { end_time: new Date(agora.getTime() + p.briefing.dias * 86_400_000).toISOString() }) });
  await chamar('POST', p.meta.campanhaId, { status: 'ACTIVE' });
}
/** Pausar a campanha basta: para o gasto de tudo que está dentro. */
export async function pausar(p: Plano) {
  if (!p.meta?.campanhaId) throw new MetaError('Esta campanha ainda não foi publicada na Meta.');
  await chamar('POST', p.meta.campanhaId, { status: 'PAUSED' });
}
export async function mudarVerba(p: Plano, reais: number) {
  if (!p.meta?.conjuntoId) throw new MetaError('Esta campanha ainda não foi publicada na Meta.');
  await chamar('POST', p.meta.conjuntoId, { daily_budget: centavos(reais) });
}
