import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { waitUntil } from '@vercel/functions';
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
/** Executa no máximo `n` tarefas ao mesmo tempo, na ordem em que foram pedidas. */
function limitar(n: number) {
  let ativas = 0; const espera: (() => void)[] = [];
  return async <T>(tarefa: () => Promise<T>): Promise<T> => {
    if (ativas >= n) await new Promise<void>((r) => espera.push(r));
    ativas++;
    try { return await tarefa(); } finally { ativas--; espera.shift()?.(); }
  };
}
/** Fatias do histórico ainda a caminho (ver carregarDoBanco). */
let fatiasPendentes: { ate: number; p: Promise<void> }[] = [];
/** Fatias ainda não pedidas (mais de 2 dias atrás) ou que falharam: são lidas quando um período que as cobre é pedido; a que
 *  falhou só depois da pausa (`depoisDe`). */
let fatiasAdiadas: { ate: number; depoisDe: number; iniciar: () => void }[] = [];
/**
 * 09/12/2026: cada instância nova lia 62 dias na subida; com várias instâncias novas o banco ficou lento (leituras de 20 a 70 s)
 * e o BI vazio. Depois, com 8 dias, a leitura que falhava era refeita no pedido seguinte (a tela de Conversas pede a cada 30 s),
 * em todas as instâncias, e cada uma ainda repetia 3x por tempo esgotado: o banco lento ficava mais lento, até o funil e a
 * gravação dos eventos passarem do tempo. Agora:
 *  - a subida lê só as últimas 24 h (e as integrações das últimas 2 h), depois 2 dias de histórico;
 *  - o resto vem sob pedido, UMA leitura por vez em cada instância, com prazo de 30 s e sem repetir por tempo;
 *  - leitura que falha espera uma pausa crescente (1, 2, 4... até 15 min) antes de tentar de novo;
 *  - quem pede espera no máximo ESPERA_CARGA_MS: a tela recebe "carregando" e mantém os números que já tinha (nunca zero).
 */
const LER_NA_SUBIDA_MS = 2 * 24 * 3_600_000;
const PAUSA_MIN_MS = 60_000, PAUSA_MAX_MS = 15 * 60_000;
let pausaFatia = PAUSA_MIN_MS;
/** Depois de uma falha, as outras fatias da fila nem chegam ao banco até o fim da pausa (antes cada uma ia e falhava também). */
let historicoPausadoAte = 0;
const EM_PAUSA = new Error('histórico em pausa');
const naFilaHistorico = limitar(1);
const RITMO_BASE = { esperaMs: 20_000, tentativas: 1 };
const RITMO_HISTORICO = { esperaMs: 30_000, tentativas: 1 };
async function carregarDoBanco() {
  // migração única: tabela vazia e arquivo antigo existente (só fora da Vercel existe o arquivo)
  if (PODE_ARQUIVO && await sbVazia(TABELA)) {
    const antigos = await lerArquivo();
    if (antigos.length) { await sbInserir(TABELA, antigos.map(linhaDe)); console.log(`[bi] ${antigos.length} eventos do arquivo enviados ao Supabase.`); }
  }
  const agora = Date.now();
  const inicioTudo = new Date(agora - JANELA_TUDO_MS).toISOString();
  const inicioRuido = new Date(agora - JANELA_RUIDO_MS).toISOString();
  // Por chave de tempo (sem offset) e sem o ruído das integrações (clinilink/inovstar com sucesso = ~94% do volume, ~20 mil por
  // dia). O filtro de negócio usa só a coluna `evt` (filtro dentro do JSON obrigava o banco a abrir cada linha).
  //  - últimas 24 h: eventos de negócio;  - últimas 2 h: todas as chamadas às integrações (saúde e falhas);
  //  - até 62 dias: só eventos de negócio, em fatias, sob pedido.
  const INTEGRACOES = 'in.(clinilink,inovstar)';
  const NEGOCIO = { evt: 'not.' + INTEGRACOES };
  // fatias menores perto de agora: 24-36 h, 36-48 h, de 2 em 2 dias até 8 dias, e de 7 em 7 dias até 62
  const HORA = 3_600_000, DIA = 24 * HORA;
  const marcos = [JANELA_TUDO_MS, 36 * HORA, 2 * DIA, 4 * DIA, 6 * DIA];
  for (let d = 8; d * DIA < JANELA_BI_MS; d += 7) marcos.push(d * DIA);
  marcos.push(JANELA_BI_MS);
  const fatias: [string, string][] = marcos.slice(1).map((m, i) => [new Date(agora - m).toISOString(), new Date(agora - marcos[i]).toISOString()]);
  type L = { id: number; dados: Evento; t: string };
  const t0 = Date.now();
  const ler = (filtro: Record<string, string>, desde: string, ate: string | undefined, nome: string, ritmo: { esperaMs: number; tentativas: number }) =>
    sbLerEmOrdem<L>(TABELA, { filtro, desde, ate, select: 'id,t,dados', max: MAX_MEMORIA, ritmo })
      .then((r) => { ultimaCarga[nome] = `${r.length}/${Date.now() - t0}ms`; return r; });
  const meio = new Date(agora - JANELA_TUDO_MS / 2).toISOString();
  historicoBI = 'parcial';
  const [neg, integ] = await Promise.all([
    Promise.all([ler(NEGOCIO, inicioTudo, meio, 'neg24-12h', RITMO_BASE), ler(NEGOCIO, meio, undefined, 'neg12h', RITMO_BASE)]).then(([a, b]) => [...a, ...b]),
    ler({ evt: INTEGRACOES }, inicioRuido, undefined, 'integracoes2h', RITMO_BASE).catch(() => [] as L[]),
  ]);
  ultimaCarga.recentes = `${Date.now() - t0}ms`;
  const recentes = [...neg, ...integ].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  memoria = recentes.map((l) => l.dados);
  podar();
  ultimoT = recentes.length ? new Date(recentes[recentes.length - 1].t).toISOString() : inicioTudo;
  // histórico só depois que a base entrou (antes as fatias eram lidas mesmo com a base falhando, e lidas de novo depois)
  const criar = ([de, ate]: [string, string]): { ate: number; p: Promise<void> } => ({
    ate: Date.parse(ate),
    // a pausa é marcada DENTRO da fila, antes de liberar a vez: senão a próxima fatia já saía para o banco
    p: naFilaHistorico(async () => {
      if (Date.now() < historicoPausadoAte) throw EM_PAUSA;
      try { return await ler(NEGOCIO, de, ate, de.slice(5, 10), RITMO_HISTORICO); }
      catch (err) {
        historicoPausadoAte = Date.now() + pausaFatia;
        console.error(`[bi] não consegui ler o histórico de ${de.slice(0, 10)} (${(err as Error).message}): pauso o histórico por ${Math.round(pausaFatia / 60_000)} min.`);
        pausaFatia = Math.min(pausaFatia * 2, PAUSA_MAX_MS);
        throw err;
      }
    }).then((ls) => {
      pausaFatia = PAUSA_MIN_MS;
      // fatias não se sobrepõem: encaixa na posição certa (antes do primeiro evento a partir do fim da fatia)
      const limite = Date.parse(ate);
      let a = 0, b = memoria.length;
      while (a < b) { const m = (a + b) >> 1; if (Date.parse(memoria[m].t) < limite) a = m + 1; else b = m; }
      memoria = [...memoria.slice(0, a), ...ls.map((l) => l.dados), ...memoria.slice(a)];
      podar();
    }).catch(() => {
      fatiasAdiadas.push({ ate: Date.parse(ate), depoisDe: historicoPausadoAte, iniciar: () => { fatiasPendentes.push(criar([de, ate])); } });
    }),
  });
  const perto = agora - LER_NA_SUBIDA_MS;
  fatiasPendentes = fatias.filter(([, ate]) => Date.parse(ate) > perto).map(criar);
  fatiasAdiadas = fatias.filter(([, ate]) => Date.parse(ate) <= perto).map((x) => ({ ate: Date.parse(x[1]), depoisDe: 0, iniciar: () => { fatiasPendentes.push(criar(x)); } }));
}

/** Retenção de 90 dias: uma vez por dia, pelo Cron das 3 h (antes cada instância nova apagava na subida, junto com a carga). */
export async function limparEventosAntigos() {
  if (!USA_BANCO) return;
  await sbApagar(TABELA, { t: `lt.${new Date(Date.now() - RETENCAO_MS).toISOString()}` });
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
 *  (antes ele desistia do banco para sempre naquela instância e os eventos novos se perdiam: caso real 30/11/2026).
 *  A nova tentativa espera uma pausa crescente (1, 2, 4... até 15 min) e roda por trás: antes era a cada 30 s, com a tela esperando. */
let carregouBanco = false;
let proximaCarga = 0;
let pausaCarga = PAUSA_MIN_MS;
let recarregando: Promise<void> | null = null;
async function tentarCarregarBanco() {
  try { await carregarDoBanco(); atualizadoEm = Date.now(); carregouBanco = true; erroBanco = null; pausaCarga = PAUSA_MIN_MS; }
  catch (err) { proximaCarga = Date.now() + pausaCarga; pausaCarga = Math.min(pausaCarga * 2, PAUSA_MAX_MS); throw err; }
}

async function carregar() {
  if (USA_BANCO) {
    try { await tentarCarregarBanco(); }
    catch (err) {
      erroBanco = (err as Error).message;
      if (!PODE_ARQUIVO) { console.error(`[bi] Supabase lento na subida (${erroBanco}): continuo gravando no banco e tento carregar de novo depois de uma pausa.`); return; }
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

/** O histórico do período não chegou a tempo (ou falhou e está na pausa): a rota responde 503 e a tela mantém o que já mostrava. */
export class HistoricoCarregando extends Error {
  constructor(m = 'Os dados das conversas ainda estão carregando. Tente de novo em alguns segundos.') { super(m); this.name = 'HistoricoCarregando'; }
}
/** Quanto um pedido espera o histórico antes de responder "carregando" (a leitura continua por trás). */
const ESPERA_CARGA_MS = 12_000;
function noPrazo<T>(p: Promise<T>, prazo: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, falha) => { relogio = setTimeout(() => falha(new HistoricoCarregando()), Math.max(0, prazo - Date.now())); });
  return Promise.race([p, limite]).finally(() => clearTimeout(relogio));
}

export async function eventosDaMemoria(desdeMs: number, opc: { esperaMs?: number } = {}): Promise<Evento[]> {
  const prazo = Date.now() + (opc.esperaMs ?? ESPERA_CARGA_MS);
  const carga = garantirCarga();
  waitUntil(carga.catch(() => { /* tratado abaixo */ }));
  await noPrazo(carga, prazo);
  if (USA_BANCO && !carregouBanco) {
    if (!recarregando && Date.now() >= proximaCarga) {
      recarregando = tentarCarregarBanco().catch((err) => { erroBanco = (err as Error).message; }).finally(() => { recarregando = null; });
      waitUntil(recarregando);
    }
    if (recarregando) await noPrazo(recarregando, prazo).catch(() => { /* segue carregando por trás */ });
    if (!carregouBanco) throw new HistoricoCarregando();
  }
  const agora = Date.now();
  const precisa = fatiasAdiadas.filter((f) => f.ate > desdeMs && f.depoisDe <= agora);
  if (precisa.length) { fatiasAdiadas = fatiasAdiadas.filter((f) => !precisa.includes(f)); for (const f of precisa) f.iniciar(); }
  const faltando = fatiasPendentes.filter((f) => f.ate > desdeMs).map((f) => f.p);
  if (faltando.length) { const todas = Promise.all(faltando); waitUntil(todas); await noPrazo(todas, prazo); }
  // uma fatia do período falhou e está na pausa: o número sairia menor que o real
  if (USA_BANCO && fatiasAdiadas.some((f) => f.ate > desdeMs)) throw new HistoricoCarregando('Parte do histórico ainda não carregou (o banco está lento). Tento de novo em instantes; os números de antes continuam na tela.');
  if (USA_BANCO && carregouBanco) await noPrazo(atualizar(), prazo).catch(() => { /* fica a memória; os novos entram na próxima */ });
  else if (!USA_BANCO) await recarregarSeMudou();
  const base = memoria.filter((e) => Date.parse(e.t) >= desdeMs);
  // eventos ainda a caminho do banco também contam (senão sumiriam por alguns segundos)
  return USA_BANCO ? [...base, ...pendentes.filter((e) => Date.parse(e.t) >= desdeMs)] : base;
}

/** Só o que esta instância já tem na memória, sem ler nada do banco (para quem usa o BI como complemento, como o funil). */
export function eventosJaCarregados(desdeMs: number): Evento[] {
  const base = memoria.filter((e) => Date.parse(e.t) >= desdeMs);
  return USA_BANCO ? [...base, ...pendentes.filter((e) => Date.parse(e.t) >= desdeMs)] : base;
}

export const estadoArmazem = () => ({
  persistente: USA_BANCO || PERSISTIR, destino: USA_BANCO ? 'supabase' : PERSISTIR ? 'arquivo' : 'memoria',
  arquivo: PERSISTIR ? ARQUIVO : null, eventosEmMemoria: memoria.length, historicoBI, maisAntigo: memoria[0]?.t ?? null, pendentes: pendentes.length, erro: erroBanco,
});
