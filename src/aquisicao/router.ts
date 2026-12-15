import { Router, type Request } from 'express';
import { exigirAdmin, exigirEscrita, painelAuth } from '../lib/painel-auth.js';
import { sbFaltantes, supabaseConfigurado } from '../lib/supabase.js';
import { DS_CSP } from '../ui/ds.js';
import { codigoValido, gerarCodigo, listarCampanhas, MENSAGEM_PADRAO, novaId, NUMERO_WHATSAPP, salvarCampanha, SITE_PADRAO, T_CAMPANHAS, T_EVENTOS, textoWhats, type Campanha, type Canal, type StatusCampanha } from './campanhas.js';
import { montarFunil } from './funil.js';
import { custosDasCampanhas, limparCacheCustos } from './custos.js';
import { importarConversasDeAnuncio, montarFunilGeral, sincronizarConfirmacoes, temposFunil } from './geral.js';
import { comNoShowDoCrm } from './noshow-crm.js';
import { funilClienteJs, funilEmbedJs, paginaFunil, paginaFunilEmbutida } from './ui.js';
import { lerInvestimentos, salvarInvestimentos, validarInvest } from './investimentos.js';

/**
 * Painel > Agente receptivo > Funil de aquisição (/painel/receptivo/funil).
 *   /              a tela              /app.js        o comportamento
 *   /dados.json    campanhas + funil   POST /campanhas, PUT /campanhas/:id
 *   /investimentos.json, PUT /investimentos   valor usado de cada anúncio (tabela Performance dos anúncios)
 */
const router = Router();
// liberado para todo usuário logado (14/12/2026: quem só tinha o módulo CRM via "Sem acesso" no menu Aquisição de clientes);
// somente leitura continua sem alterar nada e as rotas de administrador seguem com exigirAdmin
router.use(painelAuth, exigirEscrita);

/** ?desde=AAAA-MM-DD&ate=AAAA-MM-DD (padrão: últimos 7 dias; no máximo 1 ano; nunca no futuro) */
function periodoDaQuery(q: Record<string, unknown>, hoje: string): { desde: string; ate: string } {
  const dia = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  let ate = dia(q.ate) || hoje; if (ate > hoje) ate = hoje;
  const menos = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  let desde = dia(q.desde) || menos(ate, 6);
  if (desde > ate) desde = ate;
  if (desde < menos(ate, 366)) desde = menos(ate, 366);
  return { desde, ate };
}
const base = (req: Request) => `${String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0]}://${req.headers['x-forwarded-host'] ?? req.get('host')}`;

router.get('/', (req, res) => {
  // ?embed=1: dentro do CRM V2 (mesma origem), sem menu e topo
  const embutida = req.query.embed === '1';
  res.setHeader('Content-Security-Policy', embutida ? DS_CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : DS_CSP);
  res.type('text/html; charset=utf-8').send(embutida ? paginaFunilEmbutida : paginaFunil);
});
router.get('/embed.js', (_req, res) => res.type('application/javascript; charset=utf-8').send(funilEmbedJs));
router.get('/app.js', (_req, res) => res.type('application/javascript; charset=utf-8').send(funilClienteJs));

router.get('/dados.json', async (req, res) => {
  const config = { base: base(req), numeroWhatsApp: NUMERO_WHATSAPP, site: SITE_PADRAO, mensagemPadrao: MENSAGEM_PADRAO };
  if (!supabaseConfigurado()) return res.json({ config, aviso: 'semBanco', campanhas: [] });
  try {
    const faltam = await sbFaltantes([T_CAMPANHAS, T_EVENTOS]);
    if (faltam.length) return res.json({ config, aviso: 'semTabelas', faltam, campanhas: [] });
    const r = await montarFunil(req.query.desde ? periodoDaQuery(req.query, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date())) : undefined);
    res.json({
      config, clinilink: r.clinilink,
      campanhas: r.campanhas.map((x) => ({ ...x, links: {
        site: `${config.base}/c/${x.campanha.codigo}?d=site`,
        whatsapp: `${config.base}/c/${x.campanha.codigo}?d=wa`,
        mensagemAnuncio: textoWhats(x.campanha),
      } })),
    });
  } catch (e) {
    console.error('[aquisicao] falha ao montar o funil:', (e as Error).message);
    res.status(500).json({ erro: 'funil', mensagem: `Não consegui montar o funil: ${(e as Error).message}` });
  }
});

// funil GERAL: todas as conversas que vieram de anúncio da Meta (etiquetas AD da Inovstar), separado das campanhas
// custo por lead por etapa de cada campanha (valor investido ÷ leads de cada etapa), para o CRM V2
router.get('/custos.json', async (_req, res) => {
  if (!supabaseConfigurado()) return res.json({ aviso: 'semBanco', campanhas: [], anunciosConhecidos: [] });
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
  try {
    const dados = (await custosDasCampanhas(hoje)) as { campanhas: { campanha: Campanha }[] };
    res.json({ config: { base: base(_req) }, ...dados, campanhas: dados.campanhas.map((x) => ({ ...x, links: { site: `${base(_req)}/c/${x.campanha.codigo}?d=site`, whatsapp: `${base(_req)}/c/${x.campanha.codigo}?d=wa`, mensagemAnuncio: textoWhats(x.campanha) } })) });
  } catch (e) { console.error('[aquisicao] custos falhou:', (e as Error).message); res.status(500).json({ erro: 'custos', mensagem: `Não consegui calcular os custos: ${(e as Error).message}` }); }
});

router.get('/geral.json', async (req, res) => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
  const { desde, ate } = periodoDaQuery(req.query, hoje);
  if (!supabaseConfigurado()) return res.json({ aviso: 'semBanco' });
  try { const t0 = Date.now(); const d = await comNoShowDoCrm(await montarFunilGeral(desde, ate)); res.setHeader('Server-Timing', [`resposta;dur=${Date.now() - t0}`, ...Object.entries(temposFunil).map(([k, v]) => `${k};dur=${v}`)].join(', ')); res.json(d); }
  catch (e) { console.error('[aquisicao] funil geral falhou:', (e as Error).message); res.status(500).json({ erro: 'funil', mensagem: `Não consegui montar o funil geral: ${(e as Error).message}` }); }
});

// reconfere as confirmações agora (só administrador), sem esperar a rodada de 10 min
router.post('/reconferir-confirmacoes', exigirAdmin, async (_req, res) => {
  try { res.json({ ok: true, comConfirmacao: await sincronizarConfirmacoes(30, true) }); }
  catch (e) { res.status(500).json({ erro: 'reconferir', mensagem: (e as Error).message }); }
});

// importação das conversas de anúncio antigas para o funil geral (só administrador; em lotes de até 30 atendimentos)
router.post('/importar-anuncios', exigirAdmin, async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((x: unknown) => typeof x === 'string' && /^[0-9a-f]{24}$/.test(x)).slice(0, 30) as string[];
  if (!ids.length) return res.status(400).json({ erro: 'ids', mensagem: 'Mande de 1 a 30 ids de atendimento.' });
  try { res.json({ ok: true, ...(await importarConversasDeAnuncio(ids)) }); }
  catch (e) { res.status(500).json({ erro: 'importar', mensagem: (e as Error).message }); }
});

const CANAIS: Canal[] = ['meta', 'google', 'tiktok', 'outro'];
const STATUS: StatusCampanha[] = ['ativa', 'pausada', 'encerrada'];
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());

/** Valida o corpo (criar ou editar). Devolve a campanha pronta ou a mensagem de erro. */
function validar(b: Record<string, unknown>, atual: Campanha | undefined, todas: Campanha[], quem: string): Campanha | string {
  const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  // aceita 1500.5 (campo numérico) e 1.500,50 (digitado à brasileira)
  const num = (v: unknown) => { if (v === '' || v === null || v === undefined) return undefined; const s = String(v).trim(); return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); };
  const nome = b.nome !== undefined ? txt(b.nome, 60) : atual?.nome ?? '';
  if (nome.length < 2) return 'Dê um nome à campanha.';
  const canal = (b.canal !== undefined ? b.canal : atual?.canal ?? 'meta') as Canal;
  if (!CANAIS.includes(canal)) return 'Canal inválido.';
  const status = (b.status !== undefined ? b.status : atual?.status ?? 'ativa') as StatusCampanha;
  if (!STATUS.includes(status)) return 'Situação inválida.';
  let codigo = b.codigo !== undefined && String(b.codigo).trim() ? txt(b.codigo, 12).toUpperCase() : atual?.codigo ?? gerarCodigo(nome, todas.map((c) => c.codigo));
  if (!codigoValido(codigo)) return 'O código precisa ter de 3 a 12 letras ou números, sem espaço.';
  if (todas.some((c) => c.codigo === codigo && c.id !== atual?.id)) return `Já existe uma campanha com o código ${codigo}.`;
  if (atual && atual.codigo !== codigo) codigo = atual.codigo; // o código vai nos anúncios já publicados: não muda depois de criado
  const inicio = b.inicio !== undefined ? txt(b.inicio, 10) : atual?.inicio ?? hoje();
  if (!DIA.test(inicio)) return 'Informe a data de início.';
  const fim = b.fim !== undefined ? txt(b.fim, 10) || undefined : atual?.fim;
  if (fim && (!DIA.test(fim) || fim < inicio)) return 'A data de fim precisa ser depois do início.';
  const investimento = b.investimento !== undefined ? num(b.investimento) : atual?.investimento;
  if (investimento !== undefined && (!Number.isFinite(investimento) || investimento < 0)) return 'Investimento inválido.';
  const cliquesInformados = b.cliquesInformados !== undefined ? num(b.cliquesInformados) : atual?.cliquesInformados;
  if (cliquesInformados !== undefined && (!Number.isInteger(cliquesInformados) || cliquesInformados < 0)) return 'Cliques informados precisa ser um número inteiro.';
  const urlSite = b.urlSite !== undefined ? txt(b.urlSite, 300) || undefined : atual?.urlSite;
  if (urlSite) { try { const u = new URL(urlSite); if (!/^https?:$/.test(u.protocol)) throw new Error(); } catch { return 'A página do site precisa ser um endereço completo (https://...).'; } }
  const mensagem = b.mensagem !== undefined ? txt(b.mensagem, 200) || undefined : atual?.mensagem;
  const frases = b.frases !== undefined ? (Array.isArray(b.frases) ? b.frases : String(b.frases ?? '').split('\n')).map((f) => String(f).trim().slice(0, 120)).filter((f) => f.length >= 12).slice(0, 5) : atual?.frases;
  const anuncios = b.anuncios !== undefined ? (Array.isArray(b.anuncios) ? b.anuncios : []).map((a) => String(a ?? '').trim().slice(0, 160)).filter(Boolean).slice(0, 40) : atual?.anuncios;
  const observacao = b.observacao !== undefined ? txt(b.observacao, 500) || undefined : atual?.observacao;
  return { id: atual?.id ?? novaId(), nome, codigo, canal, status, inicio, fim, investimento, cliquesInformados, urlSite, mensagem, frases, anuncios, observacao, criadoEm: atual?.criadoEm ?? new Date().toISOString(), criadoPor: atual?.criadoPor ?? quem };
}

router.post('/campanhas', async (req, res) => {
  try {
    const todas = await listarCampanhas(true);
    const c = validar((req.body ?? {}) as Record<string, unknown>, undefined, todas, req.sessao?.nome ?? 'painel');
    if (typeof c === 'string') return res.status(400).json({ erro: 'campo', mensagem: c });
    await salvarCampanha(c); limparCacheCustos();
    res.status(201).json({ ok: true, campanha: c });
  } catch (e) { res.status(500).json({ erro: 'gravar', mensagem: `Não consegui salvar: ${(e as Error).message}` }); }
});

router.put('/campanhas/:id', async (req, res) => {
  try {
    const todas = await listarCampanhas(true);
    const atual = todas.find((c) => c.id === req.params.id);
    if (!atual) return res.status(404).json({ erro: 'nao_encontrada', mensagem: 'Campanha não encontrada.' });
    const c = validar((req.body ?? {}) as Record<string, unknown>, atual, todas, req.sessao?.nome ?? 'painel');
    if (typeof c === 'string') return res.status(400).json({ erro: 'campo', mensagem: c });
    await salvarCampanha(c); limparCacheCustos();
    res.json({ ok: true, campanha: c });
  } catch (e) { res.status(500).json({ erro: 'gravar', mensagem: `Não consegui salvar: ${(e as Error).message}` }); }
});

// investimento (valor usado) de cada anúncio, informado pela equipe; a tabela "Performance dos anúncios" calcula custo e retorno
router.get('/investimentos.json', async (_req, res) => {
  if (!supabaseConfigurado()) return res.json({ aviso: 'semBanco', itens: [], atualizadoEm: null, por: null });
  try { res.json(await lerInvestimentos()); }
  catch (e) { res.status(503).json({ erro: 'ler', mensagem: `Não consegui ler o investimento agora: ${(e as Error).message}` }); }
});
router.put('/investimentos', async (req, res) => {
  if (!supabaseConfigurado()) return res.status(503).json({ erro: 'semBanco', mensagem: 'O painel está sem o banco configurado.' });
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date());
  const p = validarInvest((req.body ?? {}) as Record<string, unknown>, hoje);
  if (typeof p === 'string') return res.status(400).json({ erro: 'campo', mensagem: p });
  try { res.json({ ok: true, ...(await salvarInvestimentos(p, req.sessao?.nome ?? 'painel')) }); }
  catch (e) { res.status(500).json({ erro: 'gravar', mensagem: `Não consegui salvar o investimento: ${(e as Error).message}` }); }
});

export default router;
