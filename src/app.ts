import express from 'express';
import webhooks from './routes/webhooks.js';
import painel from './panel/router.js';
import logsRouter from './logs/router.js';
import hub from './hub/router.js';
import geral from './geral/router.js';
import crm from './crm/router.js';
import { cron } from './crm/cron.js';
import { lembretes } from './agents/receptivo/lembretes.js';
import { bancoFora, gravarAntesDeResponder, pronto, tentarVoltarAoBanco } from './crm/banco.js';
import bi from './bi/router.js';
import funil from './aquisicao/router.js';
import linksDeCampanha from './aquisicao/publico.js';
import trafego, { cronTrafego } from './trafego/router.js';
import gestaoTrafego from './gestao-trafego/router.js';

const app = express();
// guarda o corpo cru: a assinatura HMAC da Inovstar é calculada sobre ele
app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

app.get('/healthz', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));
// Vercel: a função congela logo depois da resposta, então uma escrita do painel só é respondida depois de gravada no Supabase
app.use('/painel', (req, res, next) => {
  if (!process.env.VERCEL || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (/^\/(login|sair)\/?$/.test(req.path)) return next();
  pronto().then(tentarVoltarAoBanco).then(() => {
    if (bancoFora()) return void res.status(503).json({ erro: 'banco', mensagem: 'O banco de dados não está respondendo agora, então nada foi salvo. Tente de novo em alguns segundos.' });
    gravarNaResposta(res); next();
  }, next);
});
function gravarNaResposta(res: express.Response) {
  const fim = res.end.bind(res) as unknown as (...a: unknown[]) => void;
  res.end = ((...a: unknown[]) => { gravarAntesDeResponder().catch(() => undefined).finally(() => fim(...a)); return res; }) as typeof res.end;
}
app.use('/webhooks', webhooks);
app.use('/c', linksDeCampanha); // links PÚBLICOS das campanhas de anúncio (funil de aquisição): clique, visita do site e o site.js
app.use('/cron', lembretes); // lembrete de inatividade da Amanda IA (a cada 5 min)
app.use('/cron', cronTrafego); // IA de tráfego: analisa os anúncios e decide (ver vercel.json)
app.use('/cron', cron);
// módulos independentes: o mais específico vem primeiro; a tela inicial (/painel) por último
app.use('/painel/gestao-trafego', gestaoTrafego); // Gestão de Tráfego (menu da V2): tela, conectores do Meta Ads e do Google Ads
app.use('/painel/receptivo/logs', logsRouter); // antes do /painel/receptivo para ter prioridade
app.use('/painel/receptivo/bi', bi);
app.use('/painel/receptivo/funil', funil); // funil de aquisição das campanhas
app.use('/painel/receptivo/trafego', trafego); // automações de tráfego: IA que cria e gere campanhas
app.use('/painel/receptivo', painel);
app.use('/painel/crm', crm);
app.use('/painel', geral); // login, visão geral e usuários (cada rota se protege)
app.use('/painel', hub);

export default app;
