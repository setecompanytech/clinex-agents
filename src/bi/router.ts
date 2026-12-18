import { aquecerBI, HistoricoCarregando, ultimaCarga } from './armazem.js';
import { Router } from 'express';
import { exigirModulo, painelAuth } from '../lib/painel-auth.js';
import { montarBI, montarBIJanela, montarMonitor, PERIODOS, temposBI, type Fonte, type Periodo } from './fonte.js';
import { monitorJs, paginaMonitor, paginaMonitorEmbutida } from './ui/monitor.js';
import { base } from './ui/base.js';
import { charts } from './ui/charts.js';
import { app } from './ui/app.js';
import { pagina } from './ui/page.js';
import { DS_CSP } from '../ui/ds.js';
import { respostaDoBI, type Resposta } from './cache.js';

/**
 * BI do agente receptivo (GET /painel/receptivo/bi). Só LÊ os eventos que o agente já registra (src/lib/log.ts):
 * não altera nada do agente. Mesma senha do painel (PAINEL_PASSWORD).
 *   /painel/receptivo/bi                                         a tela
 *   /painel/receptivo/bi/dados.json?periodo=24h|7d|30d&fonte=real|demo
 */
const router = Router();
router.use(painelAuth, exigirModulo('agente'));

// o CSS e o JS do design system vêm do próprio servidor (/painel/ds.css e /painel/ds.js)
const CSP = DS_CSP;
const clientJs = `(function () {\n'use strict';\n${base}\n${charts}\n${app}\n})();`;

router.get('/', (_req, res) => {
  aquecerBI();
  res.setHeader('Content-Security-Policy', CSP);
  res.type('text/html; charset=utf-8').send(pagina);
});

router.get('/app.js', (_req, res) => res.type('application/javascript; charset=utf-8').send(clientJs));

// monitor de conversas: /painel/receptivo/bi/conversas (a tela), conversas.js e conversas.json?periodo=24h|7d|30d[&id=atendimento]
const monitorClienteJs = `(function () {\n'use strict';\n${base}\n${monitorJs}\n})();`;
router.get('/conversas', (req, res) => {
  aquecerBI();
  // ?embed=1: dentro do CRM V2 (mesma origem), sem menu e topo
  const embutida = req.query.embed === '1';
  res.setHeader('Content-Security-Policy', embutida ? CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : CSP);
  res.type('text/html; charset=utf-8').send(embutida ? paginaMonitorEmbutida : paginaMonitor);
});
router.get('/conversas.js', (_req, res) => res.type('application/javascript; charset=utf-8').send(monitorClienteJs));
router.get('/conversas.json', async (req, res) => {
  const periodo = (String(req.query.periodo) in PERIODOS ? String(req.query.periodo) : '24h') as Periodo;
  const id = typeof req.query.id === 'string' && req.query.id.length <= 80 ? req.query.id : undefined;
  try {
    for (const k in temposBI) delete temposBI[k];
    const t0 = Date.now();
    // a lista sai pronta do cache compartilhado (ver cache.ts); a conversa aberta (id) é montada na hora
    if (!id) return void enviarPronta(res, await respostaDoBI(`conversas:${periodo}`, (espera) => montarMonitor(periodo, undefined, Date.now(), espera)), t0);
    const corpo = await montarMonitor(periodo, id); temposBI.total = Date.now() - t0;
    res.setHeader('Server-Timing', Object.entries(temposBI).map(([k, v]) => `${k};dur=${v}`).join(', ')); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
    res.json(corpo);
  } catch (e) {
    if (e instanceof HistoricoCarregando) return void carregando(res, e);
    console.error('[bi] falha ao montar o monitor:', (e as Error).message);
    res.status(500).json({ erro: 'Falha ao montar a lista de conversas.' });
  }
});
/** Resposta do cache compartilhado: X-BI-Idade (segundos) diz se é a guardada/velha (a tela pede de novo depois) ou nova. */
function enviarPronta(res: import('express').Response, r: Resposta, t0: number) {
  res.setHeader('Server-Timing', `${r.origem};dur=${Date.now() - t0}`); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
  res.setHeader('X-BI-Origem', r.origem); res.setHeader('X-BI-Idade', String(Math.max(0, Math.round((Date.now() - r.em) / 1000))));
  res.type('application/json; charset=utf-8').send(r.corpo);
}
/** Histórico ainda a caminho: 503 com aviso; a tela mantém os números que já mostrava e pede de novo (nunca mostra zero). */
function carregando(res: import('express').Response, e: Error) {
  res.setHeader('Retry-After', '10'); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
  res.status(503).json({ erro: 'carregando', mensagem: e.message });
}

/** De/Até (AAAA-MM-DD, dia de Belém, UTC-3) dentro dos últimos 30 dias; fora disso, null (a rota responde 400). */
function janelaPedida(de: unknown, ate: unknown, agora = Date.now()): { desde: number; ate: number; rotulo: string; dias: number } | null {
  const ok = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!ok(de) || !ok(ate) || de > ate) return null;
  const desde = Date.parse(`${de}T00:00:00-03:00`), fim = Math.min(agora, Date.parse(`${ate}T23:59:59.999-03:00`));
  if (Number.isNaN(desde) || Number.isNaN(fim) || desde < agora - 31 * 24 * 3_600_000 || fim <= desde) return null;
  const dm = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7);
  const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1;
  return { desde, ate: fim, rotulo: de === ate ? dm(de) : `${dm(de)} a ${dm(ate)}`, dias };
}

router.get('/dados.json', async (req, res) => {
  if (req.query.de !== undefined || req.query.ate !== undefined) {
    const j = janelaPedida(req.query.de, req.query.ate);
    if (!j) return void res.status(400).json({ erro: 'periodo', mensagem: 'Escolha um período dentro dos últimos 30 dias (De até Até).' });
    // 18/12/2026: o anterior é o mesmo trecho N dias antes (hoje até agora x ontem até a mesma hora); chave j2 para não servir a resposta antiga
    try { return void enviarPronta(res, await respostaDoBI(`dados:j2:${req.query.de}:${req.query.ate}`, (espera) => montarBIJanela(j.desde, j.ate, j.rotulo, Date.now(), espera, j.dias * 86_400_000)), Date.now()); }
    catch (e) {
      if (e instanceof HistoricoCarregando) return void carregando(res, e);
      console.error('[bi] falha ao montar o período escolhido:', (e as Error).message);
      return void res.status(500).json({ erro: 'Falha ao montar o BI.' });
    }
  }
  const periodo = (String(req.query.periodo) in PERIODOS ? String(req.query.periodo) : '7d') as Periodo;
  const fonte: Fonte = req.query.fonte === 'demo' ? 'demo' : 'real';
  try {
    for (const k in temposBI) delete temposBI[k];
    const t0 = Date.now();
    if (fonte === 'real') return void enviarPronta(res, await respostaDoBI(`dados:${periodo}`, (espera) => montarBI(periodo, 'real', Date.now(), espera)), t0);
    const corpo = await montarBI(periodo, fonte); temposBI.total = Date.now() - t0;
    res.setHeader('Server-Timing', Object.entries(temposBI).map(([k, v]) => `${k};dur=${v}`).join(', ')); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
    res.json(corpo);
  } catch (e) {
    if (e instanceof HistoricoCarregando) return void carregando(res, e);
    console.error('[bi] falha ao montar os dados:', (e as Error).message);
    res.status(500).json({ erro: 'Falha ao montar o BI.' });
  }
});

export default router;
