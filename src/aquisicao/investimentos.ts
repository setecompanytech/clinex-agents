import { sbGravar, sbLer, supabaseConfigurado } from '../lib/supabase.js';
import { T_CAMPANHAS } from './campanhas.js';

/**
 * Investimento (valor usado) dos anúncios, para a tabela "Performance dos anúncios" do Funil de aquisição.
 * A equipe copia do Gerenciador de Anúncios o "valor usado" de cada anúncio num intervalo de datas. Os conectores do Meta Ads e
 * do Google Ads (Gestão de Tráfego) vão gravar no mesmo formato, com fonte "meta"/"google".
 *
 * Fica numa linha só da tabela aquisicao_campanhas (id "invest:anuncios"), sem SQL novo; listarCampanhas ignora essa linha.
 * Cada lançamento é o valor gasto num intervalo. Qualquer período recebe a parte proporcional aos dias em comum (a conta é feita na tela).
 * Lançar de novo um intervalo que cruza outro do mesmo anúncio substitui a parte em comum: o antigo fica só com os dias de fora,
 * com o valor proporcional.
 */
export const ID_INVEST = 'invest:anuncios';
export type FonteInvest = 'manual' | 'meta' | 'google';
export type Lancamento = { chave: string; titulo: string; de: string; ate: string; valor: number; fonte: FonteInvest; em: string; por: string };
export type Investimentos = { itens: Lancamento[]; atualizadoEm: string | null; por: string | null };
export type PedidoInvest = { de: string; ate: string; valores: { titulo: string; valor: number | null }[] };

/** a linha é lida junto com as campanhas (listarCampanhas): fica pequena, com os lançamentos mais recentes */
const MAX_ITENS = 1200;
let cache: { em: number; dados: Investimentos } | null = null;
const vazio = (): Investimentos => ({ itens: [], atualizadoEm: null, por: null });

/** mesma chave na tela e no servidor: o título do anúncio sem acento, minúsculo e com espaços simples */
export const chaveAnuncio = (t: string) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const dia = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : '');
const somaDias = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1;
const centavos = (v: number) => Math.round(v * 100) / 100;

export async function lerInvestimentos(fresco = false): Promise<Investimentos> {
  if (!supabaseConfigurado()) return vazio();
  if (!fresco && cache && Date.now() - cache.em < 60_000) return cache.dados;
  // leitura de uma linha só, sem repetir por tempo esgotado (09/12/2026: o banco cai fácil)
  const linha = (await sbLer<{ dados: Investimentos }>(T_CAMPANHAS, { filtro: { id: `eq.${ID_INVEST}` }, ritmo: { esperaMs: 6000, tentativas: 1 } }))[0];
  const dados = linha?.dados && Array.isArray(linha.dados.itens) ? linha.dados : vazio();
  cache = { em: Date.now(), dados };
  return dados;
}

/** tira de `l` os dias de [de, ate]; o que sobra (antes e/ou depois) fica com o valor proporcional aos dias */
export function recortar(l: Lancamento, de: string, ate: string): Lancamento[] {
  if (l.ate < de || l.de > ate) return [l];
  const total = dias(l.de, l.ate), sobra: Lancamento[] = [];
  if (l.de < de) { const fim = somaDias(de, -1); sobra.push({ ...l, ate: fim, valor: centavos((l.valor * dias(l.de, fim)) / total) }); }
  if (l.ate > ate) { const ini = somaDias(ate, 1); sobra.push({ ...l, de: ini, valor: centavos((l.valor * dias(ini, l.ate)) / total) }); }
  return sobra;
}

/** confere o pedido da tela: devolve o texto do erro ou o pedido limpo. valor null = apagar o que havia no intervalo */
export function validarInvest(b: Record<string, unknown>, hoje: string): PedidoInvest | string {
  const de = dia(b.de), ate = dia(b.ate);
  if (!de || !ate) return 'Informe o período (de e até).';
  if (de > ate) return 'A data inicial precisa ser antes da final.';
  if (ate > hoje) return 'O período não pode terminar no futuro.';
  if (dias(de, ate) > 400) return 'Período longo demais (máximo de 400 dias).';
  if (!Array.isArray(b.valores) || !b.valores.length) return 'Nenhum valor informado.';
  if (b.valores.length > 300) return 'Anúncios demais num envio só.';
  const valores: PedidoInvest['valores'] = [];
  for (const x of b.valores as Record<string, unknown>[]) {
    const titulo = String(x?.titulo ?? '').trim().slice(0, 200);
    if (!titulo) continue;
    if (x.valor === null) { valores.push({ titulo, valor: null }); continue; }
    if (typeof x.valor !== 'number' || !Number.isFinite(x.valor) || x.valor < 0 || x.valor > 10_000_000) return `Valor inválido para "${titulo.slice(0, 60)}".`;
    valores.push({ titulo, valor: centavos(x.valor) });
  }
  if (!valores.length) return 'Nenhum valor informado.';
  return { de, ate, valores };
}

/** aplica o pedido sobre o que está gravado (lido na hora, sem cache) e grava a linha. fonte: quem informou (tela ou conector) */
export async function salvarInvestimentos(p: PedidoInvest, por: string, fonte: FonteInvest = 'manual'): Promise<Investimentos> {
  const atual = await lerInvestimentos(true);
  const em = new Date().toISOString();
  let itens = atual.itens.slice();
  for (const v of p.valores) {
    const chave = chaveAnuncio(v.titulo);
    itens = itens.flatMap((l) => (l.chave === chave ? recortar(l, p.de, p.ate) : [l]));
    if (v.valor !== null) itens.push({ chave, titulo: v.titulo, de: p.de, ate: p.ate, valor: v.valor, fonte, em, por });
  }
  if (itens.length > MAX_ITENS) itens = itens.sort((a, b) => b.ate.localeCompare(a.ate)).slice(0, MAX_ITENS);
  const dados: Investimentos = { itens, atualizadoEm: em, por };
  await sbGravar(T_CAMPANHAS, [{ id: ID_INVEST, dados }], 'id');
  cache = { em: Date.now(), dados };
  return dados;
}
