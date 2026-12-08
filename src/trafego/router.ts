import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { exigirEscrita, exigirModulo, painelAuth } from '../lib/painel-auth.js';
import { clienteTrafego } from './cliente.gerado.js';
import { MetaError } from './meta.js';
import * as s from './servico.js';

/**
 * Aquisição de clientes > Automações de tráfego (/painel/receptivo/trafego), dentro da V2.
 *   /app.js, /painel.json        a tela e os números
 *   /planos...                   criar, revisar, aprovar, publicar, ativar e pausar campanhas
 *   /decisoes/:id, /analisar     o que a IA propõe
 * Tudo o que gasta dinheiro ou muda limite (config, publicar, ativar, aprovar decisão) é só de administrador.
 */
const router = Router();
router.use(painelAuth, exigirModulo('agente'), exigirEscrita);

const ehAdmin = (req: Request) => Boolean(req.sessao && (req.sessao.master || req.sessao.perfil === 'admin'));
const soAdmin = (req: Request, res: Response, next: NextFunction) => (ehAdmin(req) ? next() : void res.status(403).json({ erro: 'acesso', mensagem: 'Só um administrador pode fazer isso.' }));
const quem = (req: Request) => req.sessao?.nome ?? 'painel';
const id = (req: Request) => String(req.params.id);
const corpo = (req: Request) => (req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {});

type Acao = (req: Request) => Promise<unknown>;
const rota = (fn: Acao) => (req: Request, res: Response) => {
  fn(req).then((r) => res.json(r ?? { ok: true })).catch((e: Error) => {
    if (e instanceof s.TrafegoError) return void res.status(e.status).json({ erro: 'trafego', mensagem: e.message });
    if (e instanceof MetaError) return void res.status(502).json({ erro: 'meta', mensagem: e.message });
    console.error('[trafego]', e.message);
    res.status(500).json({ erro: 'interno', mensagem: 'Algo deu errado aqui. Tente de novo em alguns segundos.' });
  });
};

router.get('/app.js', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.type('application/javascript; charset=utf-8').send(clienteTrafego); });
router.get('/painel.json', rota(async (req) => ({ ...(await s.painel(req.query.vivo === '1')), admin: ehAdmin(req) })));
router.post('/analisar', rota((req) => s.rodada(quem(req))));
router.put('/config', soAdmin, rota((req) => s.mudarConfig(corpo(req), quem(req))));
router.post('/meta/testar', soAdmin, rota(() => s.testarMeta()));

router.post('/planos', rota((req) => s.criarPlano(corpo(req), quem(req))));
router.put('/planos/:id', rota((req) => s.editarPlano(id(req), corpo(req), quem(req))));
router.delete('/planos/:id', rota((req) => s.arquivarPlano(id(req), quem(req))));
router.post('/planos/:id/aprovar', rota((req) => s.aprovarPlano(id(req), quem(req))));
router.post('/planos/:id/imagem', rota((req) => s.porImagem(id(req), String(corpo(req).variacao ?? ''), String(corpo(req).dados ?? ''), quem(req))));
router.post('/planos/:id/publicar', soAdmin, rota((req) => s.publicarPlano(id(req), quem(req))));
router.post('/planos/:id/ativar', soAdmin, rota((req) => s.ativarPlano(id(req), quem(req))));
router.post('/planos/:id/pausar', rota((req) => s.pausarPlano(id(req), quem(req))));

router.post('/decisoes/:id/aprovar', soAdmin, rota((req) => s.decidir(id(req), true, quem(req))));
router.post('/decisoes/:id/dispensar', rota((req) => s.decidir(id(req), false, quem(req))));

export default router;

// ------------------------------------------------------------------------------------------------ rotina (Vercel Cron)

export const cronTrafego = Router();
const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
cronTrafego.get('/trafego', (req, res, next) => {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return void res.status(503).json({ erro: 'cron', mensagem: 'CRON_SECRET não está configurado.' });
  if (!igual(String(req.headers.authorization ?? ''), `Bearer ${segredo}`)) return void res.status(401).json({ erro: 'auth' });
  s.rodada('rotina').then((r) => res.json(r)).catch(next);
});
