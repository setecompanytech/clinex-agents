// npx tsx scripts/teste-carga-bi.ts — simula o Supabase (PostgREST) para conferir a carga do BI (caso real 09/12/2026): sem repetição em cascata, "carregando" no prazo, pausa após falha.
import http from 'node:http';

type Modo = { atraso: number; falhaBase: boolean; falhaHistorico: boolean };
const modo: Modo = { atraso: 0, falhaBase: false, falhaHistorico: false };
let pedidos: { metodo: string; url: string }[] = [];
const DIA = 86_400_000;
const srv = http.createServer((req, res) => {
  pedidos.push({ metodo: req.method!, url: decodeURIComponent(req.url!) });
  const u = new URL(req.url!, 'http://x');
  const and = u.searchParams.get('and') || '';
  const de = /t\.gte\."([^"]+)"/.exec(and)?.[1];
  const historico = /t\.lt\./.test(and) && de && Date.now() - Date.parse(de) > 1.6 * DIA; // fatias de mais de 36 h
  setTimeout(() => {
    if (req.method !== 'GET') { res.writeHead(201); res.end(); return; }
    if ((historico && modo.falhaHistorico) || (!historico && modo.falhaBase)) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'falha simulada' })); return; }
    const t = de ? new Date(Date.parse(de) + 60_000).toISOString() : new Date().toISOString();
    const evt = u.searchParams.get('evt') || '';
    const linhas = evt.startsWith('not.') ? [{ id: Math.floor(Math.random() * 1e9), t, dados: { app: 'amanda', evt: 'resposta', t, atendimento: 'a' + t } }] : [];
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(linhas));
  }, modo.atraso);
});
await new Promise<void>((ok) => srv.listen(0, ok));
process.env.SUPABASE_URL = 'http://127.0.0.1:' + (srv.address() as { port: number }).port;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.VERCEL = '1';

const caminho = new URL('../src/bi/armazem.ts', import.meta.url).href;
let falhas = 0;
const ok = (c: boolean, m: string) => { console.log((c ? '  ok  ' : '  FALHOU ') + m); if (!c) falhas++; };
const gets = () => pedidos.filter((p) => p.metodo === 'GET').length;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 1) banco normal: 24 h sai na hora; 7 dias lê as fatias que faltam, uma por vez
{
  const arm = await import(caminho + '?v=1');
  pedidos = [];
  const e24 = await arm.eventosDaMemoria(Date.now() - DIA);
  ok(e24.length > 0, `24 h com banco normal: ${e24.length} eventos, ${gets()} leituras`);
  const antes = gets();
  const e7 = await arm.eventosDaMemoria(Date.now() - 7 * DIA);
  ok(e7.length > e24.length, `7 dias lê o histórico sob pedido: ${e7.length} eventos, +${gets() - antes} leituras`);
  const antes2 = gets();
  await arm.eventosDaMemoria(Date.now() - 7 * DIA);
  ok(gets() - antes2 <= 1, `pedir 7 dias de novo não relê o histórico (+${gets() - antes2} leitura, só a atualização)`);
}
// 2) banco fora na subida: responde "carregando" e NÃO tenta de novo a cada pedido (pausa)
{
  modo.falhaBase = true;
  const arm = await import(caminho + '?v=2');
  pedidos = [];
  let erro: unknown = null;
  try { await arm.eventosDaMemoria(Date.now() - DIA); } catch (e) { erro = e; }
  ok(erro instanceof arm.HistoricoCarregando, 'subida com banco fora: erro "carregando" (a rota responde 503)');
  const n1 = gets();
  for (let i = 0; i < 5; i++) { try { await arm.eventosDaMemoria(Date.now() - DIA); } catch { /* esperado */ } }
  ok(gets() === n1, `5 pedidos seguidos durante a pausa não leem o banco de novo (${n1} -> ${gets()})`);
  ok(arm.eventosJaCarregados(Date.now() - DIA).length === 0, 'eventosJaCarregados não lê o banco e devolve o que tem');
  modo.falhaBase = false;
}
// 3) banco lento (15 s): o pedido desiste em ~12 s com "carregando"; a leitura termina por trás e o pedido seguinte já tem os dados
{
  modo.atraso = 15_000;
  const arm = await import(caminho + '?v=3');
  pedidos = [];
  const t0 = Date.now(); let erro: unknown = null;
  try { await arm.eventosDaMemoria(Date.now() - DIA); } catch (e) { erro = e; }
  const dur = Date.now() - t0;
  ok(erro instanceof arm.HistoricoCarregando && dur < 13_500, `banco lento: "carregando" em ${dur} ms (prazo de 12 s)`);
  const leiturasLentas = gets();
  await espera(4_000);
  modo.atraso = 0;
  const e = await arm.eventosDaMemoria(Date.now() - DIA);
  ok(e.length > 0, `quando a leitura termina, o pedido seguinte já tem os dados (${e.length} eventos)`);
  ok(leiturasLentas <= 3, `nenhuma repetição por tempo esgotado na base (${leiturasLentas} leituras para 3 consultas)`);
}
// 4) histórico falha: a base fica, o período longo responde "carregando" e a fatia só é tentada de novo depois da pausa
{
  modo.falhaHistorico = true;
  const arm = await import(caminho + '?v=4');
  pedidos = [];
  await arm.eventosDaMemoria(Date.now() - DIA);
  let erro: unknown = null;
  const n0 = gets();
  try { await arm.eventosDaMemoria(Date.now() - 7 * DIA); } catch (e) { erro = e; }
  ok(erro instanceof arm.HistoricoCarregando, '7 dias com fatia falhando: "carregando" (nunca um número menor que o real)');
  ok(gets() - n0 <= 2, `a 1a fatia que falha pausa as outras: +${gets() - n0} leituras (1 fatia + 1 atualização no máximo)`);
  const n1 = gets();
  for (let i = 0; i < 5; i++) { try { await arm.eventosDaMemoria(Date.now() - 7 * DIA); } catch { /* esperado */ } }
  const extra = gets() - n1;
  ok(extra <= 5, `5 pedidos seguidos não releem as fatias que falharam (+${extra} leituras, só as atualizações)`);
  const e24 = await arm.eventosDaMemoria(Date.now() - DIA);
  ok(e24.length > 0, `24 h continua funcionando com o histórico em pausa (${e24.length} eventos)`);
  modo.falhaHistorico = false;
}
srv.close();
console.log(falhas ? `${falhas} FALHA(S)` : 'Todos os testes passaram.');
process.exit(falhas ? 1 : 0);
