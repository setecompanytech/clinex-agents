import { aquecerBI, ultimaCarga } from './armazem.js';
import { Router } from 'express';
import { exigirModulo, painelAuth } from '../lib/painel-auth.js';
import { montarBI, montarMonitor, PERIODOS, temposBI, type Fonte, type Periodo } from './fonte.js';
import { monitorJs, paginaMonitor, paginaMonitorEmbutida } from './ui/monitor.js';
import { base } from './ui/base.js';
import { charts } from './ui/charts.js';
import { app } from './ui/app.js';
import { pagina } from './ui/page.js';
import { DS_CSP } from '../ui/ds.js';
import { waitUntil } from '@vercel/functions';
import { sbGravar, sbLer, supabaseConfigurado } from '../lib/supabase.js';
import { T_CAMPANHAS } from '../aquisicao/campanhas.js';

/**
 * Cópia do último BI de cada período no banco (linha "cache:bi:<período>"). Numa instância nova da Vercel o BI lê dias de eventos e
 * levava até 20 s; se o cálculo passa de 2,5 s, a resposta é a cópia (de no máximo 30 min, com `copia.em`) e o cálculo termina por trás.
 * A tela pede de novo em seguida e recebe o número de agora.
 */
const COPIA_BI_MS = 30 * 60_000;
type CopiaBI = { em: number; corpo: unknown };
const idCopiaBI = (p: Periodo) => `cache:bi:${p}`;
const gravadaEm = new Map<string, number>();
async function lerCopiaBI(p: Periodo): Promise<CopiaBI | null> {
  if (!supabaseConfigurado()) return null;
  try { const c = (await sbLer<{ dados: CopiaBI }>(T_CAMPANHAS, { filtro: { id: `eq.${idCopiaBI(p)}` } }))[0]?.dados; return c && Date.now() - c.em < COPIA_BI_MS ? c : null; } catch { return null; }
}
function gravarCopiaBI(p: Periodo, corpo: unknown) {
  if (!supabaseConfigurado() || Date.now() - (gravadaEm.get(p) ?? 0) < 60_000) return Promise.resolve();
  gravadaEm.set(p, Date.now());
  return sbGravar(T_CAMPANHAS, [{ id: idCopiaBI(p), dados: { codigo: '', criadoEm: new Date().toISOString(), em: Date.now(), corpo } }], 'id').catch(() => undefined);
}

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
    const t0 = Date.now(); const corpo = await montarMonitor(periodo, id); temposBI.total = Date.now() - t0;
    res.setHeader('Server-Timing', Object.entries(temposBI).map(([k, v]) => `${k};dur=${v}`).join(', ')); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
    res.json(corpo);
  } catch (e) {
    console.error('[bi] falha ao montar o monitor:', (e as Error).message);
    res.status(500).json({ erro: 'Falha ao montar a lista de conversas.' });
  }
});

router.get('/dados.json', async (req, res) => {
  const periodo = (String(req.query.periodo) in PERIODOS ? String(req.query.periodo) : '7d') as Periodo;
  const fonte: Fonte = req.query.fonte === 'demo' ? 'demo' : 'real';
  try {
    for (const k in temposBI) delete temposBI[k];
    const t0 = Date.now(), calculo = montarBI(periodo, fonte).then((c) => { if (fonte === 'real') waitUntil(gravarCopiaBI(periodo, c)); return c; });
    const rapido = await Promise.race([calculo, new Promise<null>((ok) => setTimeout(() => ok(null), 2500))]);
    if (rapido === null && fonte === 'real') {
      const copia = await lerCopiaBI(periodo);
      if (copia) { waitUntil(calculo.catch(() => undefined)); res.setHeader('X-BI-Copia', String(copia.em)); return void res.json({ ...(copia.corpo as object), copia: { em: new Date(copia.em).toISOString() } }); }
    }
    const corpo = rapido ?? (await calculo); temposBI.total = Date.now() - t0;
    res.setHeader('Server-Timing', Object.entries(temposBI).map(([k, v]) => `${k};dur=${v}`).join(', ')); res.setHeader('X-BI-Carga', JSON.stringify(ultimaCarga));
    res.json(corpo);
  } catch (e) {
    console.error('[bi] falha ao montar os dados:', (e as Error).message);
    res.status(500).json({ erro: 'Falha ao montar o BI.' });
  }
});

export default router;
