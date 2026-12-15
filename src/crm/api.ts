import { Router, json, raw, type Request, type Response } from 'express';
import { waitUntil } from '@vercel/functions';
import { atualizarLeadsDoBanco, bancoFora, estado, idadeDosLeads, infoArmazenamento, pronto, salvar } from './banco.js';
import { diagnosticarSupabase } from '../lib/supabase.js';
import { exigirAdmin } from '../lib/painel-auth.js';
import { erroDoBanco, TABELAS_CRM } from './persistencia.js';
import { alinharCardsELeads, atribuirResponsaveis } from './sincroniaCardLead.js';
import { aplicar, automatizar, criarLead, hojeDe, RegraError, resumo, soDigitos, tarefasDoDia, vistaDoLead, type Acao, type Lead, type NovoLead } from './motor.js';
import { gerarExemplos } from './exemplos.js';
import { leadsDosOrcamentos } from './leadsOrcamento.js';
import { leadsDosNoShow } from './leadsNoShow.js';
import { analisarIAPerformance } from './ia-performance.js';
import { DisparoError, enviarModelo, MODELOS as MODELOS_WA, modelosParaLead, statusDisparo } from './whatsapp.js';
import { analisarHoje } from './analise.js';
import { analisarTempo } from './tempo.js';
import { janelaDaQuery } from './periodo.js';
import { dadosDisparoAuto, dadosManager, rodarAgora } from './disparo-auto-servico.js';
import { bloquearNumeroTeste, criarLeadLab, enviarLeadLab, instanteDoRelogio, liberarNumeroTeste, limparLab, removerLeadLab, resumoLab, rodarLab } from './ia-laboratorio.js';
import { configAuto, definirModoDisparoAuto, modoDisparoAuto, salvarConfigAuto, validarConfigAuto } from './ia-disparo.js';
import { analisarExecutivo, analisarTime, detalhePessoa, meuReport } from './executivo.js';
import { analisarEtapa } from './etapa.js';
import { analisarNoShow, dadosNoShow } from './noshow.js';
import { pipelines } from './pipeline/api.js';
import { atrasado as cardAtrasado, etapaHist, valorExibido as valorDoCard, visiveis as cardsVisiveis } from './pipeline/regras.js';
import { FunilError } from './pipeline/tipos.js';
import { cfgDeRegras, logDoGuia, MODELOS, regrasPadrao, rodarRegras, simular, validarRegra, type Regra } from './automacoes.js';
import { MOTIVOS_DESCARTE } from './modelo.js';
import { responsaveis } from '../lib/usuarios.js';
import { agenteComIA, alertasDoAgente, responderAgente } from './agente.js';
import { ErroAgente, PERFIL_ROTULO, ROTULO_PERMISSAO, conversar, executarAcao, permissoesDe, type RespostaChat } from './agente-chat.js';
import { falar, transcrever, vozDisponivel } from './agente-voz.js';
import { alinharCardsAoFluxo, conferir } from './conferencia.js';
import { dadosV2, umLeadV2 } from './v2/dados.js';
import { auditarAgendaClinilink } from './auditoria-clinilink.js';
import { ClinilinkError } from './clinilink.js';

/**
 * API do CRM (JSON), montada em /painel/crm/api. Toda regra do guia mora no motor; aqui só entra, valida e salva.
 * Mesma senha do painel (o roteador pai já exige PAINEL_PASSWORD).
 */
const router = Router();
router.use(json({ limit: '2mb' }));
/** Leitura (GET) com a memória conferida há menos de 15 s: responde já e relê o banco em segundo plano (a releitura custa 2 a 4 s
 *  por requisição). Escrita, ou memória mais velha que isso, espera a releitura como antes: nunca grava sobre dado não conferido. */
const FRESCO_MS = 15_000;
router.use(async (req, _res, next) => {
  const t0 = Date.now(); await pronto(); const t1 = Date.now();
  // em segundo plano, relê no máximo a cada 8 s por instância (eram ~3,5 MB do Supabase a cada requisição e o banco ficava lento para todos)
  // ?fresco=1: a tela acabou de salvar algo e quer a base conferida (a instância desta leitura pode não ser a que gravou)
  if (req.method === 'GET' && idadeDosLeads() < FRESCO_MS && req.query.fresco !== '1') waitUntil(atualizarLeadsDoBanco(8_000).catch(() => { /* a próxima tenta de novo */ }));
  else await atualizarLeadsDoBanco();
  (req as unknown as { tempos: number[] }).tempos = [t0, t1, Date.now()]; next();
});

const achar = (id: string) => estado.leads.find((l) => l.id === id);

/** Aplica o que o guia faz sozinho com o tempo em todos os leads. */
function automatizarTodos(agora: Date) {
  let mudou = 0;
  const antes = new Map(estado.leads.map((l) => [l.id, l.status as string]));
  const cfg = cfgDeRegras(estado.automacoes);
  for (const l of estado.leads) mudou += automatizar(l, agora, cfg);
  { const s = alinharCardsELeads(estado, agora); mudou += s.leads + s.cards; } // card e lead sempre dizendo a mesma coisa
  mudou += atribuirResponsaveis(estado); // responsável = quem movimentou o lead primeiro
  const log = [...logDoGuia(antes, estado.leads, estado.automacoes, agora), ...rodarRegras(estado.leads, estado.automacoes, agora)];
  if (log.length) { estado.logAuto = [...log.reverse(), ...estado.logAuto].slice(0, 300); mudou += log.length; }
  if (mudou) salvar();
  return mudou;
}
// Na Vercel não há relógio por instância: a instância parada guarda uma cópia velha e, ao mexer nela, gravava por cima do que a equipe fez.
// Lá a automação roda nas chamadas (que releem o banco antes) e no cron.
if (!process.env.VERCEL) setInterval(() => { try { automatizarTodos(new Date()); } catch (e) { console.error('[crm] automação falhou:', (e as Error).message); } }, 10 * 60_000).unref();

const resumoDoLead = (l: Lead, agora: Date) => {
  const { eventos, ...resto } = l;
  const ultimo = eventos[eventos.length - 1];
  const contatos = eventos.filter((e) => e.tipo === 'contato');
  return { ...resto, v: vistaDoLead(l, agora), nContatos: contatos.length, ultimoContato: contatos.at(-1)?.quando, ultimo: ultimo ? { quando: ultimo.quando, texto: ultimo.texto, tipo: ultimo.tipo } : undefined };
};

/** Só administrador: mede o Supabase a partir do servidor (na Vercel mostra tempo, tamanho e o motivo real de cada falha). */
router.get('/banco/diagnostico', exigirAdmin, (_req, res, next) => {
  diagnosticarSupabase(TABELAS_CRM).then((d) => res.json({ ...d, bancoIndisponivel: bancoFora(), ultimoErro: erroDoBanco() })).catch(next);
});

/** Só administrador, SÓ LEITURA: agenda do Clinilink do período cruzada com leads e cards do CRM (auditoria de conversões, 11/12/2026). */
router.get('/auditoria/clinilink', exigirAdmin, (req, res, next) => {
  const de = String(req.query.de ?? ''), ate = String(req.query.ate ?? de);
  const dia = /^\d{4}-\d{2}-\d{2}$/;
  if (!dia.test(de) || !dia.test(ate) || ate < de || Date.parse(ate) - Date.parse(de) > 31 * 86_400_000) return res.status(400).json({ erro: 'periodo', mensagem: 'Use de e ate no formato AAAA-MM-DD, com até 31 dias.' });
  auditarAgendaClinilink(de, ate).then((r) => res.json(r))
    .catch((e) => (e instanceof ClinilinkError ? res.status(502).json({ erro: 'clinilink', mensagem: e.message }) : next(e)));
});

router.get('/estado', (_req, res) => {
  const agora = new Date();
  if (leadsDosOrcamentos(estado, agora).criados + leadsDosNoShow(estado, agora).criados) salvar(); // orçamentos e faltas do Clinilink ainda sem lead (inclusive os que já estavam nos funis)
  automatizarTodos(agora);
  const leads = estado.leads.map((l) => resumoDoLead(l, agora));
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(leads.map((l) => [l.id, l.v]));
  const contagens: Record<string, number> = {};
  for (const l of leads) if (l.fonte !== 'noshow') contagens[l.v.item] = (contagens[l.v.item] ?? 0) + 1; // lead de no-show não entra nas contagens do Fluxo de Orçamentos
  res.json({
    agora: agora.toISOString(), hoje: hojeDe(agora), atendentes: responsaveis(estado.atendentes), armazenamento: infoArmazenamento(),
    leads, tarefas, contagens, resumo: resumo(estado.leads, agora), analise: analisarHoje(estado.leads, agora, tarefas, vistas),
  });
});

/** CRM v2 (tela nova, branch feat/crm-novo-layout): os mesmos leads do /estado, no formato do motor de métricas do protótipo. */
router.get('/v2/dados', (req, res) => {
  const agora = new Date();
  if (leadsDosOrcamentos(estado, agora).criados + leadsDosNoShow(estado, agora).criados) salvar();
  automatizarTodos(agora);
  const s = req.sessao;
  const t2 = Date.now(); const d = dadosV2(estado, agora, s ? { nome: s.nome, perfil: s.perfil } : null); const t3 = Date.now(); const corpo = JSON.stringify(d);
  const [a0, a1, a2] = (req as unknown as { tempos?: number[] }).tempos ?? [t2, t2, t2];
  // de onde vem a demora da tela (medido em produção): pronto, releitura do banco, automações, montagem dos dados, JSON
  res.set('Server-Timing', `pronto;dur=${a1 - a0}, banco;dur=${a2 - a1}, auto;dur=${t2 - a2}, dados;dur=${t3 - t2}, json;dur=${Date.now() - t3}`);
  res.set('X-Tamanho', String(Buffer.byteLength(corpo))); // tamanho sem compressão: a tela de abertura mostra o % real do download
  res.set('Cache-Control', 'no-store').type('application/json').send(corpo);
});

router.get('/analise', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const agora = new Date();
  automatizarTodos(agora);
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  res.json(analisarTempo(estado.leads, agora, periodo, tarefas, vistas));
});

/** Visão executiva (receita, previsão, alertas, fila de decisão, no-show, envelhecimento, unidades...) */
router.get('/executivo', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const unidade = typeof req.query.unidade === 'string' && req.query.unidade ? req.query.unidade : null;
  const agora = new Date();
  automatizarTodos(agora);
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  res.json(analisarExecutivo(estado.leads, agora, periodo, unidade, tarefas, vistas, estado.pipelines));
});

/** Meu Report: performance individual de um responsável, pronta para a diretoria */
/** Tudo sobre uma pessoa no período (modal de Atividade por login): Meu Report + convertidos, carteira lead a lead e atividade movimento a movimento */
router.get('/pessoa', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const nome = typeof req.query.nome === 'string' && req.query.nome ? req.query.nome : 'Sem responsável';
  const agora = new Date();
  automatizarTodos(agora);
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  res.json(detalhePessoa(estado.leads, agora, periodo, nome, tarefas, vistas, estado.pipelines));
});

/** Time: todos os vendedores lado a lado (performance, volume, vendas e atendimento ao longo do tempo) */
router.get('/time', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const agora = new Date();
  automatizarTodos(agora);
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  res.json(analisarTime(estado.leads, agora, periodo, tarefas, vistas, estado.pipelines));
});

router.get('/meu-report', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const nome = typeof req.query.nome === 'string' && req.query.nome ? req.query.nome : 'Sem responsável';
  const agora = new Date();
  automatizarTodos(agora);
  const tarefas = tarefasDoDia(estado.leads, agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  res.json(meuReport(estado.leads, agora, periodo, nome, tarefas, vistas, estado.pipelines));
});

/** Automações do pipeline: ver, criar, editar, simular e executar */
const dadosAutomacoes = (agora: Date) => ({
  regras: estado.automacoes.map((r) => ({ ...r, pendentes: r.builtin || !r.ativa ? null : simular(estado.leads, r, agora).total })),
  log: estado.logAuto.slice(0, 80), modelos: MODELOS, motivos: MOTIVOS_DESCARTE,
  atendentes: responsaveis(estado.atendentes), unidades: [...new Set(estado.leads.map((l) => l.unidade).filter(Boolean))].sort(),
});
router.get('/automacoes', (_req, res) => { const agora = new Date(); automatizarTodos(agora); res.json(dadosAutomacoes(agora)); });
router.post('/automacoes/simular', (req, res) => {
  const base = validarRegra({ nome: 'simulação', ...(req.body ?? {}) });
  const r: Regra = { id: '__sim', criadaEm: '', execucoes: 0, ...base };
  res.json(simular(estado.leads, r, new Date()));
});
router.post('/automacoes/executar', (_req, res) => { const n = automatizarTodos(new Date()); res.json({ alteracoes: n, ...dadosAutomacoes(new Date()) }); });
router.post('/automacoes', (req, res) => {
  const base = validarRegra(req.body);
  if (estado.automacoes.filter((r) => !r.builtin).length >= 40) throw new RegraError('limite', 'Limite de 40 automações criadas.');
  const r: Regra = { id: Math.random().toString(36).slice(2, 10), criadaEm: new Date().toISOString(), execucoes: 0, ...base };
  estado.automacoes.push(r); salvar(); res.status(201).json(r);
});
router.put('/automacoes/:id', (req, res) => {
  const r = estado.automacoes.find((x) => x.id === req.params.id);
  if (!r) { res.status(404).json({ erro: 'automacao', mensagem: 'Automação não encontrada.' }); return; }
  Object.assign(r, validarRegra(req.body, r)); salvar(); res.json(r);
});
router.post('/automacoes/:id/restaurar', (req, res) => {
  const i = estado.automacoes.findIndex((x) => x.id === req.params.id && x.builtin);
  if (i < 0) { res.status(404).json({ erro: 'automacao', mensagem: 'Só as automações do guia podem ser restauradas.' }); return; }
  const padrao = regrasPadrao(new Date()).find((p) => p.id === req.params.id)!;
  estado.automacoes[i] = { ...padrao, execucoes: estado.automacoes[i].execucoes, ultima: estado.automacoes[i].ultima, criadaEm: estado.automacoes[i].criadaEm };
  salvar(); res.json(estado.automacoes[i]);
});
router.delete('/automacoes/:id', (req, res) => {
  const r = estado.automacoes.find((x) => x.id === req.params.id);
  if (!r) { res.status(404).json({ erro: 'automacao', mensagem: 'Automação não encontrada.' }); return; }
  if (r.builtin) throw new RegraError('guia', 'As automações do guia não podem ser excluídas; desligue se não quiser usar.');
  estado.automacoes = estado.automacoes.filter((x) => x.id !== r.id); salvar(); res.json({ ok: true });
});

router.use('/pipelines', pipelines);

/** Fluxo do No-show: quantos cards há em cada etapa agora (números do mapa) e quem são */
router.get('/noshow', (_req, res) => { res.json(dadosNoShow(estado.pipelines, new Date())); });

/** Análise de uma etapa do fluxo (modal do card clicado) */
router.get('/etapa/:id', (req, res) => {
  const periodo = janelaDaQuery(req.query, new Date());
  const agora = new Date();
  if (req.params.id.startsWith('ns-')) { // etapas do fluxo do No-show: vêm dos cards do funil
    const n = analisarNoShow(estado.pipelines, agora, req.params.id, periodo);
    if (!n) { res.status(404).json({ erro: 'etapa', mensagem: 'Etapa desconhecida ou funil No-show não encontrado.' }); return; }
    res.json(n); return;
  }
  automatizarTodos(agora);
  const vistas = new Map(estado.leads.map((l) => [l.id, vistaDoLead(l, agora)]));
  const r = analisarEtapa(estado.leads, agora, req.params.id, periodo, vistas);
  if (!r) { res.status(404).json({ erro: 'etapa', mensagem: 'Etapa desconhecida.' }); return; }
  res.json(r);
});

/** Agente flutuante: alertas proativos e perguntas em linguagem natural */
router.get('/agente/alertas', (req, res) => {
  const agora = new Date();
  automatizarTodos(agora);
  const eu = typeof req.query.eu === 'string' ? req.query.eu.slice(0, 60) : '';
  // alertas disparados hoje por automações criadas pela equipe
  const hoje = hojeDe(agora);
  const porRegra = new Map<string, { nome: string; ids: string[]; textos: string[] }>();
  for (const g of estado.logAuto) {
    if (!g.alerta || hojeDe(new Date(g.quando)) !== hoje) continue;
    const x = porRegra.get(g.regraId) ?? { nome: g.regraNome, ids: [], textos: [] };
    x.ids.push(g.leadId); x.textos.push(g.resumo.replace(/^.*?(?:alerta|mensagem pronta): /, '')); porRegra.set(g.regraId, x);
  }
  const deAutomacao = [...porRegra].map(([id, x]) => ({ id: `auto:${id}:${hoje}:${x.ids.length}`, nivel: 'atencao' as const, titulo: `Automação: ${x.nome}`, texto: x.textos[0] + (x.ids.length > 1 ? ` (+${x.ids.length - 1} ${x.ids.length === 2 ? 'lead' : 'leads'})` : ''), leadIds: x.ids, aba: 'funil' }));
  // cards dos funis do Clinilink que estouraram a cadência da coluna (o guia por cima do pipeline)
  const deFunis = estado.pipelines.funis.filter((f) => !f.oculto).flatMap((f) => {
    const fora = cardsVisiveis(f, estado.pipelines.atribuicoes).filter((a) => cardAtrasado(a, f, agora));
    if (!fora.length) return [];
    const valor = fora.reduce((s, a) => s + valorDoCard(a, estado.pipelines.extras[a.cardId]), 0);
    return [{ id: `cadencia:${f.id}:${hoje}:${fora.length}`, nivel: (fora.length >= 20 ? 'risco' : 'atencao') as 'risco' | 'atencao', titulo: `${fora.length} cards fora da cadência em ${f.nome}`, texto: `${Math.round(valor).toLocaleString('pt-BR')} em orçamentos esperam ação além do prazo da coluna.`, leadIds: [] as string[], aba: 'pipelines' }];
  });
  res.json({ ia: agenteComIA(), alertas: [...alertasDoAgente(estado.leads, agora, eu), ...deFunis, ...deAutomacao] });
});
router.post('/agente', async (req, res) => {
  const b = (req.body ?? {}) as { pergunta?: unknown; eu?: unknown; historico?: unknown };
  const pergunta = typeof b.pergunta === 'string' ? b.pergunta.slice(0, 500) : '';
  const eu = typeof b.eu === 'string' ? b.eu.slice(0, 60) : '';
  const historico = (Array.isArray(b.historico) ? b.historico : []).slice(-8)
    .filter((m): m is { papel: 'user' | 'agent'; texto: string } => !!m && typeof m === 'object' && (m.papel === 'user' || m.papel === 'agent') && typeof m.texto === 'string');
  const agora = new Date();
  automatizarTodos(agora);
  res.json(await responderAgente(estado.leads, agora, pergunta, eu, historico));
});

/**
 * Chat do Agente Clinex COM controle do sistema (texto e voz). O Claude usa ferramentas; o que muda dados vira um cartão e só roda
 * quando a pessoa confirma (POST /agente/executar). Permissões por perfil conferidas no servidor (src/crm/agente-chat.ts).
 */
const ctxAgente = (req: Request) => ({ estado, agora: new Date(), sessao: req.sessao, salvar });
const falhaAgente = (res: Response, e: unknown, next: (e?: unknown) => void) => {
  if (e instanceof ErroAgente) return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message });
  if (e && typeof e === 'object' && 'status' in e && typeof (e as { status: unknown }).status === 'number') return void res.status(502).json({ erro: 'ia', mensagem: 'Não consegui falar com a IA agora. Tente de novo em instantes.' });
  next(e);
};
router.get('/agente/chat', (req, res) => {
  res.json({ ia: agenteComIA(), perfil: PERFIL_ROTULO[req.sessao?.perfil ?? ''] ?? '', permissoes: [...permissoesDe(req.sessao)].map((id) => ({ id, rotulo: ROTULO_PERMISSAO[id] })), voz: vozDisponivel() });
});
router.post('/agente/chat', async (req, res, next) => {
  const b = (req.body ?? {}) as { pergunta?: unknown; historico?: unknown; voz?: unknown };
  const pergunta = typeof b.pergunta === 'string' ? b.pergunta.trim().slice(0, 1500) : '';
  if (!pergunta) return void res.status(400).json({ erro: 'dados', mensagem: 'Escreva ou fale alguma coisa.' });
  const historico = (Array.isArray(b.historico) ? b.historico : []).slice(-10).filter((m): m is { papel: 'user' | 'agent'; texto: string } => !!m && typeof m === 'object' && (m.papel === 'user' || m.papel === 'agent') && typeof m.texto === 'string');
  const c = ctxAgente(req);
  try {
    automatizarTodos(c.agora);
    if (!agenteComIA()) { // sem a chave do Claude: o agente de regras (só consulta)
      const r = await responderAgente(estado.leads, c.agora, pergunta, req.sessao?.master ? '' : req.sessao?.nome ?? '', historico);
      const out: RespostaChat = { texto: r.texto, acoes: [], artefatos: [], itens: (r.itens ?? []).map((i) => ({ leadId: i.leadId, titulo: i.titulo, sub: i.sub })), navegar: null, fonte: 'regras', sugestoes: r.sugestoes };
      return void res.json(out);
    }
    res.json(await conversar(c, pergunta, historico, { voz: b.voz === true }));
  } catch (e) { falhaAgente(res, e, next); }
});
router.post('/agente/executar', async (req, res, next) => {
  const b = (req.body ?? {}) as { ferramenta?: unknown; args?: unknown };
  try {
    const r = await executarAcao(ctxAgente(req), String(b.ferramenta ?? ''), (b.args && typeof b.args === 'object' ? b.args : {}) as Record<string, unknown>);
    res.json({ ok: true, ...r });
  } catch (e) { falhaAgente(res, e, next); }
});
router.post('/agente/voz/transcrever', raw({ type: () => true, limit: '5mb' }), async (req, res, next) => {
  try { res.json({ texto: await transcrever(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), String(req.headers['content-type'] ?? '')) }); } catch (e) { falhaAgente(res, e, next); }
});
router.post('/agente/voz/falar', async (req, res, next) => {
  try { const audio = await falar(String((req.body ?? {}).texto ?? '')); res.setHeader('Cache-Control', 'no-store'); res.type('audio/mpeg').send(audio); } catch (e) { falhaAgente(res, e, next); }
});

/** Conferência Pipelines × Fluxo: onde os números diferem, por quê, e alinhar os cards ao Fluxo. */
router.get('/conferencia', (_req, res) => { const agora = new Date(); automatizarTodos(agora); res.json(conferir(estado, agora)); });
router.post('/conferencia/alinhar', (req, res) => {
  if (!permissoesDe(req.sessao).has('alterar_leads')) return void res.status(403).json({ erro: 'permissao', mensagem: 'Sem permissão: o seu perfil não pode mover cards.' });
  const agora = new Date(); automatizarTodos(agora);
  const so = typeof req.body?.leadId === 'string' ? req.body.leadId : undefined; // sem leadId = todos os alinháveis
  const r = alinharCardsAoFluxo(estado, agora, 'Conferência (Fluxo)', so);
  if (r.movidos) salvar();
  res.json({ ...r, conferencia: conferir(estado, agora) });
});

router.get('/leads/:id', (req, res) => {
  const l = achar(req.params.id);
  if (!l) return res.status(404).json({ erro: 'nao_encontrado', mensagem: 'Lead não encontrado.' });
  res.json({ ...l, v: vistaDoLead(l, new Date()), card: cardDoLead(l) });
});

/** Dados do card do Pipelines que originou o lead (o mesmo conteúdo da aba Resumo do card), ou null se o lead não veio de um card. */
function cardDoLead(l: Lead) {
  if (!l.cardId) return null;
  const a = estado.pipelines.atribuicoes.find((x) => x.cardId === l.cardId);
  if (!a) return null;
  const f = estado.pipelines.funis.find((x) => x.id === a.funilId);
  const x = estado.pipelines.extras[a.cardId];
  return {
    cardId: a.cardId, funil: f?.nome ?? '', etapa: f ? (etapaHist(f, a.stageId)?.label ?? '') : '', caso: a.caseStatus,
    snap: a.ultimoSnapshot, valorOrigem: a.originSnapshot.valor, valorNegociado: x?.valorNegociado ?? null, responsavel: x?.responsavel ?? null,
    // o mesmo histórico de colunas da aba Histórico do card (para mostrar no painel do lead)
    stages: f?.stages ?? [], removidas: f?.removidas ?? [], historico: a.historico.map((m) => ({ ...m, stageId: m.stageId ?? m.para })),
  };
}

router.post('/leads', (req, res) => {
  const b = (req.body ?? {}) as NovoLead & { forcar?: boolean };
  const agora = new Date();
  const lead = criarLead(b, agora);
  const dup = estado.leads.find((x) => soDigitos(x.telefone) === lead.telefone && x.status !== 'convertido_ativo' && x.status !== 'convertido_organico' && x.status !== 'descarte');
  if (dup && !b.forcar) return res.status(409).json({ erro: 'duplicado', mensagem: `Já existe um lead ativo com este telefone: ${dup.nome}.`, id: dup.id });
  estado.leads.unshift(lead);
  salvar();
  res.status(201).json({ ...lead, v: vistaDoLead(lead, agora) });
});

router.post('/leads/importar', (req, res) => {
  const linhas = Array.isArray(req.body?.linhas) ? (req.body.linhas as NovoLead[]) : [];
  const atendente = typeof req.body?.atendente === 'string' ? req.body.atendente : undefined;
  const agora = new Date();
  const criados: string[] = [];
  const ignorados: { linha: number; motivo: string }[] = [];
  const telefones = new Set(estado.leads.filter((l) => l.status !== 'convertido_ativo' && l.status !== 'convertido_organico' && l.status !== 'descarte').map((l) => soDigitos(l.telefone)));
  linhas.slice(0, 2000).forEach((n, i) => {
    try {
      const lead = criarLead({ ...n, atendente: n.atendente || atendente }, agora);
      if (telefones.has(lead.telefone)) throw new RegraError('duplicado', 'Telefone já cadastrado em um lead ativo.');
      telefones.add(lead.telefone);
      estado.leads.unshift(lead);
      criados.push(lead.id);
    } catch (e) { ignorados.push({ linha: i + 1, motivo: (e as Error).message }); }
  });
  if (criados.length) salvar();
  res.json({ criados: criados.length, ignorados });
});

router.post('/leads/:id/acao', (req, res) => {
  const l = achar(req.params.id);
  if (!l) return res.status(404).json({ erro: 'nao_encontrado', mensagem: 'Lead não encontrado.' });
  const agora = new Date();
  const acao = req.body as Acao;
  if (!acao || typeof acao.tipo !== 'string') return res.status(400).json({ erro: 'dados', mensagem: 'Ação inválida.' });
  aplicar(l, acao, agora);
  automatizar(l, agora);
  atribuirResponsaveis(estado); // quem movimenta primeiro vira o responsável (se o lead ainda não tem)
  alinharCardsELeads(estado, agora); // o card do Pipelines vai junto já nesta gravação, não só na próxima leitura
  salvar();
  // v2: o lead pronto para a tela nova trocar na hora (sem recarregar tudo e sem depender de qual instância responde a releitura)
  res.json({ ...l, v: vistaDoLead(l, agora), v2: umLeadV2(estado, l, agora) });
});

router.put('/atendentes', (req, res) => {
  const lista: unknown = req.body?.lista;
  if (!Array.isArray(lista)) return res.status(400).json({ erro: 'dados', mensagem: 'Lista inválida.' });
  estado.atendentes = [...new Set(lista.map((x) => String(x).trim()).filter(Boolean))].slice(0, 30);
  salvar();
  res.json({ atendentes: estado.atendentes });
});

router.post('/exemplos', (_req, res) => {
  const agora = new Date();
  const novos = gerarExemplos(agora);
  estado.leads.unshift(...novos);
  const nomes = ['Amanda', 'Bruno', 'Carla'];
  estado.atendentes = [...new Set([...estado.atendentes, ...nomes])];
  salvar();
  res.json({ criados: novos.length });
});

router.delete('/exemplos', (_req, res) => {
  const antes = estado.leads.length;
  estado.leads = estado.leads.filter((l) => !l.demo);
  salvar();
  res.json({ removidos: antes - estado.leads.length });
});

/** Modelos de WhatsApp e o estado das travas; com ?lead=<id> já vêm as variáveis preenchidas com os dados do lead. */
router.get('/whatsapp/modelos', (req, res) => {
  const agora = new Date();
  const l = typeof req.query.lead === 'string' ? achar(req.query.lead) : undefined;
  res.json({ status: statusDisparo(estado, agora), modelos: l ? modelosParaLead(estado, l) : MODELOS_WA.map((m) => ({ id: m.id, idioma: m.idioma, titulo: m.titulo, variaveis: m.variaveis.map((v) => ({ id: v.id, rotulo: v.rotulo, valor: '' })) })) });
});

router.post('/leads/:id/whatsapp', (req, res, next) => {
  const l = achar(req.params.id);
  if (!l) return void res.status(404).json({ erro: 'nao_encontrado', mensagem: 'Lead não encontrado.' });
  const b = (req.body ?? {}) as { modelo?: string; parametros?: unknown; passo?: string; msg?: number };
  const agora = new Date();
  enviarModelo(estado, l, { modelo: String(b.modelo ?? ''), parametros: b.parametros, passo: b.passo, msg: typeof b.msg === 'number' ? b.msg : undefined, atendente: req.sessao?.nome }, agora)
    .then((r) => { salvar(); res.json({ ...r.lead, v: vistaDoLead(r.lead, agora), mensagemId: r.mensagemId }); })
    .catch((e) => { if (e instanceof DisparoError) return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message }); next(e); });
});

/** IA de disparo: o que ela está fazendo, a fila de agora e o que os pacientes responderam. */
/** IA Performance: resultados da IA de disparo (conversão, agendamentos, recuperações, por etapa, no tempo). Leitura apenas. */
router.get('/disparo-auto/performance', (req, res) => { const agora = new Date(); res.json(analisarIAPerformance(estado.leads, estado.pipelines, agora, janelaDaQuery(req.query, agora))); });
router.get('/disparo-auto', (req, res) => { const agora = new Date(); res.json(dadosDisparoAuto(agora, janelaDaQuery(req.query, agora))); });
router.put('/disparo-auto', (req, res) => {
  const modo = String((req.body ?? {}).modo ?? '');
  try { definirModoDisparoAuto(estado, modo as 'desligado', req.sessao?.nome ?? 'painel', new Date()); } catch (e) { if (e instanceof DisparoError) return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message }); throw e; }
  salvar(); res.json({ modo: estado.disparoAuto?.modo });
});
/** IA Manager: o painel de controle da IA (gatilhos, horários, condições, janela, limites, pausas e histórico). */
router.get('/ia-manager', (_req, res) => { res.json(dadosManager(new Date())); });
router.put('/ia-manager', (req, res) => {
  try { salvarConfigAuto(estado, validarConfigAuto((req.body ?? {}).config, configAuto(estado)), req.sessao?.nome ?? 'painel', new Date()); }
  catch (e) { if (e instanceof DisparoError) return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message }); throw e; }
  salvar(); res.json(dadosManager(new Date()));
});
/** Laboratório do Modo Simulação: leads fictícios (guardados à parte, nunca em estado.leads) para ver a IA trabalhando sem tocar em paciente real. */
const lab = (res: import('express').Response, fn: () => unknown) => {
  try { const r = fn(); salvar(); res.json(r); }
  catch (e) { if (e instanceof DisparoError) return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message }); throw e; }
};
const exigeSimulacao = () => { if (modoDisparoAuto(estado) !== 'simulacao') throw new DisparoError('modo', 'Ative o Modo Simulação para usar o laboratório.', 409); };
router.get('/ia-manager/lab', (req, res) => { res.json(resumoLab(estado, instanteDoRelogio(req.query.quando))); });
const exigeIaAlterar = (req: Request) => { if (!permissoesDe(req.sessao).has('ia_alterar')) throw new DisparoError('permissao', 'Sem permissão: só gestor ou administrador libera números de teste.', 403); };
router.post('/ia-manager/lab/leads', (req, res) => lab(res, () => { exigeSimulacao(); const b = req.body ?? {}; const q = instanteDoRelogio(b.quando); if (b.liberar === true) exigeIaAlterar(req); criarLeadLab(estado, b, q, req.sessao?.nome ?? 'painel'); return resumoLab(estado, q); }));
router.post('/ia-manager/lab/numeros', (req, res) => lab(res, () => { exigeIaAlterar(req); const q = instanteDoRelogio((req.body ?? {}).quando); liberarNumeroTeste(estado, (req.body ?? {}).numero, req.sessao?.nome ?? 'painel', new Date()); return resumoLab(estado, q); }));
router.delete('/ia-manager/lab/numeros/:numero', (req, res) => lab(res, () => { exigeIaAlterar(req); if (!bloquearNumeroTeste(estado, req.params.numero, req.sessao?.nome ?? 'painel', new Date())) throw new DisparoError('nao_encontrado', 'Este número não foi liberado por aqui (os do Vercel só saem pelo Vercel).', 404); return resumoLab(estado, instanteDoRelogio(req.query.quando)); }));
router.post('/ia-manager/lab/leads/:id/enviar', async (req, res, next) => {
  try {
    if (!permissoesDe(req.sessao).has('enviar_whatsapp')) throw new DisparoError('permissao', 'Sem permissão: o seu perfil não pode enviar WhatsApp.', 403);
    exigeSimulacao();
    const q = instanteDoRelogio((req.body ?? {}).quando), r = await enviarLeadLab(estado, String(req.params.id), q, req.sessao?.nome ?? 'painel');
    salvar(); res.json({ ...r, lab: resumoLab(estado, q) });
  } catch (e) { if (e instanceof DisparoError) { salvar(); return void res.status(e.status).json({ erro: e.codigo, mensagem: e.message }); } next(e); } // salva também a recusa: ela fica no log do lead
});
router.delete('/ia-manager/lab/leads/:id', (req, res) => lab(res, () => { if (!removerLeadLab(estado, String(req.params.id))) throw new DisparoError('nao_encontrado', 'Lead de teste não encontrado.', 404); return resumoLab(estado, instanteDoRelogio(req.query.quando)); }));
router.delete('/ia-manager/lab', (req, res) => lab(res, () => { limparLab(estado); return resumoLab(estado, instanteDoRelogio(req.query.quando)); }));
router.post('/ia-manager/lab/rodar', (req, res) => lab(res, () => { exigeSimulacao(); const q = instanteDoRelogio((req.body ?? {}).quando); const r = rodarLab(estado, q); return { ...r, lab: resumoLab(estado, q) }; }));
router.post('/disparo-auto/rodar', (_req, res, next) => { rodarAgora().then((r) => res.json(r)).catch(next); });

router.get('/exportar.csv', (_req, res) => {
  const esc = (v: unknown) => { const t = String(v ?? ''); return /[",;\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const cab = ['nome', 'telefone', 'exame', 'valor', 'origem', 'unidade', 'atendente', 'etapa', 'd0', 'motivo_descarte', 'contatos'];
  const linhas = estado.leads.map((l) => [l.nome, l.telefone, l.exame, l.valor, l.origem, l.unidade, l.atendente, l.status, l.d0, l.descarte?.motivo, l.eventos.filter((e) => e.tipo === 'contato').length].map(esc).join(';'));
  res.setHeader('Content-Disposition', 'attachment; filename="leads-clinex.csv"');
  res.type('text/csv; charset=utf-8').send('﻿' + [cab.join(';'), ...linhas].join('\n'));
});

// erros de regra viram 422 com a mensagem pronta para mostrar na tela
router.use((e: unknown, _req: unknown, res: import('express').Response, _next: unknown) => {
  if (e instanceof FunilError) return res.status(422).json({ erro: e.codigo, mensagem: e.message });
  if (e instanceof RegraError) return res.status(422).json({ erro: e.codigo, mensagem: e.message });
  console.error('[crm] erro:', (e as Error).message);
  res.status(500).json({ erro: 'interno', mensagem: 'Erro interno do CRM.' });
});

export default router;
