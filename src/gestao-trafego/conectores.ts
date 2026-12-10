import { montarFunilGeral } from '../aquisicao/geral.js';
import { salvarInvestimentos } from '../aquisicao/investimentos.js';
import { supabaseConfigurado } from '../lib/supabase.js';
import * as meta from '../trafego/meta.js';
import * as google from './google.js';

/**
 * Conectores da Gestão de Tráfego: Meta Ads e Google Ads.
 *   estado()            o que está configurado no servidor (só nomes das variáveis, nunca os valores); não chama a rede
 *   testar(qual)        lê a conta de anúncios (só leitura)
 *   importar(qual, ...) traz o gasto do período para o investimento do Funil de aquisição (tabela Performance dos anúncios),
 *                       com fonte "meta"/"google". Lançar de novo o mesmo período substitui o valor daquele anúncio.
 * Testar e importar são só de administrador (router.ts).
 */
export class ConectorError extends Error { constructor(msg: string, public status = 400) { super(msg); } }
export type Qual = 'meta' | 'google';

const hojeBelem = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
const DIA = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const MAX_DIAS = 31; // o import monta o funil do período (leitura pesada): um mês por vez
const SITUACAO_META: Record<number, string> = { 1: 'ativa', 2: 'desativada', 3: 'com pagamento pendente', 7: 'em análise de risco', 8: 'aguardando acerto', 9: 'em período de carência', 100: 'em encerramento', 101: 'encerrada' };

export function estado() {
  return {
    meta: { conectado: meta.metaLe(), variaveis: meta.VARIAVEIS_META.map((v) => ({ nome: v.nome, oque: v.oque, opcional: v.nome === 'META_PAGE_ID', ok: v.ok() })) },
    google: { conectado: google.googleLe(), versao: google.versaoGoogle(), variaveis: google.VARIAVEIS_GOOGLE.map((v) => ({ nome: v.nome, oque: v.oque, opcional: Boolean(v.opcional), ok: v.ok() })) },
    banco: supabaseConfigurado(),
  };
}

export async function testar(qual: Qual) {
  if (qual === 'meta') {
    if (!meta.metaLe()) throw new ConectorError('Faltam META_ADS_TOKEN e META_AD_ACCOUNT_ID no servidor.', 409);
    const c = await meta.contaDeAnuncios();
    return { ok: true, conta: c.name, moeda: c.currency, ativa: c.account_status === 1, situacao: SITUACAO_META[c.account_status] ?? `código ${c.account_status}` };
  }
  if (!google.googleLe()) throw new ConectorError('Faltam variáveis do Google Ads no servidor.', 409);
  const c = await google.contaGoogle();
  return { ok: true, conta: c.nome, moeda: c.moeda, ativa: c.ativa, situacao: c.ativa ? 'ativa' : c.situacao.toLowerCase() || 'desconhecida', fuso: c.fuso };
}

function periodo(b: Record<string, unknown>): { de: string; ate: string } {
  const de = String(b.de ?? ''), ate = String(b.ate ?? ''), hoje = hojeBelem();
  if (!DIA.test(de) || !DIA.test(ate) || de > ate) throw new ConectorError('Período inválido.');
  if (ate > hoje) throw new ConectorError('O período não pode passar de hoje.');
  const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5) + 1;
  if (dias > MAX_DIAS) throw new ConectorError(`Traga no máximo ${MAX_DIAS} dias por vez.`);
  return { de, ate };
}

export async function importar(qual: Qual, corpo: Record<string, unknown>, por: string) {
  if (!supabaseConfigurado()) throw new ConectorError('O painel está sem o banco configurado.', 503);
  const { de, ate } = periodo(corpo);
  const soma = new Map<string, number>();
  if (qual === 'meta') {
    if (!meta.metaLe()) throw new ConectorError('Faltam META_ADS_TOKEN e META_AD_ACCOUNT_ID no servidor.', 409);
    const gastos = await meta.gastos(de, ate);
    // o Funil mostra o anúncio pelo título da conversa (headline do Click-to-WhatsApp); casa pelo id do anúncio.
    // Anúncio que gastou e não trouxe conversa no período entra com o nome que tem no Gerenciador da Meta.
    const titulo = new Map<string, string>();
    if (gastos.length) {
      const f = await montarFunilGeral(de, ate);
      for (const l of f.leads) if (l.anuncio && !titulo.has(l.anuncio)) titulo.set(l.anuncio, l.titulo);
      for (const a of f.anuncios) if (a.anuncio && !titulo.has(a.anuncio)) titulo.set(a.anuncio, a.titulo);
    }
    for (const g of gastos) { const t = titulo.get(g.anuncioId) ?? g.nome; soma.set(t, (soma.get(t) ?? 0) + g.gasto); }
  } else {
    if (!google.googleLe()) throw new ConectorError('Faltam variáveis do Google Ads no servidor.', 409);
    for (const g of await google.gastosGoogle(de, ate)) { const t = `Google Ads · ${g.nome}`; soma.set(t, (soma.get(t) ?? 0) + g.gasto); }
  }
  const valores = [...soma].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 300).map(([titulo, v]) => ({ titulo: titulo.slice(0, 200), valor: Math.round(v * 100) / 100 }));
  const total = Math.round(valores.reduce((t, v) => t + v.valor, 0) * 100) / 100;
  if (!valores.length) return { ok: true, de, ate, anuncios: 0, total: 0, itens: [], aviso: 'Nenhum gasto nesse período.' };
  await salvarInvestimentos({ de, ate, valores }, por, qual);
  return { ok: true, de, ate, anuncios: valores.length, total, itens: valores.slice(0, 40) };
}
