/**
 * Google Ads API (REST), só LEITURA: dados da conta e gasto por campanha, para o conector da Gestão de Tráfego.
 * Guia: developers.google.com/google-ads/api (versão v26, de 14/10/2026, lida em 09/12/2026). O Google lança versões novas a cada
 * poucos meses e desliga as antigas cerca de um ano depois: quando esta sair do ar, troque com GOOGLE_ADS_API_VERSION.
 * Autorização: OAuth 2.0 (refresh token de um usuário que acessa a conta) + token de desenvolvedor aprovado no Centro de API.
 * Nada aqui cria, muda ou pausa anúncio.
 */
const env = (k: string) => (process.env[k] ?? '').trim();
const so10 = (k: string) => env(k).replace(/[^0-9]/g, '');
export const versaoGoogle = () => env('GOOGLE_ADS_API_VERSION') || 'v26';

export const VARIAVEIS_GOOGLE: { nome: string; oque: string; opcional?: boolean; ok: () => boolean }[] = [
  { nome: 'GOOGLE_ADS_DEVELOPER_TOKEN', oque: 'Token de desenvolvedor (conta de administrador > Ferramentas > Centro de API), com acesso básico aprovado', ok: () => Boolean(env('GOOGLE_ADS_DEVELOPER_TOKEN')) },
  { nome: 'GOOGLE_ADS_CLIENT_ID', oque: 'ID do cliente OAuth (Google Cloud > APIs e serviços > Credenciais)', ok: () => Boolean(env('GOOGLE_ADS_CLIENT_ID')) },
  { nome: 'GOOGLE_ADS_CLIENT_SECRET', oque: 'Chave secreta desse cliente OAuth', ok: () => Boolean(env('GOOGLE_ADS_CLIENT_SECRET')) },
  { nome: 'GOOGLE_ADS_REFRESH_TOKEN', oque: 'Refresh token de um usuário com acesso à conta (escopo https://www.googleapis.com/auth/adwords)', ok: () => Boolean(env('GOOGLE_ADS_REFRESH_TOKEN')) },
  { nome: 'GOOGLE_ADS_CUSTOMER_ID', oque: 'Número da conta de anúncios, 10 dígitos (os traços são ignorados)', ok: () => so10('GOOGLE_ADS_CUSTOMER_ID').length === 10 },
  { nome: 'GOOGLE_ADS_LOGIN_CUSTOMER_ID', oque: 'Número da conta de administrador (MCC), só se o acesso à conta for por ela', opcional: true, ok: () => so10('GOOGLE_ADS_LOGIN_CUSTOMER_ID').length === 10 },
];
/** Conectado = todas as variáveis obrigatórias preenchidas (não testa a rede). */
export const googleLe = () => VARIAVEIS_GOOGLE.every((v) => v.opcional || v.ok());

export class GoogleError extends Error { constructor(msg: string, public codigo = 0) { super(msg); } }

// ------------------------------------------------------------------------------------------------ login (OAuth)

let acesso: { token: string; ate: number } | null = null;
async function tokenDeAcesso(): Promise<string> {
  if (acesso && Date.now() < acesso.ate) return acesso.token;
  let r: Response;
  try {
    r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env('GOOGLE_ADS_CLIENT_ID'), client_secret: env('GOOGLE_ADS_CLIENT_SECRET'), refresh_token: env('GOOGLE_ADS_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
    });
  } catch { throw new GoogleError('O Google não respondeu a tempo (login).'); }
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) {
    if (j.error === 'invalid_grant') throw new GoogleError('O refresh token do Google venceu ou foi revogado. Gere outro e atualize GOOGLE_ADS_REFRESH_TOKEN.', r.status);
    if (j.error === 'invalid_client' || j.error === 'unauthorized_client') throw new GoogleError('GOOGLE_ADS_CLIENT_ID ou GOOGLE_ADS_CLIENT_SECRET não conferem com o refresh token.', r.status);
    throw new GoogleError(`O Google recusou o login: ${j.error_description ?? j.error ?? `erro ${r.status}`}`.slice(0, 300), r.status);
  }
  acesso = { token: j.access_token, ate: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 120) * 1000 };
  return acesso.token;
}

// ------------------------------------------------------------------------------------------------ consultas (GAQL)

type ErroGoogle = { code?: number; message?: string; status?: string; details?: { errors?: { errorCode?: Record<string, string>; message?: string }[] }[] };
function mensagem(status: number, e: ErroGoogle | undefined): string {
  const det = e?.details?.flatMap((d) => d.errors ?? []) ?? [];
  const codigos = det.flatMap((x) => Object.values(x.errorCode ?? {}));
  const tem = (c: string) => codigos.includes(c);
  if (tem('DEVELOPER_TOKEN_NOT_APPROVED') || tem('DEVELOPER_TOKEN_PROHIBITED')) return 'O token de desenvolvedor ainda é de teste e só abre contas de teste. Peça o acesso básico no Centro de API da conta de administrador.';
  if (tem('USER_PERMISSION_DENIED')) return 'O usuário do refresh token não tem acesso a essa conta. Se o acesso for por uma conta de administrador, preencha GOOGLE_ADS_LOGIN_CUSTOMER_ID.';
  if (tem('CUSTOMER_NOT_ENABLED')) return 'A conta de anúncios do Google está desativada ou cancelada.';
  if (tem('NOT_ADS_USER')) return 'Esse login do Google não tem acesso ao Google Ads.';
  if (tem('INVALID_CUSTOMER_ID')) return 'GOOGLE_ADS_CUSTOMER_ID não é uma conta válida.';
  if (status === 404 || e?.status === 'UNIMPLEMENTED') return `A versão ${versaoGoogle()} da API do Google Ads não está disponível. Defina GOOGLE_ADS_API_VERSION com a versão atual (ex.: v26).`;
  const texto = det[0]?.message ?? e?.message ?? `erro ${status}`;
  return `O Google Ads recusou: ${texto}`.slice(0, 400);
}

type Linha = Record<string, Record<string, unknown> | undefined>;
async function buscar(query: string, maxPaginas = 10): Promise<Linha[]> {
  if (!googleLe()) throw new GoogleError('O Google Ads não está conectado.');
  const token = await tokenDeAcesso();
  const url = `https://googleads.googleapis.com/${versaoGoogle()}/customers/${so10('GOOGLE_ADS_CUSTOMER_ID')}/googleAds:search`;
  const cab: Record<string, string> = { Authorization: `Bearer ${token}`, 'developer-token': env('GOOGLE_ADS_DEVELOPER_TOKEN'), 'content-type': 'application/json' };
  const login = so10('GOOGLE_ADS_LOGIN_CUSTOMER_ID');
  if (login.length === 10) cab['login-customer-id'] = login;
  const out: Linha[] = [];
  let pagina: string | undefined;
  for (let i = 0; i < maxPaginas; i++) {
    let r: Response;
    try { r = await fetch(url, { method: 'POST', headers: cab, signal: AbortSignal.timeout(25_000), body: JSON.stringify(pagina ? { query, pageToken: pagina } : { query }) }); }
    catch { throw new GoogleError('O Google Ads não respondeu a tempo.'); }
    const j = (await r.json().catch(() => ({}))) as { results?: Linha[]; nextPageToken?: string; error?: ErroGoogle };
    if (!r.ok || j.error) throw new GoogleError(mensagem(r.status, j.error), r.status);
    out.push(...(j.results ?? []));
    pagina = j.nextPageToken;
    if (!pagina) break;
  }
  return out;
}

const DIA = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export async function contaGoogle() {
  const [l] = await buscar('SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status FROM customer LIMIT 1', 1);
  const c = (l?.customer ?? {}) as { id?: string; descriptiveName?: string; currencyCode?: string; timeZone?: string; status?: string };
  return { id: String(c.id ?? ''), nome: c.descriptiveName ?? '(sem nome)', moeda: c.currencyCode ?? '', fuso: c.timeZone ?? '', ativa: c.status === 'ENABLED', situacao: c.status ?? '' };
}

export type GastoGoogle = { campanhaId: string; nome: string; gasto: number; impressoes: number; cliques: number; conversoes: number };

/** Gasto por campanha no período (dias inclusive, fuso da conta). Só campanhas que gastaram. */
export async function gastosGoogle(desde: string, ate: string): Promise<GastoGoogle[]> {
  if (!DIA.test(desde) || !DIA.test(ate)) throw new GoogleError('Período inválido.');
  const linhas = await buscar(`SELECT campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${desde}' AND '${ate}' AND metrics.cost_micros > 0`);
  return linhas.map((l) => {
    const c = (l.campaign ?? {}) as { id?: string; name?: string };
    const m = (l.metrics ?? {}) as { costMicros?: string; impressions?: string; clicks?: string; conversions?: number };
    return { campanhaId: String(c.id ?? ''), nome: c.name ?? '(sem nome)', gasto: Math.round(Number(m.costMicros ?? 0) / 10_000) / 100, impressoes: Number(m.impressions ?? 0), cliques: Number(m.clicks ?? 0), conversoes: Number(m.conversions ?? 0) };
  });
}
