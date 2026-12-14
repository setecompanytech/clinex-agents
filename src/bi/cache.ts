import { gunzipSync, gzipSync } from 'node:zlib';
import { waitUntil } from '@vercel/functions';
import { cacheGravarVarios, cacheLerVarios, soltarTravaCurta, travaCurta } from '../lib/estado.js';
import { HistoricoCarregando } from './armazem.js';

/**
 * Resposta pronta do BI guardada no Redis, compartilhada por todas as instâncias da Vercel (14/12/2026).
 *
 * Antes cada instância nova relia do banco o histórico do período (uma fatia de 2 dias levou 39 s) e a tela recebia 503
 * "carregando" por até ~1 min: "Não consegui ler os dados reais / erro 503 em /painel/receptivo/bi/dados.json". Agora:
 *  - resposta com menos de FRESCO_MS: sai direto (da memória da instância ou do Redis), em milissegundos;
 *  - instância que já montou este período (quente: o histórico está na memória dela): monta de novo na hora (<1 s);
 *  - instância fria com uma resposta guardada: devolve a guardada (cabeçalho X-BI-Idade) e monta a nova por trás, UMA instância
 *    por vez (trava no Redis): o banco não recebe uma leitura de histórico de cada instância nova;
 *  - nada guardado (primeira vez ou depois de GUARDA_S): espera como antes e, se não der, 503 com a montagem seguindo por trás
 *    (a tela pede de novo sozinha e já encontra pronto).
 * Sem Redis tudo continua funcionando como antes (só a memória da instância).
 */
const FRESCO_MS = 30_000;
const GUARDA_S = 3 * 24 * 3600;
const ESPERA_NA_TELA_MS = 12_000;
const ESPERA_POR_TRAS_MS = 100_000; // a função da Vercel tem 120 s
const PREFIXO = 'bi:pronto:v1:';

type Guardado = { em: number; corpo: string };
export type Resposta = Guardado & { origem: 'guardada' | 'nova' | 'velha' };

const local = new Map<string, Guardado>();
const montando = new Map<string, Promise<Guardado>>();
const quente = new Set<string>();

const empacotar = (g: Guardado) => `${g.em}|${gzipSync(g.corpo).toString('base64')}`;
function desempacotar(s: string | null): Guardado | null {
  const i = s ? s.indexOf('|') : -1;
  if (!s || i < 1) return null;
  try { return { em: Number(s.slice(0, i)), corpo: gunzipSync(Buffer.from(s.slice(i + 1), 'base64')).toString('utf8') }; } catch { return null; }
}

async function lerGuardado(chave: string): Promise<Guardado | null> {
  const l = local.get(chave);
  if (l && Date.now() - l.em < FRESCO_MS) return l;
  const g = desempacotar((await cacheLerVarios([PREFIXO + chave]))[0]);
  const melhor = l && (!g || l.em >= g.em) ? l : g;
  if (melhor) local.set(chave, melhor);
  return melhor;
}

function montarEGuardar(chave: string, montar: (esperaMs: number) => Promise<unknown>, esperaMs: number): Promise<Guardado> {
  const ja = montando.get(chave);
  if (ja) return ja;
  const p = (async () => {
    const em = Date.now();
    const g = { em, corpo: JSON.stringify(await montar(esperaMs)) };
    quente.add(chave);
    if (!local.get(chave) || local.get(chave)!.em < em) local.set(chave, g);
    await cacheGravarVarios([[PREFIXO + chave, empacotar(g)]], GUARDA_S);
    return g;
  })().finally(() => montando.delete(chave));
  montando.set(chave, p);
  return p;
}

/** Monta por trás, uma instância por vez (quem não pega a trava deixa: outra já está montando). */
function atualizarPorTras(chave: string, montar: (esperaMs: number) => Promise<unknown>) {
  const trava = `${PREFIXO}trava:${chave}`;
  waitUntil((async () => {
    if (!(await travaCurta(trava, ESPERA_POR_TRAS_MS))) return;
    try { await montarEGuardar(chave, montar, ESPERA_POR_TRAS_MS - 10_000); }
    catch (e) { if (!(e instanceof HistoricoCarregando)) console.error(`[bi] montagem por trás de ${chave}:`, (e as Error).message); }
    finally { await soltarTravaCurta(trava); }
  })());
}

/** `montar(esperaMs)`: monta a resposta esperando o histórico no máximo esperaMs (passou disso, HistoricoCarregando). */
export async function respostaDoBI(chave: string, montar: (esperaMs: number) => Promise<unknown>): Promise<Resposta> {
  const g = await lerGuardado(chave);
  if (g && Date.now() - g.em < FRESCO_MS) return { ...g, origem: 'guardada' };
  if (quente.has(chave)) {
    try { return { ...(await montarEGuardar(chave, montar, ESPERA_NA_TELA_MS)), origem: 'nova' }; }
    catch (e) {
      if (!g) throw e;
      if (!(e instanceof HistoricoCarregando)) console.error(`[bi] montagem de ${chave} falhou, sai a guardada:`, (e as Error).message);
      return { ...g, origem: 'velha' };
    }
  }
  if (g) { atualizarPorTras(chave, montar); return { ...g, origem: 'velha' }; }
  try { return { ...(await montarEGuardar(chave, montar, ESPERA_NA_TELA_MS)), origem: 'nova' }; }
  catch (e) { if (e instanceof HistoricoCarregando) atualizarPorTras(chave, montar); throw e; }
}
