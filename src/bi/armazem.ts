import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { aoEvento } from '../lib/log.js';
import { sbApagar, sbInserir, sbLer, sbLerEmOrdem, sbVazia, supabaseConfigurado } from '../lib/supabase.js';
import type { Evento } from '../logs/vercel.js';

/**
 * Memória de eventos do BI do Agente Receptivo. Recebe cada evento (já mascarado em src/lib/log.ts).
 *  - Com SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY: grava na tabela `agente_eventos` (funciona também na Vercel,
 *    onde o disco é só leitura) e lê de lá. A memória vira só um cache do banco, atualizado a cada poucos segundos.
 *    BI_ARMAZENAMENTO=arquivo força o modo antigo.
 *  - Sem Supabase: memória + arquivo .data/eventos.jsonl (fora da Vercel).
 * Retenção de 90 dias nos dois modos.
 */
const ARQUIVO = process.env.BI_ARQUIVO || '.data/eventos.jsonl';
const PODE_ARQUIVO = !process.env.VERCEL && process.env.BI_PERSISTIR !== 'false';
/** Se o Supabase não responder na subida (ou faltar tabela), o BI segue no arquivo local: nenhum evento se perde. */
let USA_BANCO = supabaseConfigurado() && process.env.BI_ARMAZENAMENTO !== 'arquivo';
let PERSISTIR = !USA_BANCO && PODE_ARQUIVO;
const RETENCAO_MS = 90 * 24 * 3_600_000;
const MAX_MEMORIA = 120_000;
/**
 * Eventos técnicos (cada chamada ao Clinilink e à Inovstar) são ~94% do volume (uns 20 mil por dia). O BI só precisa deles nas
 * últimas horas (tela de Logs, até 24 h) e quando falham. Antes a memória guardava os 60 mil eventos mais recentes de qualquer tipo,
 * o que cobria só ~2 dias: "7 dias" e "30 dias" do BI mostravam o mesmo número (caso real 04/12/2026: 457 nos dois).
 * Agora: tudo das últimas 24 h + os eventos de negócio (respostas, transferências, erros, falhas...) dos últimos 62 dias
 * (30 dias e o período anterior, para a comparação).
 */
const JANELA_TUDO_MS = 24 * 3_600_000;
const JANELA_BI_MS = 62 * 24 * 3_600_000;
/** Ruído das integrações (clinilink/inovstar com sucesso): só as últimas 2 h entram na subida; depois chega pela atualização. */
const JANELA_RUIDO_MS = 2 * 3_600_000;
const ehRuido = (e: Evento) => (e.evt === 'clinilink' || e.evt === 'inovstar') && (e as { ok?: unknown }).ok !== false;
/** Passou do teto: primeiro tira os técnicos antigos (mais de 24 h); só se ainda passar, corta os mais antigos. */
function podar() {
  if (memoria.length <= MAX_MEMORIA) return;
  const corte = Date.now() - JANELA_TUDO_MS;
  memoria = memoria.filter((e) => !ehRuido(e) || Date.parse(e.t) >= corte);
  if (memoria.length > MAX_MEMORIA) memoria = memoria.slice(-Math.floor(MAX_MEMORIA * 0.9));
}
const TABELA = 'agente_eventos';
const ATUALIZA_A_CADA_MS = 5_000;

let memoria: Evento[] = [];
let fila: Promise<unknown> = Promise.resolve();
let pastaOk = false;
let avisouErro = false;
let erroBanco: string | null = null;
let historicoBI: 'completo' | 'parcial' | null = null;

// ------------------------------------------------------------------------------------------------ modo arquivo

function gravarArquivo(e: Evento) {
  fila = fila
    .then(async () => {
      if (!pastaOk) { await mkdir(dirname(ARQUIVO), { recursive: true }); pastaOk = true; }
      await appendFile(ARQUIVO, JSON.stringify(e) + '\n', 'utf8');
    })
    .catch((err) => {
      if (avisouErro) return;
      avisouErro = true;
      console.error(`[bi] não consegui gravar ${ARQUIVO}: ${(err as Error).message}`);
    });
}

async function lerArquivo(): Promise<Evento[]> {
  const corte = Date.now() - RETENCAO_MS;
  const lidos: Evento[] = [];
  try {
    for (const linha of (await readFile(ARQUIVO, 'utf8')).split('\n')) {
      if (!linha) continue;
      try {
        const e = JSON.parse(linha) as Evento;
        if (e?.evt && Date.parse(e.t) >= corte) lidos.push(e);
      } catch { /* linha cortada por queda de energia */ }
    }
  } catch { /* arquivo ainda não existe */ }
  return lidos;
}

/** Se outro processo acrescentou eventos ao arquivo (ex.: scripts/bi-importar-vercel.ts), traz para a memória sem duplicar. */
let mtimeVisto = 0; let recarregouEm = 0;
async function recarregarSeMudou() {
  if (!PERSISTIR || Date.now() - recarregouEm < ATUALIZA_A_CADA_MS) return;
  recarregouEm = Date.now();
  try {
    const m = (await stat(ARQUIVO)).mtimeMs;
    if (m === mtimeVisto) return;
    mtimeVisto = m;
    const doArquivo = await lerArquivo();
    const vistos = new Set(memoria.map((e) => JSON.stringify(e)));
    const novos = doArquivo.filter((e) => !vistos.has(JSON.stringify(e)));
    if (novos.length) memoria = [...memoria, ...novos].sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(-MAX_MEMORIA);
  } catch { /* arquivo ainda não existe */ }
}

// ------------------------------------------------------------------------------------------------ modo Supabase

const linhaDe = (e: Evento) => ({ t: e.t, evt: e.evt, atendimento: (e as { atendimento?: string }).atendimento ?? null, dados: e });
let pendentes: Evento[] = [];
let enviando = false;
let ultimoT = '';

/** Envia o que acumulou (várias mensagens ao mesmo tempo viram um lote só). Se falhar, tenta de novo no próximo evento. */
function enviar() {
  if (enviando || !pendentes.length) return;
  enviando = true;
  const lote = pendentes.splice(0, 500);
  sbInserir(TABELA, lote.map(linhaDe))
    .then(() => { erroBanco = null; })
    .catch((err) => {
      pendentes = [...lote, ...pendentes].slice(-5000); // devolve ao início da fila, com teto
      erroBanco = (err as Error).message;
      if (!avisouErro) { avisouErro = true; console.error(`[bi] não consegui gravar no Supabase: ${erroBanco}`); }
    })
    .finally(() => { enviando = false; if (pendentes.length && !erroBanco) setTimeout(enviar, 0); });
}

/** Diagnóstico da última carga (linhas/tempo de cada consulta), exposto no cabeçalho X-BI-Carga das rotas do BI. */
export const ultimaCarga: Record<string, string> = { instancia: Math.random().toString(36).slice(2, 8) };
async function carregarDoBanco() {
  const corte = new Date(Date.now() - RETENCAO_MS).toISOString();
  // migração única: tabela vazia e arquivo antigo existente
  if (await sbVazia(TABELA)) {
    const antigos = await lerArquivo();
    if (antigos.length) { await sbInserir(TABELA, antigos.map(linhaDe)); console.log(`[bi] ${antigos.length} eventos do arquivo enviados ao Supabase.`); }
  }
  const agora = Date.now();
  const inicioTudo = new Date(agora - JANELA_TUDO_MS).toISOString();
  const inicioRuido = new Date(agora - JANELA_RUIDO_MS).toISOString();
  // Tudo em paralelo, por chave de tempo (sem offset) e sem o ruído das integrações (clinilink/inovstar com sucesso = ~94% do volume,
  // ~20 mil por dia). O filtro de negócio usa só a coluna `evt` (o `dados->>ok` obrigava o banco a abrir o JSON de cada linha de ruído).
  //  - últimas 24 h: eventos de negócio + falhas das integrações;  - últimas 2 h: também o ruído (saúde das integrações);
  //  - até 62 dias: só eventos de negócio, em fatias de 7 dias (casos reais 05/12/2026: a tela de Conversas levava 1-2 min).
  const INTEGRACOES = 'in.(clinilink,inovstar)';
  const NEGOCIO = { evt: 'not.' + INTEGRACOES };
  const fatias: [string, string][] = [];
  for (let fim = agora - JANELA_TUDO_MS; fim > agora - JANELA_BI_MS; fim -= 7 * 24 * 3_600_000) {
    fatias.push([new Date(Math.max(fim - 7 * 24 * 3_600_000, agora - JANELA_BI_MS)).toISOString(), new Date(fim).toISOString()]);
  }
  type L = { id: number; dados: Evento; t: string };
  const t0 = Date.now();
  const ler = (filtro: Record<string, string>, desde: string, ate?: string, nome = '') => sbLerEmOrdem<L>(TABELA, { filtro, desde, ate, select: 'id,t,dados', max: MAX_MEMORIA })
    .then((r) => { ultimaCarga[nome || desde.slice(5, 10)] = `${r.length}/${Date.now() - t0}ms`; return r; });
  const pNeg = ler(NEGOCIO, inicioTudo, undefined, 'neg24h');
  const pFalhas = ler({ evt: INTEGRACOES, 'dados->>ok': 'eq.false' }, inicioTudo, undefined, 'falhas').catch(() => [] as L[]);
  const pRuido = ler({ evt: INTEGRACOES, or: '(dados->>ok.is.null,dados->>ok.neq.false)' }, inicioRuido, undefined, 'ruido2h').catch(() => [] as L[]);
  let antigos: L[] = [];
  const pAntigos = Promise.all(fatias.map(([de, ate]) => ler(NEGOCIO, de, ate)))
    .then((lidas) => { antigos = lidas.reverse().flat(); historicoBI = 'completo'; })
    .catch(async (err) => {
      // se o filtro falhar, volta ao jeito antigo (os mais recentes de qualquer tipo) para o BI não ficar sem nada
      console.error(`[bi] não consegui ler o histórico filtrado (${(err as Error).message}); usando os eventos mais recentes.`);
      antigos = (await sbLer<L>(TABELA, { filtro: { t: `gte.${corte}` }, ordem: 't.desc', max: MAX_MEMORIA })).filter((l) => l.t < inicioTudo).reverse();
      historicoBI = 'parcial';
    });
  const [neg, falhas, ruido] = await Promise.all([pNeg, pFalhas, pRuido, pAntigos]);
  ultimaCarga.total = `${Date.now() - t0}ms`;
  const recentes = [...neg, ...falhas, ...ruido].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  const linhas = [...antigos, ...recentes];
  memoria = linhas.map((l) => l.dados);
  podar();
  ultimoT = recentes.length ? new Date(recentes[recentes.length - 1].t).toISOString() : inicioTudo;
  sbApagar(TABELA, { t: `lt.${corte}` }).catch(() => { /* limpeza é só higiene */ });
}

let atualizadoEm = 0;
let atualizando: Promise<void> | null = null;
/** Traz os eventos novos do banco (de qualquer instância, inclusive de outras da Vercel). */
function atualizar(): Promise<void> {
  if (Date.now() - atualizadoEm < ATUALIZA_A_CADA_MS) return Promise.resolve();
  if (atualizando) return atualizando;
  atualizando = (async () => {
    try {
      const novos = await sbLer<{ dados: Evento; t: string }>(TABELA, { filtro: { t: `gt.${ultimoT}` }, ordem: 't.asc', max: MAX_MEMORIA });
      if (novos.length) {
        memoria = [...memoria, ...novos.map((l) => l.dados)];
        podar();
        ultimoT = new Date(novos[novos.length - 1].t).toISOString();
      }
      atualizadoEm = Date.now(); erroBanco = null;
    } catch (err) { erroBanco = (err as Error).message; }
    finally { atualizando = null; }
  })();
  return atualizando;
}

// ------------------------------------------------------------------------------------------------ comum

function guardar(e: Record<string, unknown>) {
  if (e.app !== 'amanda' || typeof e.evt !== 'string' || typeof e.t !== 'string') return;
  if (USA_BANCO) { pendentes.push(e as Evento); enviar(); return; } // no banco ele volta pela atualização, sem duplicar
  memoria.push(e as Evento);
  podar();
  if (PERSISTIR) gravarArquivo(e as Evento);
}

/** Na Vercel não há arquivo: se a carga inicial do banco falhar, o BI CONTINUA gravando no banco e tenta carregar de novo depois
 *  (antes ele desistia do banco para sempre naquela instância e os eventos novos se perdiam: caso real 30/11/2026). */
let carregouBanco = false;
let tentouCarregarEm = 0;
async function tentarCarregarBanco() {
  tentouCarregarEm = Date.now();
  await carregarDoBanco(); atualizadoEm = Date.now(); carregouBanco = true; erroBanco = null;
}

async function carregar() {
  if (USA_BANCO) {
    try { await tentarCarregarBanco(); }
    catch (err) {
      erroBanco = (err as Error).message;
      if (!PODE_ARQUIVO) { console.error(`[bi] Supabase lento na subida (${erroBanco}): continuo gravando no banco e tento carregar de novo.`); return; }
      console.error(`[bi] Supabase indisponível (${erroBanco}). Usando o arquivo local.`);
      USA_BANCO = false; PERSISTIR = PODE_ARQUIVO;
      if (PERSISTIR) memoria = [...(await lerArquivo()).slice(-MAX_MEMORIA), ...memoria];
      // eventos que chegaram enquanto o banco ainda estava sendo testado não podem se perder
      for (const e of pendentes.splice(0)) { memoria.push(e); if (PERSISTIR) gravarArquivo(e); }
    }
    return;
  }
  if (!PERSISTIR) return;
  memoria = [...(await lerArquivo()).slice(-MAX_MEMORIA), ...memoria];
}

/** Sob demanda: só quem abre o BI paga a carga (antes TODA instância nova lia até 120 mil eventos na subida, inclusive as que só
 *  atendiam o CRM ou o webhook, e a tela do CRM esperava junto: caso real 05/12/2026). */
let carregado: Promise<void> | null = null;
const garantirCarga = () => (carregado ??= carregar());
/** Começa a carregar em segundo plano (chamado quando alguém abre a V2 ou o BI): a tela de Conversas já encontra tudo pronto. */
export function aquecerBI() { garantirCarga().catch(() => { /* tenta de novo quando a tela pedir */ }); }
aoEvento(guardar);
if (USA_BANCO) setInterval(() => { if (!USA_BANCO) return; sbApagar(TABELA, { t: `lt.${new Date(Date.now() - RETENCAO_MS).toISOString()}` }).catch(() => { /* higiene */ }); }, 24 * 3_600_000).unref();

export async function eventosDaMemoria(desdeMs: number): Promise<Evento[]> {
  await garantirCarga();
  if (USA_BANCO && !carregouBanco && Date.now() - tentouCarregarEm > 30_000) await tentarCarregarBanco().catch((err) => { erroBanco = (err as Error).message; });
  if (USA_BANCO && carregouBanco) await atualizar(); else if (!USA_BANCO) await recarregarSeMudou();
  const base = memoria.filter((e) => Date.parse(e.t) >= desdeMs);
  // eventos ainda a caminho do banco também contam (senão sumiriam por alguns segundos)
  return USA_BANCO ? [...base, ...pendentes.filter((e) => Date.parse(e.t) >= desdeMs)] : base;
}

export const estadoArmazem = () => ({
  persistente: USA_BANCO || PERSISTIR, destino: USA_BANCO ? 'supabase' : PERSISTIR ? 'arquivo' : 'memoria',
  arquivo: PERSISTIR ? ARQUIVO : null, eventosEmMemoria: memoria.length, historicoBI, maisAntigo: memoria[0]?.t ?? null, pendentes: pendentes.length, erro: erroBanco,
});
