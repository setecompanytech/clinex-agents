import { Router } from 'express';
import { exigirEscrita, exigirModulo, painelAuth } from '../lib/painel-auth.js';
import api from './api.js';
import { MODELO } from './modelo.js';
import { LOGO_CLINEX } from './ui/logo.js';
import { base } from './ui/base.js';
import { periodoUi } from './ui/periodo.js';
import { ia } from './ui/ia.js';
import { manager } from './ui/manager.js';
import { iaPerfUi } from './ui/iaperf.js';
import { infoUi } from './ui/infografico.js';
import { conferenciaUi } from './ui/conferencia.js';
import { timeUi } from './ui/time.js';
import { pessoaUi } from './ui/pessoa.js';
import { graficos } from '../ui/graficos.js';
import { graficos2 } from '../ui/graficos2.js';
import { graficos3 } from '../ui/graficos3.js';
import { graficos4 } from '../ui/graficos4.js';
import { fluxo } from './ui/fluxo.js';
import { etapa } from './ui/etapa.js';
import { pipeline } from './ui/pipeline.js';
import { funis } from './ui/funis.js';
import { funis2 } from './ui/funis2.js';
import { funis3 } from './ui/funis3.js';
import { telas } from './ui/telas.js';
import { hoje } from './ui/hoje.js';
import { analises } from './ui/analises.js';
import { executivo } from './ui/executivo.js';
import { report } from './ui/report.js';
import { leadUi } from './ui/lead.js';
import { agente } from './ui/agente.js';
import { app } from './ui/app.js';
import { selectModerno } from '../ui/selectModerno.js';
import { dataModerna } from '../ui/dataModerna.js';
import { pagina } from './ui/page.js';
import { HTML_V2 } from './v2/html.js';

/**
 * CRM (GET /painel/crm): leads, funil, fila do dia, fluxo clicável, calendário D0-D8, mensagens e regras do
 * "Guia de Atendimento do Lead". Independente do agente receptivo: não importa nada de src/panel, src/logs,
 * src/bi nem src/agents. Mesma senha do painel (PAINEL_PASSWORD).
 *   /painel/crm            a tela
 *   /painel/crm/app.js     o JavaScript da tela (o modelo do processo vai embutido)
 *   /painel/crm/api/...    a API (api.ts)
 */
const router = Router();
router.use(painelAuth, exigirModulo('crm'));

const CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const clientJs = `(function () {\n'use strict';\nvar M = ${JSON.stringify(MODELO)};\n${base}\n${periodoUi}\n${graficos}\n${graficos2}\n${graficos3}\n${graficos4}\n${fluxo}\n${etapa}\n${pipeline}\n${funis}\n${funis2}\n${funis3}\n${telas}\n${hoje}\n${infoUi}\n${analises}\n${executivo}\n${timeUi}\n${pessoaUi}\n${report}\n${ia}\n${manager}\n${iaPerfUi}\n${conferenciaUi}\n${leadUi}\n${agente}\n${selectModerno}\n${dataModerna}\n${app}\n})();`;

router.use('/api', exigirEscrita, api);

/**
 * ?embed=1: a V2 (/painel/crm/v2) mostra o Pipelines da V1 DENTRO da tela dela, igualzinho (mesmos pipelines, colunas, cards,
 * arrastar, automações e regras). Só some o menu lateral e o topo da V1; pode ser aberta em iframe do próprio painel.
 * Sem ?embed a V1 é a de sempre.
 */
const CSS_EMBED = '<style>.side,.topo,.tela-h>div:first-child,html.emb-pipe .tabs-an,html.emb-fluxo .tabs-an,button:has(>.cf-rot){display:none!important}.app{display:block!important}.corpo{margin:0!important;padding:0!important}#main,#main.larga{max-width:none!important;margin:0!important;padding:4px 14px 8px!important}html,body,.app,.corpo,#main{background:transparent!important;background-image:none!important}body::before,body::after{display:none!important}html:not(.emb-widget) .ag-fab,html:not(.emb-widget) .ag-painel{display:none!important}html.emb-widget body>*:not(.ag-fab):not(.ag-painel):not(.m-fundo){display:none!important}html.emb-pipe .tela{gap:10px}html.emb-pipe .tela-h{gap:8px}html.emb-pipe .tela-dir{flex:1 1 100%;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:8px}html.emb-pipe .tela-dir>.per-barra,html.emb-pipe .tela-dir>.tela-ac{display:contents}html.emb-pipe .tela-ac>select.in{order:-1;width:auto;min-width:170px;height:36px;padding-top:6px;padding-bottom:6px}html.emb-pipe .tela-ac>.btn{order:1;height:36px;padding:6px 12px;font-size:13px}html.emb-pipe .per-barra>:last-child{margin-right:auto}html.emb-pipe .per-trig,html.emb-pipe .per-atalhos{height:36px}html.emb-pipe .per-chip{height:28px;padding:0 11px}html.emb-pipe .per-campo .in{height:36px}html.emb-pipe .fv-filtros{align-items:center;gap:8px}html.emb-pipe .fv-filtros .in{height:36px;padding-top:6px;padding-bottom:6px}html.emb-pipe .fv-filtros .btn{height:36px;padding:6px 12px}html.emb-pipe .fv-f{flex-direction:row;align-items:center;gap:6px}html.emb-pipe .fv-f .seg button{padding:5px 11px}html.emb-pipe .fv-resumo{gap:4px 18px}</style>';
const paginaEmbutida = pagina.replace('</head>', `${CSS_EMBED}</head>`);
/** O widget (raio) dentro da V2: a classe já sai no HTML, senão o "Carregando o CRM…" da página aparece no canto até o app.js rodar. */
const paginaWidget = paginaEmbutida.replace('<html lang="pt-BR">', '<html lang="pt-BR" class="emb-widget">');
/**
 * Desde 04/12/2026 a V2 é o CRM padrão: /painel/crm abre a V2. A V1 continua inteira, mas fora do menu:
 *   /painel/crm/v1            a V1 de sempre (acesso oculto, só pelo endereço)
 *   /painel/crm?embed=1       a V1 sem menu/topo, usada DENTRO da V2 (Pipeline com Kanban/Log/Relatório/Painel executivo e IA Manager)
 *   /painel/crm/v2            continua abrindo a V2 (links antigos)
 */
const v1 = (req: { query: Record<string, unknown> }, res: import('express').Response) => {
  const embutida = req.query.embed === '1';
  res.setHeader('Content-Security-Policy', embutida ? CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : CSP);
  res.type('text/html; charset=utf-8').send(embutida ? (req.query.widget === '1' ? paginaWidget : paginaEmbutida) : pagina);
};
const v2 = (_req: unknown, res: import('express').Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('text/html; charset=utf-8').send(HTML_V2);
};
router.get('/', (req, res) => (req.query.embed === '1' ? v1(req, res) : v2(req, res)));
router.get('/v1', v1);
router.get('/v2', v2);
router.get('/app.js', (_req, res) => res.type('application/javascript; charset=utf-8').send(clientJs));
router.get('/logo.jpg', (_req, res) => res.type('image/jpeg').set('Cache-Control', 'public, max-age=86400').send(LOGO_CLINEX));

export default router;
