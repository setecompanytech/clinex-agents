import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { bancoFora, estado, salvar } from '../banco.js';
import { ClinilinkError, clinilinkConfigurado, orcamentos } from '../clinilink.js';
import { exigirAdmin } from '../../lib/painel-auth.js';
import { conferirNoClinilink, converterPeloClinilink, moverConvertidos, POR_CONFERENCIA } from './conferencia-clinilink.js';
import { aplicarAutomacoes, atrasado, diaBRT, diasNaEtapa, diffDia, estrelas, funisPadrao, moverCard, recortar, somaDia, validarAutomacoes, validarConfig, valorExibido, visiveis } from './regras.js';
import { sincronizar, snapDeOrcamento } from './ingestao.js';
import { lancarConversao } from './lancar-conversao.js';
import { aplicarAjuste, planejarAjuste } from './ajustar-conversao.js';
import { reescritaPermitida } from '../persistencia.js';
import { leadsDosOrcamentos } from '../leadsOrcamento.js';
import { tirarOrcamentosDeHoje } from '../orcamentosDeHoje.js';
import { leadsDosNoShow } from '../leadsNoShow.js';
import { alinharCardsELeads, atribuirResponsaveis, valorDoCardNoLead } from '../sincroniaCardLead.js';
import { aplicar, hojeDe, type Lead } from '../motor.js';
import { etapaDe } from './regras.js';
import { itemDaEtapa } from '../conferencia.js';
import { ehEnvio, MODELOS } from '../whatsapp.js';
import { ehCobertura, vinculosPorCard, type Vinculo } from '../mesmo-paciente.js';
import { PASSOS } from '../modelo.js';
import { logMovimentacoes, painelExecutivo, relatorio } from './metricas.js';
import { mapaConversao } from './mapa-conversao.js';
import { placarDoFunil } from './placar.js';
import { janelaDaQuery } from '../periodo.js';
import { FunilError, type Atribuicao, type Dimensao, type Funil } from './tipos.js';
import { listar as listarUsuarios, responsaveis } from '../../lib/usuarios.js';
import { relatorioDiario } from './relatorio-diario.js';
import { montarFunilGeral } from '../../aquisicao/geral.js';
import { comNoShowDoCrm } from '../../aquisicao/noshow-crm.js';
import { supabaseConfigurado } from '../../lib/supabase.js';

/**
 * API dos funis (montada em /painel/crm/api/pipelines). Segue o documento "pipelines-crm-tecnico".
 * Erros de regra viram 422 {erro, mensagem} (tratados no router do CRM).
 */
export const pipelines = Router();
const P = () => estado.pipelines;
const achar = (id: string) => { const f = P().funis.find((x) => x.id === id); if (!f) throw new FunilError('funil', 'Funil não encontrado.'); return f; };
const atrib = (funilId: string, cardId: string) => { const a = P().atribuicoes.find((x) => x.funilId === funilId && x.cardId === cardId); if (!a) throw new FunilError('card', 'Card não encontrado neste funil.'); return a; };
const txt = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

// ------------------------------------------------------------------------------------------------ rotina e automações (servidor)

let sincronizando = false;
export async function rodarSincronizacao(pedido?: unknown) {
  if (sincronizando) throw new FunilError('ocupado', 'Já existe uma sincronização em andamento.');
  sincronizando = true;
  try {
    const agora = new Date();
    const tirados = tirarOrcamentosDeHoje(estado, agora); // pedido de 17/12: orçamento de hoje só entra na rotina da madrugada
    if (tirados.cards) console.log(`[crm] orçamentos de hoje fora do Pipeline até a rotina da madrugada: ${tirados.cards} card(s), ${tirados.leads} lead(s)`);
    const r = await sincronizar(P(), agora, pedido); leadsDosOrcamentos(estado, agora); leadsDosNoShow(estado, agora);
    r.convertidos = await convertidosNaRotina(r);
    alinharCardsELeads(estado, agora); salvar(); return r;
  } finally { sincronizando = false; }
}
/**
 * Pedido de 09/12: a cada sincronização, card de Em aberto que o Clinilink já mostra como convertido vai para CONVERTIDO - ORGANICO
 * (antes da rodada da IA, que assim não manda a 1ª mensagem a quem já fechou). Clinilink lento ou fora não segura a sincronização.
 */
async function convertidosNaRotina(r: { erros: string[] }) {
  try {
    const c = await converterPeloClinilink(estado, new Date(), { prazoMs: 45_000, prazoAgendaMs: 30_000 });
    if (c.atrasou) { r.erros.push('Convertidos: o Clinilink demorou, a conferência fica para a próxima sincronização.'); return undefined; }
    if (c.movidos.length || c.repetidos.length) console.log(`[crm] convertidos no Clinilink: ${c.movidos.length} card(s) para ${c.destino}, ${c.repetidos.length} orçamento(s) repetido(s) deixados para a equipe`);
    return { movidos: c.movidos.length, repetidos: c.repetidos.length };
  } catch (e) { r.erros.push(`Convertidos: ${(e as Error).message}`); return undefined; }
}
export function rodarAutomacoesDosFunis(agora: Date) {
  let n = 0;
  for (const f of P().funis) n += aplicarAutomacoes(f, P().atribuicoes, agora);
  if (n) salvar();
  return n;
}
/** 03:00 de Brasília: roda uma vez por dia (e na subida, se ainda não rodou hoje). Desligue com CRM_ROTINA=false. */
function tique() {
  const agora = new Date();
  try { rodarAutomacoesDosFunis(agora); } catch (e) { console.error('[crm] automações dos funis falharam:', (e as Error).message); }
  const hora = new Date(agora.getTime() - 3 * 3_600_000).getUTCHours();
  if (hora >= 3 && P().rotina.ultimoDia !== diaBRT(agora) && clinilinkConfigurado() && !sincronizando) {
    rodarSincronizacao().then((r) => console.log(`[crm] rotina Clinilink: orçamentos +${r.orcamentos?.criados ?? 0}, no-show +${r.agendamentos?.criados ?? 0}${r.erros.length ? ` (erros: ${r.erros.join(' | ')})` : ''}`)).catch((e) => console.error('[crm] rotina Clinilink falhou:', (e as Error).message));
  }
}
// Na Vercel a rotina é do Cron (/cron/crm): um relógio por instância sincronizava antes de a instância ler o banco.
if (process.env.CRM_ROTINA !== 'false' && !process.env.VERCEL) setInterval(tique, 60_000).unref();

// ------------------------------------------------------------------------------------------------ funis

const resumoFunil = (f: Funil) => {
  const cards = visiveis(f, P().atribuicoes);
  return { ...f, total: cards.length };
};

pipelines.get('/', (_req, res) => {
  // ordem estável (o banco devolve por id): Orçamentos, No-show, Leads e, dentro do tipo, do mais antigo ao mais novo
  const ordemTipo = { orcamento: 0, agendamento: 1, lead: 2 };
  const ordenados = [...P().funis].sort((x, y) => ordemTipo[x.dimensao] - ordemTipo[y.dimensao] || x.criadoEm.localeCompare(y.criadoEm) || x.nome.localeCompare(y.nome));
  res.json({ funis: ordenados.map(resumoFunil), rotina: P().rotina, clinilink: clinilinkConfigurado(), atendentes: responsaveis(estado.atendentes) });
});

pipelines.post('/', (req, res) => {
  const b = req.body ?? {};
  const nome = txt(b.nome, 80); if (!nome) throw new FunilError('config', 'Dê um nome ao funil.');
  const dimensao = b.dimensao as Dimensao; if (!['orcamento', 'agendamento', 'lead'].includes(dimensao)) throw new FunilError('config', 'Escolha a dimensão do funil.');
  const modelo = funisPadrao(new Date()).find((f) => f.dimensao === dimensao)!;
  const stages = validarConfig({ ...modelo, stages: [] }, Array.isArray(b.stages) && b.stages.length ? b.stages : modelo.stages, [], {}).stages;
  const f: Funil = { ...modelo, id: randomUUID(), nome, stages, automacoes: [], oculto: false, criadoEm: new Date().toISOString() };
  P().funis.push(f); salvar(); res.status(201).json(resumoFunil(f));
});

/** Configuração (colunas, automações, filtros). Excluir coluna com cards exige destino; os cards vão por `destinos`. */
pipelines.put('/:id', (req, res) => {
  const f = achar(req.params.id); const b = req.body ?? {};
  const agora = new Date();
  const { stages, mover } = Array.isArray(b.stages) ? validarConfig(f, b.stages, P().atribuicoes, b.destinos ?? {}) : { stages: f.stages, mover: [] as [string, string][] };
  const automacoes = b.automacoes !== undefined ? validarAutomacoes(b.automacoes, stages) : f.automacoes.filter((r) => stages.some((s) => s.id === r.deStageId) && stages.some((s) => s.id === r.paraStageId));
  for (const [de, para] of mover) for (const a of P().atribuicoes) if (a.funilId === f.id && a.stageId === de) moverCard(a, { ...f, stages }, para, agora, { manual: true, por: txt(b.por, 60) || undefined });
  if (b.nome !== undefined) { const n = txt(b.nome, 80); if (!n) throw new FunilError('config', 'O funil precisa de um nome.'); f.nome = n; }
  if (b.oculto !== undefined) f.oculto = !!b.oculto;
  if (b.unidadeId !== undefined) f.unidadeId = txt(b.unidadeId, 60) || null;
  if (Array.isArray(b.valorEstrela)) { const c = b.valorEstrela.map(Number); if (c.length !== 4 || c.some((x: number) => !Number.isFinite(x) || x < 0) || c.some((x: number, i: number) => i && x < c[i - 1])) throw new FunilError('config', 'Estrelas: informe 4 valores crescentes.'); f.valorEstrela = c; }
  const saiu = f.stages.filter((s) => !stages.some((n) => n.id === s.id));
  if (saiu.length) f.removidas = [...(f.removidas ?? []).filter((r) => !saiu.some((s) => s.id === r.id)), ...saiu];
  f.stages = stages; f.automacoes = automacoes;
  salvar(); res.json(resumoFunil(f));
});

// ------------------------------------------------------------------------------------------------ cards

/** Já foi mandada mensagem de WhatsApp para o lead deste card? (pela IA, pelo CRM ou registrada pela equipe). Aparece como a etiqueta "Mensagem enviada" no card. */
export type MensagemDoCard = { n: number; ultima: string; msg?: number; porIA: boolean; peloCrm: boolean; regra: { id: string; rotulo: string } | null; peloOutroOrcamento?: boolean };
/** Qual regra da cadência foi a última mensagem: pelo passo registrado, pelo número da mensagem ou pelo modelo enviado. */
function regraDaMensagem(e: { passo?: string; msg?: number; texto: string }): MensagemDoCard['regra'] {
  const modelo = /modelo (\S+)/.exec(e.texto ?? '')?.[1];
  const msg = e.msg ?? MODELOS.find((m) => m.id === modelo)?.msg;
  const p = PASSOS.find((x) => x.id === e.passo) ?? (msg ? PASSOS.find((x) => x.msg === msg) : undefined);
  return p ? { id: p.id, rotulo: p.rotulo } : null;
}
/** Os contatos registrados no LEAD desse card (WhatsApp enviado por modelo, pela IA ou registrado, ligação) também são contatos do card: aparecem no histórico dele. */
export type ContatoCard = { id: string; cardId: string; data: string; tipo: string; observacao?: string; msg?: number; porIA?: boolean; modelo?: string; para?: string; campos?: { rotulo: string; valor: string }[] };
export function contatosDoLead(cardId: string): ContatoCard[] {
  const l = estado.leads.find((x) => x.cardId === cardId);
  if (!l) return [];
  return l.eventos.filter((e) => e.tipo === 'contato').map((e): ContatoCard => {
    const base: ContatoCard = { id: 'lead-' + e.id, cardId, data: e.quando, tipo: e.canal === 'ligacao' ? 'Ligou' : 'Mandou WhatsApp', ...(e.msg ? { msg: e.msg } : {}), ...(e.auto ? { porIA: true } : {}) };
    const t = String(e.texto ?? '');
    // envio por modelo: "WhatsApp · modelo <id> (<idioma>) para <telefone mascarado> · id <wamid>" + uma linha "Rótulo: valor" por campo
    const m = /^WhatsApp · modelo (\S+)(?: \([^)]*\))?(?: para (\S+))?[^\n]*\n?([\s\S]*)$/.exec(t);
    if (m) {
      const campos = m[3].split('\n').map((x) => { const i = x.indexOf(': '); return i > 0 ? { rotulo: x.slice(0, i).trim(), valor: x.slice(i + 2).trim() } : null; }).filter((x): x is { rotulo: string; valor: string } => !!x && !!x.valor).slice(0, 12);
      return { ...base, modelo: m[1], ...(m[2] ? { para: m[2] } : {}), ...(campos.length ? { campos } : {}) };
    }
    const limpo = t.replace(/\bwamid\.\S+/g, '').replace(/\s*·\s*id\s*$/, '').replace(/\s*·\s*msg\s+[0-9a-f]{24}\b/g, '').trim().slice(0, 300);
    return { ...base, ...(limpo ? { observacao: limpo } : {}) };
  });
}

export function mensagemDoLead(l: Lead | undefined): MensagemDoCard | null {
  if (!l) return null;
  const c = l.eventos.filter((e) => e.tipo === 'contato' && e.canal === 'whatsapp');
  if (!c.length) return null;
  const u = c[c.length - 1];
  return { n: c.length, ultima: u.quando, msg: u.msg, porIA: u.auto === true, peloCrm: ehEnvio(u.texto), regra: regraDaMensagem(u), ...(ehCobertura(u) ? { peloOutroOrcamento: true } : {}) };
}
/**
 * A data que aparece no card ("próximo · 26/11"): quando falar de novo com o paciente. Em Retorno personalizado vale a data do retorno do
 * lead; nas outras, a data de "Próximo contato" do card; sem ela, o follow-up pendente mais próximo. A data do agendamento vai à parte.
 * Nas colunas Agendado e Retorno personalizado o card sem data pede para preencher.
 */
export function proximoDoCard(rotulo: string, lead: Lead | undefined, extras: { proximoContato?: string } | undefined, followups: { data: string; resultado?: string }[], hoje: string) {
  const item = itemDaEtapa(rotulo);
  const retorno = lead?.status === 'negociacao' ? lead.retornoData : undefined;
  const fu = followups.filter((x) => !x.resultado && x.data >= hoje).map((x) => x.data).sort()[0];
  const proximo = item === 'retorno' && retorno ? { data: retorno, origem: 'retorno' as const }
    : extras?.proximoContato ? { data: extras.proximoContato, origem: 'contato' as const }
    : retorno ? { data: retorno, origem: 'retorno' as const }
    : fu ? { data: fu, origem: 'followup' as const } : null;
  return { proximo, agendadoPara: lead?.status === 'agendado' ? lead.agendamento?.data ?? null : null, pedeData: item === 'agendado' || item === 'retorno' };
}
/** Etiqueta "outro serviço" (pedido de 15/12/2026, escoamento do No-show): o paciente faltou num serviço e veio (ou agendou) para OUTRO.
 *  Fica numa linha da observação do card que começa com "[Outro serviço]" (sem coluna nova no banco); apagar a linha tira a etiqueta. */
export function outroServicoDaObs(obs?: string): { rotulo: string; texto: string } | null {
  const linha = (obs ?? '').split(/\r?\n/).find((l) => /^\s*\[outro servi[cç]o\]/i.test(l));
  if (!linha) return null;
  const texto = linha.replace(/^\s*\[outro servi[cç]o\]\s*/i, '').trim();
  return { rotulo: /agendou/i.test(texto) ? 'Agendou outro serviço' : 'Veio para outro serviço', texto };
}
const dto = (a: Atribuicao, f: Funil, agora: Date, leads?: Map<string, Lead>, vinculos?: Map<string, Vinculo[]>) => {
  const x = P().extras[a.cardId];
  const v = valorExibido(a, x);
  return {
    cardId: a.cardId, stageId: a.stageId, enteredAt: a.enteredAt, manual: a.manual, caseStatus: a.caseStatus, diasNaEtapa: diasNaEtapa(a, agora), atrasado: atrasado(a, f, agora),
    snap: a.ultimoSnapshot, valor: v, valorNegociado: x?.valorNegociado ?? null, estrelas: estrelas(v, f.valorEstrela), responsavel: x?.responsavel ?? null, proximoContato: x?.proximoContato ?? null, nMov: a.historico.length - 1,
    mensagem: mensagemDoLead(leads ? leads.get(a.cardId) : estado.leads.find((l) => l.cardId === a.cardId)),
    vinculos: (vinculos ?? vinculosPorCard(estado)).get(a.cardId) ?? [],
    outroServico: outroServicoDaObs(x?.observacoesCrm),
    ...proximoDoCard(etapaDe(f, a.stageId)?.label ?? '', leads ? leads.get(a.cardId) : estado.leads.find((l) => l.cardId === a.cardId), x, P().followups.filter((y) => y.cardId === a.cardId), hojeDe(agora)),
  };
};

pipelines.get('/:id/cards', (req, res) => {
  const f = achar(req.params.id); const agora = new Date();
  { const s = alinharCardsELeads(estado, agora); if (s.leads + s.cards) salvar(); } // as colunas já saem iguais ao Fluxo
  const q = req.query as Record<string, string | undefined>;
  // período pela regra padrão (entrada e colunas finais pelo dia em que o card caiu nelas, colunas de trabalho sempre; ver diaDoPeriodo) ou, com
  // ?data=criacao (opção "Só pela criação"), todas as colunas pela criação do orçamento (ver diaDaCriacao). ?por= e ?modo= de telas antigas são ignorados. Quem busca um paciente quer encontrá-lo: com texto na busca, o período não esconde ninguém
  const periodo = q.q?.trim() ? {} : { de: /^\d{4}-\d{2}-\d{2}$/.test(q.de ?? '') ? q.de : undefined, ate: /^\d{4}-\d{2}-\d{2}$/.test(q.ate ?? '') ? q.ate : undefined };
  let lista = recortar(f, visiveis(f, P().atribuicoes), periodo, q.data === 'criacao' ? 'criacao' : 'padrao');
  if (q.unidade) lista = lista.filter((a) => (a.ultimoSnapshot.unidade ?? '') === q.unidade);
  if (q.responsavel) lista = lista.filter((a) => (P().extras[a.cardId]?.responsavel ?? '') === q.responsavel);
  if (q.q) {
    const t = q.q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    lista = lista.filter((a) => { const s = a.ultimoSnapshot; const x = P().extras[a.cardId]; return [s.paciente, s.contato, s.codigo, s.itens.join(' '), s.observacao, x?.observacoesCrm, String(valorExibido(a, x))].join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(t); });
  }
  const leadsPorCard = new Map(estado.leads.filter((l) => l.cardId).map((l) => [l.cardId as string, l] as const));
  const vinculos = vinculosPorCard(estado); // o mesmo paciente com outro orçamento: etiqueta no card, com o outro card
  const cards = lista.map((a) => dto(a, f, agora, leadsPorCard, vinculos));
  const unidades = [...new Set(visiveis(f, P().atribuicoes).map((a) => a.ultimoSnapshot.unidade).filter(Boolean))].sort();
  const responsaveis = [...new Set(Object.values(P().extras).map((x) => x.responsavel).filter(Boolean))].sort();
  res.json({ funil: resumoFunil(f), cards, unidades, responsaveis, total: visiveis(f, P().atribuicoes).length });
});

pipelines.post('/:id/cards/:cardId/mover', (req, res) => {
  const f = achar(req.params.id); const a = atrib(f.id, req.params.cardId);
  moverCard(a, f, String(req.body?.stageId ?? ''), new Date(), { por: txt(req.body?.por, 60) || undefined, manual: true });
  alinharCardsELeads(estado, new Date()); // o lead desse orçamento acompanha o card
  atribuirResponsaveis(estado); // e o responsável é quem movimentou primeiro
  salvar(); res.json(dto(a, f, new Date()));
});
// Conferência da coluna Em aberto no Clinilink: a leitura não move nada; a aplicação move só os cards pedidos, um a um, para a coluna
// escolhida (quem confere decide o destino), e só se o card ainda estiver em Em aberto. Não manda mensagem a paciente.
pipelines.get('/:id/conferir-clinilink', (req, res, next) => {
  const etapaId = typeof req.query.etapa === 'string' && req.query.etapa ? req.query.etapa : undefined; // outra coluna, só leitura
  conferirNoClinilink(P(), achar(req.params.id), new Date(), { etapaId })
    .then((r) => res.json(r))
    .catch((e) => (e instanceof ClinilinkError ? res.status(502).json({ erro: 'clinilink', mensagem: e.message }) : next(e)));
});
// a mesma regra da sincronização, na hora: convertidos no Clinilink saem de Em aberto para CONVERTIDO - ORGANICO
pipelines.post('/:id/conferir-clinilink/convertidos', (req, res, next) => {
  const f = achar(req.params.id);
  conferirNoClinilink(P(), f, new Date())
    .then((conf) => {
      const agora = new Date(); const r = moverConvertidos(estado, f, conf, agora);
      if (r.movidos.length) { alinharCardsELeads(estado, agora); salvar(); }
      res.json(r);
    })
    .catch((e) => (e instanceof ClinilinkError ? res.status(502).json({ erro: 'clinilink', mensagem: e.message }) : next(e)));
});
pipelines.post('/:id/conferir-clinilink/aplicar', (req, res) => {
  const f = achar(req.params.id); const agora = new Date(); const t = f.stages[0];
  const pedido = (Array.isArray(req.body?.mover) ? req.body.mover : []).slice(0, 500) as { cardId?: unknown; stageId?: unknown }[];
  const movidos: string[] = []; const recusados: { cardId: string; motivo: string }[] = [];
  for (const m of pedido) {
    const cardId = String(m?.cardId ?? '');
    const a = P().atribuicoes.find((x) => x.funilId === f.id && x.cardId === cardId && x.caseStatus !== 'removido');
    if (!a) { recusados.push({ cardId, motivo: 'Card não encontrado neste funil.' }); continue; }
    if (a.stageId !== t.id) { recusados.push({ cardId, motivo: 'O card já saiu de Em aberto.' }); continue; }
    try { if (moverCard(a, f, String(m?.stageId ?? ''), agora, { por: POR_CONFERENCIA, manual: false })) movidos.push(cardId); } catch (e) { recusados.push({ cardId, motivo: (e as Error).message }); }
  }
  if (movidos.length) { alinharCardsELeads(estado, agora); salvar(); } // o lead de cada orçamento acompanha o card
  res.json({ movidos: movidos.length, cardIds: movidos, recusados });
});
pipelines.post('/:id/cards/:cardId/remover', (req, res) => {
  const f = achar(req.params.id); const a = atrib(f.id, req.params.cardId);
  a.caseStatus = 'removido'; a.historico.push({ stageId: a.stageId, em: new Date().toISOString(), manual: true, por: txt(req.body?.por, 60) || undefined });
  salvar(); res.json({ ok: true });
});
/** A tela só cria cards no funil de leads; Orçamento e No-show só recebem cards pela rotina. */
pipelines.post('/:id/cards', (req, res) => {
  const f = achar(req.params.id);
  if (f.dimensao !== 'lead') throw new FunilError('rotina', 'Neste funil os cards só chegam pela rotina diária do Clinilink.');
  const b = req.body ?? {}; const paciente = txt(b.paciente, 120); if (!paciente) throw new FunilError('dados', 'Informe o nome.');
  const agora = new Date(); const valor = Number(b.valor ?? 0);
  const snap = { id: randomUUID(), paciente, contato: txt(b.contato, 30) || undefined, valor: Number.isFinite(valor) && valor >= 0 ? valor : 0, itens: Array.isArray(b.itens) ? b.itens.map((i: unknown) => txt(i, 80)).filter(Boolean) : [], criadoEm: agora.toISOString(), unidade: txt(b.unidade, 60) || undefined, status: 'novo_lead', observacao: txt(b.observacao, 500) || undefined };
  const a: Atribuicao = { funilId: f.id, cardId: snap.id, stageId: f.stages[0].id, enteredAt: agora.toISOString(), manual: true, historico: [{ stageId: f.stages[0].id, em: agora.toISOString(), manual: true, por: txt(b.por, 60) || undefined }], originSnapshot: snap, ultimoSnapshot: snap, originStatus: snap.status, caseStatus: 'aberto' };
  P().atribuicoes.push(a); salvar(); res.status(201).json(dto(a, f, agora));
});

// ------------------------------------------------------------------------------------------------ detalhe do card (extras, follow-ups, contatos)

pipelines.get('/card/:cardId', (req, res) => {
  const id = req.params.cardId;
  const atribs = P().atribuicoes.filter((a) => a.cardId === id);
  if (!atribs.length) throw new FunilError('card', 'Card não encontrado.');
  const agora = new Date();
  res.json({
    atribuicoes: atribs.map((a) => { const f = P().funis.find((x) => x.id === a.funilId)!; return { funilId: f.id, funil: f.nome, stages: f.stages, removidas: f.removidas ?? [], ...dto(a, f, agora), historico: a.historico.map((m) => ({ ...m, stageId: m.stageId ?? m.para })), originSnapshot: a.originSnapshot }; }),
    leadId: estado.leads.find((l) => l.cardId === id)?.id ?? null,
    extras: P().extras[id] ?? {}, followups: P().followups.filter((x) => x.cardId === id).sort((a, b) => (b.data + (b.hora ?? '')).localeCompare(a.data + (a.hora ?? ''))),
    contatos: [...P().contatos.filter((x) => x.cardId === id), ...contatosDoLead(id)].sort((a, b) => b.data.localeCompare(a.data)),
  });
});

pipelines.put('/extras/:cardId', (req, res) => {
  const id = req.params.cardId; if (!P().atribuicoes.some((a) => a.cardId === id)) throw new FunilError('card', 'Card não encontrado.');
  const b = req.body ?? {}; const x = P().extras[id] ?? {}; const por = txt(b.por, 60) || undefined; const agora = new Date().toISOString();
  if (b.responsavel !== undefined) x.responsavel = txt(b.responsavel, 60) || undefined;
  if (b.observacoesCrm !== undefined) x.observacoesCrm = txt(b.observacoesCrm, 2000) || undefined;
  if (b.proximoContato !== undefined) { if (b.proximoContato && !/^\d{4}-\d{2}-\d{2}$/.test(b.proximoContato)) throw new FunilError('dados', 'Data do próximo contato inválida.'); x.proximoContato = b.proximoContato || undefined; }
  if (b.valorNegociado !== undefined) {
    const v = b.valorNegociado === null || b.valorNegociado === '' ? undefined : Number(b.valorNegociado);
    if (v !== undefined && (!Number.isFinite(v) || v < 0)) throw new FunilError('dados', 'Valor negociado inválido.');
    // autor e data só mudam se o valor mudar (zero é válido)
    if (v !== x.valorNegociado) { x.valorNegociado = v; x.valorNegociadoPor = v === undefined ? undefined : por; x.valorNegociadoEm = v === undefined ? undefined : agora; }
  }
  // em Retorno personalizado a data do card é a data do retorno do lead: mudar uma muda a outra (e a tarefa aparece no Hoje no dia)
  if (b.proximoContato) {
    const l = estado.leads.find((y) => y.cardId === id);
    if (l && l.status === 'negociacao' && l.retornoData && l.retornoData !== b.proximoContato) {
      try { aplicar(l, { tipo: 'retorno', data: b.proximoContato, atendente: por }, new Date()); } catch { /* data fora das regras do guia: fica só no card */ }
    }
  }
  P().extras[id] = x;
  // o lead do card passa a ter o mesmo valor (V2, Painel geral e listas usam o do lead): um valor só em todas as telas (enxugamento v4)
  if (b.valorNegociado !== undefined) valorDoCardNoLead(estado, id, por, new Date());
  salvar(); res.json(x);
});

pipelines.post('/followups/:cardId', (req, res) => {
  const b = req.body ?? {}; const cardId = req.params.cardId;
  if (!P().atribuicoes.some((a) => a.cardId === cardId)) throw new FunilError('card', 'Card não encontrado.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.data ?? '')) throw new FunilError('dados', 'Informe a data do follow-up.');
  const descricao = txt(b.descricao, 500); if (!descricao) throw new FunilError('dados', 'Descreva o follow-up.');
  const f = { id: randomUUID(), cardId, data: b.data, hora: txt(b.hora, 5) || undefined, descricao, resultado: txt(b.resultado, 300) || undefined, proximaData: /^\d{4}-\d{2}-\d{2}$/.test(b.proximaData ?? '') ? b.proximaData : undefined };
  P().followups.push(f); salvar(); res.status(201).json(f);
});
pipelines.delete('/followups/:id', (req, res) => { P().followups = P().followups.filter((x) => x.id !== req.params.id); salvar(); res.json({ ok: true }); });

/** Registro de contato. As regras de ouro do guia valem aqui: confirmar a recepção e no máximo 2 tentativas por dia (sem trava de horário para a equipe). */
const TIPOS_CONTATO = ['Mandou WhatsApp', 'Ligou', 'Respondeu', 'Outro'];
pipelines.post('/contatos/:cardId', (req, res) => {
  const b = req.body ?? {}; const cardId = req.params.cardId; const agora = new Date();
  if (!P().atribuicoes.some((a) => a.cardId === cardId)) throw new FunilError('card', 'Card não encontrado.');
  const tipo = TIPOS_CONTATO.includes(b.tipo) ? b.tipo : null; if (!tipo) throw new FunilError('dados', 'Escolha o tipo de contato.');
  if (tipo === 'Mandou WhatsApp' || tipo === 'Ligou') {
    if (b.naoFoiRecepcao !== true) throw new FunilError('recepcao', 'Antes de cada contato: confirme se o paciente já foi à recepção. Se foi, não entre em contato.');
    const hoje = diaBRT(agora);
    const feitos = P().contatos.filter((c) => c.cardId === cardId && (c.tipo === 'Mandou WhatsApp' || c.tipo === 'Ligou') && diaBRT(c.data) === hoje).length;
    if (feitos >= 2) throw new FunilError('tentativas', 'Máximo de 2 tentativas por dia já atingido para este paciente.');
  }
  const c = { id: randomUUID(), cardId, data: agora.toISOString(), tipo, observacao: txt(b.observacao, 500) || undefined };
  P().contatos.push(c); salvar(); res.status(201).json(c);
});

// ------------------------------------------------------------------------------------------------ sincronização, log, relatório e painel

/**
 * Só administrador: lança a conversão de um orçamento que nunca virou card (criado antes de o CRM começar, em 31/10/2026, ou fora da
 * janela da rotina) e foi pago depois. Pedido de 15/12/2026 (caso Lorena: orçada em 25/09, paga em 14/12). Busca o orçamento no
 * Clinilink, em qualquer status, no período informado, pelo código ou pelo nome. Sem aplicar=true só mostra o que encontrou.
 * Quem cria o card e o lead é lancarConversao (convertido ativo por padrão; tipo=organico para orgânico; crédito para `responsavel`).
 */
const semAcento = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
pipelines.post('/importar-orcamento', exigirAdmin, (req, res, next) => {
  (async () => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const DIA = /^\d{4}-\d{2}-\d{2}$/;
    const de = txt(b.de, 10), ate = txt(b.ate, 10) || de;
    if (!DIA.test(de) || !DIA.test(ate) || ate < de || diffDia(de, ate) > 31) throw new FunilError('janela', 'Informe "de" e "ate" (AAAA-MM-DD), com até 31 dias.');
    const codigo = txt(b.codigo, 40), nome = semAcento(txt(b.paciente, 120));
    if (!codigo && !nome) throw new FunilError('dados', 'Informe o código do orçamento ou o nome do paciente.');
    if (!clinilinkConfigurado()) throw new FunilError('clinilink', 'O Clinilink não está configurado neste servidor.');
    const lista = await orcamentos({ dataInicial: de, dataFinal: ate });
    const achados = lista.filter((o) => (codigo ? String(o.codigo ?? '') === codigo : nome.split(' ').every((p) => semAcento(o.paciente?.nome ?? '').includes(p))));
    const resumo = (o: (typeof lista)[number]) => {
      const s = snapDeOrcamento(o); const card = P().atribuicoes.find((a) => a.cardId === s.id);
      return { orcamentoId: s.id, codigo: s.codigo, paciente: s.paciente, criadoEm: s.criadoEm, status: s.status, valor: s.valor, unidade: s.unidade, itens: s.itens, jaTemCard: !!card };
    };
    if (achados.length !== 1 || b.aplicar !== true) {
      return res.json({ aplicado: false, encontrados: achados.map(resumo), mensagem: !achados.length ? 'Nenhum orçamento encontrado nesse período.' : achados.length > 1 ? 'Mais de um orçamento: informe o código.' : 'Confira e mande de novo com aplicar=true.' });
    }
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(txt(b.convertidoEm, 16));
    if (!m) throw new FunilError('dados', 'Informe "convertidoEm" no formato AAAA-MM-DDTHH:MM (horário de Belém).');
    const agora = new Date();
    const { a, f, destino, leadId } = lancarConversao(estado, achados[0], { quando: new Date(`${m[1]}T${m[2]}:${m[3]}:00-03:00`), agora, tipo: b.tipo === 'organico' ? 'organico' : 'ativo', responsavel: txt(b.responsavel, 60) || undefined, quem: req.sessao?.nome ?? 'Acesso mestre' });
    salvar();
    res.status(201).json({ aplicado: true, funil: f.nome, coluna: destino.label, card: dto(a, f, agora), lead: leadId });
  })().catch(next);
});

/**
 * Ajusta a DATA de conversões que já existem (conciliação com os lançamentos do mês, pedido de 15/12/2026). Só administrador.
 * body: { itens: [{ cardId, dia: 'AAAA-MM-DD' }], motivo?, aplicar? }. Tudo ou nada: com qualquer erro, ou sem aplicar=true, só devolve
 * o plano. Aplicado, devolve também o que havia antes de cada card (backup), para poder desfazer.
 */
pipelines.post('/ajustar-conversoes', exigirAdmin, (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const itens = Array.isArray(b.itens) ? (b.itens as Record<string, unknown>[]) : [];
  if (!itens.length || itens.length > 300) throw new FunilError('dados', 'Informe "itens": [{ cardId, dia }] (até 300).');
  const agora = new Date();
  const vistos = new Set<string>();
  const planos: ReturnType<typeof planejarAjuste>[] = [], erros: { cardId: string; erro: string }[] = [];
  for (const it of itens) {
    const cardId = txt(it?.cardId, 60), dia = txt(it?.dia, 10);
    if (vistos.has(cardId)) { erros.push({ cardId, erro: 'Card repetido na lista.' }); continue; }
    vistos.add(cardId);
    try { planos.push(planejarAjuste(estado, cardId, dia, agora)); } catch (e) { erros.push({ cardId, erro: (e as Error).message }); }
  }
  const plano = planos.map(({ ajuste: { antes: _a, ...r } }) => r);
  if (erros.length || b.aplicar !== true) {
    return res.json({ aplicado: false, plano, erros, mensagem: erros.length ? 'Nada foi aplicado: corrija os erros.' : 'Confira e mande de novo com aplicar=true.' });
  }
  const quem = req.sessao?.nome ?? 'Acesso mestre', motivo = txt(b.motivo, 120);
  for (const p of planos) { aplicarAjuste(estado, p, quem, motivo, agora); reescritaPermitida.add(p.ajuste.cardId); }
  salvar();
  res.json({ aplicado: true, plano, backup: planos.map((p) => p.ajuste) });
});

pipelines.post('/sincronizar', (req, res, next) => {
  rodarSincronizacao(req.body)
    .then((r) => { const falhou = r.erros.length > 0 && !r.orcamentos && !r.agendamentos; res.status(falhou ? 502 : 200).json({ ...r, ...(falhou ? { erro: 'clinilink', mensagem: String(r.erros[0]) } : {}), rotina: P().rotina }); })
    .catch(next); // Express 4 não captura rejeição de rota assíncrona
});

const janela = (q: Record<string, unknown>) => {
  const hoje = diaBRT(new Date());
  const ok = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const ate = ok(q.ate) ? q.ate : hoje; const de = ok(q.de) ? q.de : somaDia(ate, -29);
  if (de > ate) throw new FunilError('janela', 'A data inicial é depois da final.');
  if (diffDia(de, ate) > 400) throw new FunilError('janela', 'Período grande demais (máximo 400 dias).');
  return { de, ate };
};
const funisDoPedido = (id: unknown) => (typeof id === 'string' && id ? [achar(id)] : P().funis);

// mapa de conversão: calendário do mês com o que foi convertido em cada dia (tela Pipeline > Mapa de conversão da V2)
pipelines.get('/mapa-conversao/dados', (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  res.json(mapaConversao(P(), q.mes, { funilId: q.funilId || undefined, unidade: q.unidade || undefined, responsavel: q.responsavel || undefined }));
});
pipelines.get('/relatorio/dados', (req, res) => { const { de, ate } = janela(req.query); res.json(relatorio(P(), funisDoPedido(req.query.funilId), de, ate)); });
// Placar do time pelo Kanban de UM pipeline (Painel geral e Pipeline › Visão geral de movimentação): ver placar.ts
pipelines.get('/placar/dados', (req, res) => {
  const { de, ate } = janela(req.query);
  const un = typeof req.query.unidade === 'string' && req.query.unidade ? req.query.unidade : undefined;
  res.json(placarDoFunil(P(), estado.leads, achar(String(req.query.funilId ?? '')), de, ate, un));
});
// Relatórios da V2 (menu Relatórios, pedido de 22/12/2026): relatório diário do CRM (ver relatorio-diario.ts). Equipe = atendentes com o
// CRM liberado + a lista manual; admins entram quando mexeram em card (relatorio-diario: pessoasRecentes).
pipelines.get('/relatorios/diario', (req, res) => {
  // instância que subiu sem conseguir ler o banco fica com o estado padrão (sem cards): melhor pedir para tentar de novo do que mostrar zeros
  if (bancoFora() || !P().atribuicoes.length) return void res.status(503).json({ erro: 'banco', mensagem: 'Os dados do CRM ainda não carregaram neste servidor. Tente de novo em alguns segundos.' });
  const q = req.query as Record<string, string | undefined>;
  const equipe = [...estado.atendentes, ...listarUsuarios().filter((u) => u.ativo && u.perfil !== 'admin' && u.modulos.includes('crm')).map((u) => u.nome)];
  res.json(relatorioDiario(P(), estado.leads, equipe, { dia: q.dia ?? '', unidade: q.unidade, usuario: q.usuario }));
});
// Funil de aquisição do dia (o mesmo cálculo da tela Aquisição de clientes › Funil de aquisição, com o cache do Redis): 4º relatório
pipelines.get('/relatorios/aquisicao', async (req, res) => {
  const hoje = diaBRT(new Date());
  const d = typeof req.query.dia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dia) && req.query.dia <= hoje ? req.query.dia : hoje;
  if (!supabaseConfigurado()) return res.json({ aviso: 'semBanco', dia: d });
  try { res.json({ dia: d, ...(await comNoShowDoCrm(await montarFunilGeral(d, d))) }); }
  catch (e) { console.error('[relatorios] aquisição falhou:', (e as Error).message); res.status(500).json({ erro: 'aquisicao', mensagem: `Não consegui montar o funil de aquisição: ${(e as Error).message}` }); }
});
pipelines.get('/log/dados', (req, res) => { const { de, ate } = janela(req.query); res.json(logMovimentacoes(P(), funisDoPedido(req.query.funilId), de, ate)); });
pipelines.get('/:id/executivo', (req, res) => {
  res.json(painelExecutivo(P(), achar(req.params.id), janelaDaQuery(req.query, new Date()), new Date()));
});

