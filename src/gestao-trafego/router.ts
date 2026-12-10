import { Router, type Request, type Response } from 'express';
import { exigirAdmin, exigirEscrita, exigirModulo, painelAuth } from '../lib/painel-auth.js';
import { MetaError } from '../trafego/meta.js';
import { clienteGestaoTrafego } from './cliente.gerado.js';
import { ConectorError, estado, importar, testar, type Qual } from './conectores.js';
import { GoogleError } from './google.js';

/**
 * Gestão de Tráfego (/painel/gestao-trafego), menu próprio da V2 (pedido de 09/12/2026).
 *   GET  /app.js                          a tela (src/gestao-trafego/cliente/*.js, gerada por scripts/gerar-gestao-trafego.mjs)
 *   GET  /conectores.json                 o que está configurado do Meta Ads e do Google Ads (nomes das variáveis, sem valores)
 *   POST /conectores/:qual/testar         lê a conta de anúncios (só administrador)
 *   POST /conectores/:qual/importar       {de, ate}: traz o gasto do período para o Funil de aquisição (só administrador)
 * O gerenciador, os públicos, as regras e o CRM de tráfego são DEMONSTRAÇÃO e rodam só no navegador: não passam por aqui.
 */
const router = Router();
router.use(painelAuth, exigirModulo('crm'));

const ehAdmin = (req: Request) => Boolean(req.sessao && (req.sessao.master || req.sessao.perfil === 'admin'));
const qual = (req: Request): Qual | null => (req.params.qual === 'meta' || req.params.qual === 'google' ? req.params.qual : null);
const corpo = (req: Request) => (req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {});

const rota = (fn: (req: Request, q: Qual) => Promise<unknown>) => (req: Request, res: Response) => {
  const q = qual(req);
  if (!q) return void res.status(404).json({ erro: 'conector', mensagem: 'Conector desconhecido.' });
  fn(req, q).then((r) => res.json(r)).catch((e: Error) => {
    if (e instanceof ConectorError) return void res.status(e.status).json({ erro: 'conector', mensagem: e.message });
    if (e instanceof MetaError) return void res.status(502).json({ erro: 'meta', mensagem: e.message });
    if (e instanceof GoogleError) return void res.status(502).json({ erro: 'google', mensagem: e.message });
    console.error('[gestao-trafego]', e.message);
    res.status(500).json({ erro: 'interno', mensagem: 'Algo deu errado aqui. Tente de novo em alguns segundos.' });
  });
};

router.get('/app.js', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.type('application/javascript; charset=utf-8').send(clienteGestaoTrafego); });
router.get('/conectores.json', (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json({ ...estado(), admin: ehAdmin(req) }); });
router.post('/conectores/:qual/testar', exigirEscrita, exigirAdmin, rota((_req, q) => testar(q)));
router.post('/conectores/:qual/importar', exigirEscrita, exigirAdmin, rota((req, q) => importar(q, corpo(req), req.sessao?.nome ?? 'painel')));

export default router;
