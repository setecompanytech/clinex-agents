// Cache compartilhado do BI (src/bi/cache.ts) sem Redis: só a memória da instância. Uso: npx tsx scripts/teste-cache-bi.ts
import { respostaDoBI } from '../src/bi/cache.js';
import { HistoricoCarregando } from '../src/bi/armazem.js';
let falhas = 0; const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'FALHOU', m); if (!c) falhas++; };
const real = Date.now; let desloca = 0; Date.now = () => real() + desloca;
let n = 0;
const bom = async (espera: number) => ({ n: ++n, espera });
const carregando = async () => { throw new HistoricoCarregando(); };
const quebra = async () => { throw new Error('supabase caiu'); };

let r = await respostaDoBI('a', bom); ok(r.origem === 'nova' && JSON.parse(r.corpo).n === 1 && JSON.parse(r.corpo).espera === 12000, 'sem nada guardado: monta (espera 12 s) e devolve nova');
r = await respostaDoBI('a', bom); ok(r.origem === 'guardada' && JSON.parse(r.corpo).n === 1, 'dentro de 30 s: devolve a guardada sem montar');
desloca = 31_000;
r = await respostaDoBI('a', carregando); ok(r.origem === 'velha' && JSON.parse(r.corpo).n === 1, 'instância quente, histórico atrasou: devolve a velha (nunca 503)');
r = await respostaDoBI('a', quebra); ok(r.origem === 'velha', 'instância quente, erro do banco: devolve a velha (nunca 500)');
r = await respostaDoBI('a', bom); ok(r.origem === 'nova' && JSON.parse(r.corpo).n === 2, 'instância quente: monta de novo na hora');
try { await respostaDoBI('b', carregando); ok(false, 'fria e sem nada guardado: 503'); } catch (e) { ok(e instanceof HistoricoCarregando, 'fria e sem nada guardado: HistoricoCarregando (rota responde 503)'); }
// montagens simultâneas da mesma chave viram uma só
let m = 0; const lenta = async () => { m++; await new Promise((x) => setTimeout(x, 50)); return { m }; };
const [x, y] = await Promise.all([respostaDoBI('c', lenta), respostaDoBI('c', lenta)]);
ok(m === 1 && x.corpo === y.corpo, 'dois pedidos ao mesmo tempo: uma montagem só');
Date.now = real;
console.log(falhas ? `${falhas} FALHA(S)` : 'tudo certo'); process.exit(falhas ? 1 : 0);
