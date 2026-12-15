import { sbApagar, sbGravar, sbLer } from '../lib/supabase.js';
import type { Estado } from './banco.js';
import { migrarGuia, type Regra, type LogAuto } from './automacoes.js';
import type { Lead } from './motor.js';
import type { Usuario } from '../lib/usuarios.js';
import type { Atribuicao, CardSnap, Contato, Etapa, Extras, Followup, Funil, RegraAuto } from './pipeline/tipos.js';

/**
 * Persistência do CRM no Supabase. O resto do CRM continua mexendo no objeto `estado` em memória e chamando salvar();
 * aqui a gente compara com o que já está no banco e grava SÓ o que mudou (por linha). Tabelas do documento
 * (pipelines, pipeline_card_assignments, lead_extras, lead_followups, lead_contact_history) seguem os nomes e colunas
 * de docs/supabase-schema-crm.sql; o que o documento não cobre (leads do guia, automações, log, config) usa tabelas
 * `crm_*` com o objeto inteiro em jsonb.
 */

type Linha = Record<string, unknown>;
type Col<T> = {
  tabela: string; chave: string[]; ordem: string; opcional?: boolean;
  lista: (e: Estado) => T[]; definir: (e: Estado, xs: T[]) => void;
  paraLinha: (x: T) => Linha; deLinha: (r: Linha) => T;
};

const nulo = <T>(v: T | undefined | null) => (v === undefined ? null : v);
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : undefined);
const dia = (v: unknown) => (v ? String(v).slice(0, 10) : undefined);
const semNulos = <T extends object>(o: T): T => { for (const k of Object.keys(o)) if ((o as Record<string, unknown>)[k] == null) delete (o as Record<string, unknown>)[k]; return o; };

const funis: Col<Funil> = {
  tabela: 'pipelines', chave: ['id'], ordem: 'id',
  lista: (e) => e.pipelines.funis, definir: (e, xs) => { e.pipelines.funis = xs; },
  paraLinha: (f) => ({
    id: f.id, nome: f.nome, dimensao: f.dimensao, unidade_id: nulo(f.unidadeId), status_permitidos: f.statusPermitidos,
    data_inicial: nulo(f.dataInicial), data_final: nulo(f.dataFinal), filtro_especialidade: nulo(f.filtroEspecialidade), filtro_servico: nulo(f.filtroServico),
    valor_estrela: nulo(f.valorEstrela), stages: f.stages, automacoes: f.automacoes, ultima_ingestao_dia: nulo(f.ultimaIngestaoDia),
    removidas: f.removidas ?? [], oculto: !!f.oculto, criado_em: f.criadoEm,
  }),
  deLinha: (r) => semNulos({
    id: r.id as string, nome: r.nome as string, dimensao: r.dimensao as Funil['dimensao'], unidadeId: nulo(r.unidade_id as string | null),
    statusPermitidos: (r.status_permitidos as string[]) ?? [], dataInicial: dia(r.data_inicial), dataFinal: dia(r.data_final),
    filtroEspecialidade: r.filtro_especialidade as string | undefined, filtroServico: r.filtro_servico as string | undefined,
    valorEstrela: r.valor_estrela as number[] | undefined, stages: (r.stages as Etapa[]) ?? [], automacoes: (r.automacoes as RegraAuto[]) ?? [],
    ultimaIngestaoDia: dia(r.ultima_ingestao_dia), removidas: ((r.removidas as Etapa[]) ?? []).length ? (r.removidas as Etapa[]) : undefined, oculto: r.oculto ? true : undefined,
    criadoEm: iso(r.criado_em) ?? new Date().toISOString(),
  }) as Funil,
};

const atribuicoes: Col<Atribuicao> = {
  tabela: 'pipeline_card_assignments', chave: ['pipeline_id', 'card_id'], ordem: 'card_id',
  lista: (e) => e.pipelines.atribuicoes, definir: (e, xs) => { e.pipelines.atribuicoes = xs; },
  paraLinha: (a) => ({
    pipeline_id: a.funilId, card_id: a.cardId, stage_id: a.stageId, entered_at: a.enteredAt, manual: a.manual, historico: a.historico,
    origin_snapshot: a.originSnapshot, ultimo_snapshot: a.ultimoSnapshot, origin_status: a.originStatus, case_status: a.caseStatus, recovered_at: nulo(a.recoveredAt),
  }),
  deLinha: (r) => semNulos({
    funilId: r.pipeline_id as string, cardId: r.card_id as string, stageId: r.stage_id as string, enteredAt: iso(r.entered_at)!, manual: !!r.manual,
    historico: ((r.historico as Atribuicao['historico']) ?? []).map((m) => ({ ...m, em: iso(m.em) ?? m.em })), originSnapshot: r.origin_snapshot as CardSnap, ultimoSnapshot: r.ultimo_snapshot as CardSnap,
    originStatus: (r.origin_status as string) ?? '', caseStatus: r.case_status as Atribuicao['caseStatus'], recoveredAt: iso(r.recovered_at),
  }) as Atribuicao,
};

type ExtrasLinha = Extras & { cardId: string };
const extras: Col<ExtrasLinha> = {
  tabela: 'lead_extras', chave: ['card_id'], ordem: 'card_id',
  lista: (e) => Object.entries(e.pipelines.extras).map(([cardId, x]) => ({ cardId, ...x })),
  definir: (e, xs) => { e.pipelines.extras = Object.fromEntries(xs.map(({ cardId, ...x }) => [cardId, x])); },
  paraLinha: (x) => ({ card_id: x.cardId, responsavel: nulo(x.responsavel), observacoes_crm: nulo(x.observacoesCrm), proximo_contato: nulo(x.proximoContato), valor_negociado: nulo(x.valorNegociado), valor_negociado_por: nulo(x.valorNegociadoPor), valor_negociado_em: nulo(x.valorNegociadoEm) }),
  deLinha: (r) => semNulos({ cardId: r.card_id as string, responsavel: r.responsavel as string | undefined, observacoesCrm: r.observacoes_crm as string | undefined, proximoContato: dia(r.proximo_contato), valorNegociado: r.valor_negociado === null || r.valor_negociado === undefined ? undefined : Number(r.valor_negociado), valorNegociadoPor: r.valor_negociado_por as string | undefined, valorNegociadoEm: iso(r.valor_negociado_em) }) as ExtrasLinha,
};

const followups: Col<Followup> = {
  tabela: 'lead_followups', chave: ['id'], ordem: 'id',
  lista: (e) => e.pipelines.followups, definir: (e, xs) => { e.pipelines.followups = xs; },
  paraLinha: (f) => ({ id: f.id, card_id: f.cardId, data: f.data, hora: nulo(f.hora), descricao: f.descricao, resultado: nulo(f.resultado), proxima_data: nulo(f.proximaData) }),
  deLinha: (r) => semNulos({ id: r.id as string, cardId: r.card_id as string, data: dia(r.data)!, hora: r.hora as string | undefined, descricao: (r.descricao as string) ?? '', resultado: r.resultado as string | undefined, proximaData: dia(r.proxima_data) }) as Followup,
};

const contatos: Col<Contato> = {
  tabela: 'lead_contact_history', chave: ['id'], ordem: 'id',
  lista: (e) => e.pipelines.contatos, definir: (e, xs) => { e.pipelines.contatos = xs; },
  paraLinha: (c) => ({ id: c.id, card_id: c.cardId, data: c.data, tipo: c.tipo, observacao: nulo(c.observacao) }),
  deLinha: (r) => semNulos({ id: r.id as string, cardId: r.card_id as string, data: iso(r.data)!, tipo: r.tipo as string, observacao: r.observacao as string | undefined }) as Contato,
};

/** Objeto inteiro em jsonb: leads do guia, automações do guia/equipe e o log de automações. */
function docs<T extends { id: string }>(tabela: string, get: (e: Estado) => T[], set: (e: Estado, xs: T[]) => void, ordem = 'id'): Col<T> {
  return { tabela, chave: ['id'], ordem, lista: get, definir: set, paraLinha: (x) => ({ id: x.id, dados: x }), deLinha: (r) => r.dados as T };
}
const leads = docs<Lead>('crm_leads', (e) => e.leads, (e, xs) => { e.leads = xs; });
const automacoes = docs<Regra>('crm_automacoes', (e) => e.automacoes, (e, xs) => { e.automacoes = xs; });
const usuarios: Col<Usuario> = { ...docs<Usuario>('painel_usuarios', (e) => e.usuarios, (e, xs) => { e.usuarios = xs; }), opcional: true };
const logAuto = docs<LogAuto>('crm_log_auto', (e) => e.logAuto, (e, xs) => { e.logAuto = xs.sort((a, b) => b.quando.localeCompare(a.quando)); });

/** Configurações soltas (atendentes e a rotina do Clinilink): uma linha por chave. */
type Cfg = { id: string; valor: unknown };
const config: Col<Cfg> = {
  tabela: 'crm_config', chave: ['chave'], ordem: 'chave',
  lista: (e) => [{ id: 'atendentes', valor: e.atendentes }, { id: 'rotina', valor: e.pipelines.rotina }, ...(e.disparoAuto ? [{ id: 'disparoAuto', valor: e.disparoAuto }] : [])],
  definir: (e, xs) => { for (const x of xs) { if (x.id === 'atendentes' && Array.isArray(x.valor)) e.atendentes = x.valor as string[]; if (x.id === 'disparoAuto' && x.valor && typeof x.valor === 'object') e.disparoAuto = x.valor as NonNullable<Estado['disparoAuto']>; if (x.id === 'rotina' && x.valor && typeof x.valor === 'object') e.pipelines.rotina = x.valor as Estado['pipelines']['rotina']; } },
  paraLinha: (x) => ({ chave: x.id, valor: x.valor }), deLinha: (r) => ({ id: r.chave as string, valor: r.valor }),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ColAny = Col<any>;
// A ordem importa na gravação (funis antes dos cards, por causa das chaves estrangeiras).
export const COLECOES = [funis, atribuicoes, extras, followups, contatos, leads, automacoes, logAuto, config, usuarios] as unknown as ColAny[];
/** Tabelas opcionais que ainda não existem no Supabase (o servidor segue sem elas e avisa). */
const ausentes = new Set<string>();
export const tabelasAusentes = () => [...ausentes];
const tabelaFaltando = (e: unknown) => /PGRST205|42P01|schema cache|does not exist/i.test(String((e as Error)?.message ?? e));
export const TABELAS_CRM = COLECOES.map((c) => c.tabela);

// ------------------------------------------------------------------------------------------------ diferença

/** O que já está no banco, por tabela: chave -> JSON da linha. */
const noBanco = new Map<string, Map<string, string>>();
/**
 * Verdadeiro depois da primeira leitura completa do banco. Antes disso a memória só tem os funis padrão (com ids novos
 * a cada subida): gravar nessa hora cria um conjunto de funis duplicado e cards repetidos dentro deles.
 */
let baseLida = false;
export const baseJaLida = () => baseLida;
const chaveDe = (c: ColAny, l: Linha) => c.chave.map((k) => String(l[k])).join('|');

/** Lê tudo do banco para dentro de `estado`. Devolve quantas linhas vieram (0 = banco vazio). */
export async function carregarDoBanco(estado: Estado): Promise<number> {
  let total = 0;
  const lidas = new Map<string, Linha[]>();
  // as tabelas são lidas em paralelo (em sequência eram ~17 s numa instância nova); a montagem abaixo segue a ordem de COLECOES
  await Promise.all(COLECOES.map(async (c) => {
    try { const linhas = await sbLer<Linha>(c.tabela, { ordem: c.ordem }); lidas.set(c.tabela, linhas); total += linhas.length; }
    catch (e) { if (c.opcional && tabelaFaltando(e)) { ausentes.add(c.tabela); lidas.set(c.tabela, []); console.warn(`[crm] a tabela ${c.tabela} ainda não existe no Supabase (rode o SQL de docs/supabase-schema-crm.sql).`); } else throw e; }
  }));

  // crm_config tem uma linha fixa só depois da 1ª gravação: banco "vazio" = nenhum funil, lead nem card
  const sinais = ['pipelines', 'pipeline_card_assignments', 'crm_leads', 'crm_automacoes'].reduce((s, t) => s + (lidas.get(t)?.length ?? 0), 0);
  baseLidaEm = Date.now(); // acabou de ler tudo: a primeira tela não precisa reler de novo
  baseLida = true; // só a partir daqui é seguro gravar: o que está na memória já parte do que o banco tem
  if (!sinais) return 0;
  for (const c of COLECOES) {
    const linhas = lidas.get(c.tabela)!;
    semearDelta(c, linhas);
    // tabela opcional vazia ou inexistente: mantém o que já veio do arquivo ou do backup (e grava depois, se a tabela existir)
    if (c.opcional && !linhas.length) { noBanco.set(c.tabela, new Map()); continue; }
    const objs = linhas.map((r) => c.deLinha(r));
    // funis e automações do guia sempre existem: se o banco ainda não tem, mantém os padrões já em memória
    if (c.tabela === 'pipelines' && !objs.length) continue;
    if (c.tabela === 'crm_automacoes') migrarGuia(objs as Regra[]);
    if (c.tabela === 'crm_automacoes') { const ids = new Set((objs as Regra[]).map((r) => r.id)); for (const r of estado.automacoes) if (r.builtin && !ids.has(r.id)) (objs as Regra[]).push(r); }
    (c.definir as (e: Estado, xs: unknown[]) => void)(estado, objs);
    const m = new Map<string, string>();
    for (const x of (c.lista as (e: Estado) => unknown[])(estado)) { const l = (c.paraLinha as (x: unknown) => Linha)(x); m.set(chaveDe(c, l), JSON.stringify(l)); }
    noBanco.set(c.tabela, m);
  }
  return total;
}

let fila: Promise<unknown> = Promise.resolve();
/** Quantas gravações já foram feitas: a releitura que começou antes de uma delas é descartada (traria a versão antiga por cima). */
let escritas = 0;

/**
 * Trava contra "o card voltou para onde estava": o histórico de um card e os eventos de um lead só CRESCEM. Se o banco tem um movimento
 * ou um evento que a memória desta instância não tem, a memória está velha (outra instância da Vercel mexeu depois): a linha NÃO é
 * gravada por cima; a memória passa a ser a do banco.
 */
/**
 * Exceção controlada à trava acima (15/12/2026): cards cuja DATA de conversão um administrador ajustou (pipelines/ajustar-conversoes).
 * O histórico deles muda de data em vez de crescer; sem isto a trava acharia que a memória está velha e desfaria o ajuste. Vale para a
 * próxima gravação de cada card e sai da lista assim que ele é gravado.
 */
export const reescritaPermitida = new Set<string>();

async function semSobrescreverNovidade(c: ColAny, mudadas: [string, { l: Linha; s: string }][], estado: Estado, antes: Map<string, string>): Promise<[string, { l: Linha; s: string }][]> {
  const card = c.tabela === 'pipeline_card_assignments', col = card ? 'card_id' : 'id';
  const ids = [...new Set(mudadas.map(([, v]) => String(v.l[col])))];
  const noDb = new Map<string, Linha>();
  for (let i = 0; i < ids.length; i += 100) {
    const linhas = await sbLer<Linha>(c.tabela, { filtro: { [col]: `in.(${ids.slice(i, i + 100).map((x) => `"${x}"`).join(',')})` } });
    for (const r of linhas) noDb.set(chaveDe(c, r), r);
  }
  const velha = (banco: Linha, memoria: Linha): boolean => {
    if (card) {
      if (reescritaPermitida.has(String(memoria.card_id))) return false;
      const tem = new Set(((memoria.historico as { em: string }[]) ?? []).map((m) => Date.parse(m.em)));
      return ((banco.historico as { em: string }[]) ?? []).some((m) => !tem.has(Date.parse(m.em)));
    }
    const ev = (r: Linha) => ((r.dados as { eventos?: { id: string }[] } | undefined)?.eventos ?? []);
    const tem = new Set(ev(memoria).map((e) => e.id));
    return ev(banco).some((e) => !tem.has(e.id));
  };
  const lista = (c.lista as (e: Estado) => Record<string, unknown>[])(estado);
  const boas: [string, { l: Linha; s: string }][] = [];
  let barradas = 0;
  for (const par of mudadas) {
    const [k, v] = par, b = noDb.get(k);
    if (!b || !velha(b, v.l)) { boas.push(par); continue; }
    barradas++;
    const doBanco = c.deLinha(b) as Record<string, unknown>;
    const obj = lista.find((x) => chaveDe(c, (c.paraLinha as (x: unknown) => Linha)(x)) === k);
    if (obj) { for (const p of Object.keys(obj)) delete obj[p]; Object.assign(obj, doBanco); }
    antes.set(k, JSON.stringify((c.paraLinha as (x: unknown) => Linha)(obj ?? doBanco)));
  }
  if (barradas) console.warn(`[crm] ${barradas} linha(s) de ${c.tabela} não gravadas: o banco tem uma versão mais nova (a memória foi atualizada).`);
  return boas;
}
let timer: NodeJS.Timeout | null = null;
let ultimoErro: string | null = null;
export const erroDoBanco = () => ultimoErro;

/** Grava no banco o que mudou desde a última vez. Uma gravação por vez; se falhar, tenta de novo na próxima. */
export function gravarMudancas(estado: Estado): Promise<unknown> {
  fila = fila.then(async () => {
    if (!baseLida) { console.error('[crm] gravação adiada: o banco ainda não foi lido (evita criar funis duplicados).'); return; }
    try {
      for (const c of COLECOES) {
        if (ausentes.has(c.tabela)) continue;
        const antes = noBanco.get(c.tabela) ?? new Map<string, string>();
        const agora = new Map<string, { l: Linha; s: string }>();
        for (const x of (c.lista as (e: Estado) => unknown[])(estado)) { const l = (c.paraLinha as (x: unknown) => Linha)(x); agora.set(chaveDe(c, l), { l, s: JSON.stringify(l) }); }
        let mudadas = [...agora].filter(([k, v]) => antes.get(k) !== v.s);
        if (mudadas.length && (c.tabela === 'pipeline_card_assignments' || c.tabela === 'crm_leads')) mudadas = await semSobrescreverNovidade(c, mudadas, estado, antes);
        if (mudadas.length) {
          await sbGravar(c.tabela, mudadas.map(([, v]) => v.l), c.chave.join(','));
          escritas++;
          for (const [k, v] of mudadas) antes.set(k, v.s);
          if (c.tabela === 'pipeline_card_assignments') for (const [, v] of mudadas) reescritaPermitida.delete(String(v.l.card_id));
        }
        const sumiram = [...antes.keys()].filter((k) => !agora.has(k));
        if (sumiram.length) {
          if (c.chave.length === 1) {
            for (let i = 0; i < sumiram.length; i += 100) await sbApagar(c.tabela, { [c.chave[0]]: `in.(${sumiram.slice(i, i + 100).map((k) => `"${k}"`).join(',')})` });
          } else {
            for (const k of sumiram) { const partes = k.split('|'); await sbApagar(c.tabela, Object.fromEntries(c.chave.map((col, i) => [col, `eq.${partes[i]}`]))); }
          }
          for (const k of sumiram) antes.delete(k);
        }
        noBanco.set(c.tabela, antes);
      }
      ultimoErro = null;
    } catch (e) {
      ultimoErro = `Não consegui gravar no Supabase: ${(e as Error).message}`;
      console.error(`[crm] ${ultimoErro}`);
    }
  });
  return fila;
}

/** Agrupa várias chamadas de salvar() seguidas numa só gravação (250 ms). */
export function agendarGravacao(estado: Estado) {
  if (timer) return;
  timer = setTimeout(() => { timer = null; void gravarMudancas(estado); }, 250);
}

/** Espera tudo o que está pendente (usado em testes e no desligamento). */
export async function esvaziar(estado: Estado) { if (timer) { clearTimeout(timer); timer = null; } await gravarMudancas(estado); }

// ------------------------------------------------------------------------------------------------ releitura incremental
/**
 * As duas tabelas grandes (crm_leads ~1,8 MB e pipeline_card_assignments ~1,5 MB) eram baixadas INTEIRAS a cada releitura, em
 * cada instância da Vercel: gigabytes por hora e o Supabase ficava lento para todos (caso real 05/12/2026: tabela de 3 KB levando
 * 10 s). Agora a releitura baixa só uma "impressão" de cada linha (o que muda quando a linha muda) e busca inteiras só as linhas
 * cuja impressão mudou. A cada 2 min a instância relê tudo, como rede de segurança. O resultado é a MESMA lista de linhas que a
 * leitura completa daria; a fusão com a memória e as travas seguem iguais.
 */
type Delta = { select: string; col: string; fpInteira: (r: Linha) => string; fpFina: (r: Linha) => string };
const fpJunta = (xs: unknown[]) => xs.map((v) => String(v ?? '')).join('|');
const DELTA: Record<string, Delta> = {
  // atualizado_em: default now() no insert e trigger crm_tocar no update (docs/supabase-schema-crm.sql)
  crm_leads: { select: 'id,atualizado_em', col: 'id', fpInteira: (r) => String(r.atualizado_em ?? ''), fpFina: (r) => String(r.atualizado_em ?? '') },
  // sem coluna de data: o que muda num card é a coluna, a entrada nela, o status do caso, a recuperação e o status do Clinilink
  pipeline_card_assignments: {
    select: 'pipeline_id,card_id,stage_id,entered_at,case_status,manual,recovered_at,origin_status,st:ultimo_snapshot->>status', col: 'card_id',
    fpInteira: (r) => fpJunta([r.stage_id, r.entered_at, r.case_status, r.manual, r.recovered_at, r.origin_status, (r.ultimo_snapshot as { status?: string } | null)?.status]),
    fpFina: (r) => fpJunta([r.stage_id, r.entered_at, r.case_status, r.manual, r.recovered_at, r.origin_status, r.st]),
  },
};
const RELEITURA_COMPLETA_MS = 120_000;
/** Por tabela: quando foi a última leitura completa e, por chave, a impressão e a linha inteira (em texto: a memória mexe nos objetos). */
const cacheDelta = new Map<string, { em: number; linhas: Map<string, { fp: string; s: string }> }>();
function semearDelta(c: ColAny, linhas: Linha[]) {
  const d = DELTA[c.tabela]; if (!d) return;
  cacheDelta.set(c.tabela, { em: Date.now(), linhas: new Map(linhas.map((r) => [chaveDe(c, r), { fp: d.fpInteira(r), s: JSON.stringify(r) }])) });
}
/** Lê uma tabela que muda no atendimento: inteira (tabela pequena, primeira vez ou a cada 2 min) ou só o que mudou. */
async function lerFresca(c: ColAny): Promise<Linha[]> {
  const d = DELTA[c.tabela], cache = cacheDelta.get(c.tabela);
  if (!d || !cache || Date.now() - cache.em > RELEITURA_COMPLETA_MS) {
    const linhas = await sbLer<Linha>(c.tabela, { ordem: c.ordem });
    semearDelta(c, linhas);
    return linhas;
  }
  const finas = await sbLer<Linha>(c.tabela, { ordem: c.ordem, select: d.select });
  const buscar = new Set<string>();
  for (const f of finas) { const v = cache.linhas.get(chaveDe(c, f)); if (!v || v.fp !== d.fpFina(f)) buscar.add(String(f[d.col])); }
  const novas = new Map<string, Linha>();
  const ids = [...buscar];
  for (let i = 0; i < ids.length; i += 100) {
    for (const r of await sbLer<Linha>(c.tabela, { filtro: { [d.col]: `in.(${ids.slice(i, i + 100).map((x) => `"${x}"`).join(',')})` } })) novas.set(chaveDe(c, r), r);
  }
  const linhas: Linha[] = [];
  const mapa = new Map<string, { fp: string; s: string }>();
  for (const f of finas) {
    const k = chaveDe(c, f), nova = novas.get(k);
    if (nova) { linhas.push(nova); mapa.set(k, { fp: d.fpInteira(nova), s: JSON.stringify(nova) }); continue; }
    const v = cache.linhas.get(k);
    if (v && v.fp === d.fpFina(f)) { linhas.push(JSON.parse(v.s) as Linha); mapa.set(k, v); }
    // sem a linha inteira (apagada entre as duas leituras): fica de fora, como numa leitura completa feita depois
  }
  cacheDelta.set(c.tabela, { em: cache.em, linhas: mapa });
  return linhas;
}

let baseLidaEm = 0;
/** Há quanto tempo a memória foi conferida com o banco (Infinity = nunca). */
export const idadeDaBase = () => (baseLidaEm ? Date.now() - baseLidaEm : Infinity);
let baseRelendo: Promise<void> | null = null;
/** O que muda durante o atendimento e precisa estar igual em todas as instâncias: leads, tudo do Pipelines (funis, cards, extras, follow-ups, contatos) e a configuração (inclui o modo da IA de disparo: pausar numa instância tem que valer em todas). */
const FRESCAS = (): ColAny[] => [leads, funis, atribuicoes, extras, followups, contatos, config] as unknown as ColAny[];

/** Tem mudança em memória que ainda não foi para o banco? (aí não dá para trocar a memória pelo que veio do banco) */
function temPendencia(c: ColAny, estado: Estado): boolean {
  const antes = noBanco.get(c.tabela) ?? new Map<string, string>();
  const itens = (c.lista as (e: Estado) => unknown[])(estado);
  if (itens.length !== antes.size) return true;
  for (const x of itens) { const l = (c.paraLinha as (x: unknown) => Linha)(x); if (antes.get(chaveDe(c, l)) !== JSON.stringify(l)) return true; }
  return false;
}
/** Troca a lista pelo que veio do banco mantendo o MESMO objeto de quem já existia (requisição em andamento segue mexendo no certo). */
function fundirLista(c: ColAny, estado: Estado, novos: unknown[]) {
  const atuais = (c.lista as (e: Estado) => unknown[])(estado);
  const porChave = new Map(atuais.map((x) => [chaveDe(c, (c.paraLinha as (x: unknown) => Linha)(x)), x as Record<string, unknown>]));
  (c.definir as (e: Estado, xs: unknown[]) => void)(estado, novos.map((n) => {
    const antigo = porChave.get(chaveDe(c, (c.paraLinha as (x: unknown) => Linha)(n)));
    if (!antigo || c === extras || c === config) return n;
    for (const k of Object.keys(antigo)) delete antigo[k];
    return Object.assign(antigo, n as Record<string, unknown>);
  }));
}
/**
 * Relê do banco o que muda no atendimento. Na Vercel cada instância tem a sua memória e só lia o banco ao subir: o que uma
 * instância gravava (envio de WhatsApp, card movido para outra coluna) não aparecia na outra, e o card "saía do No-show e logo
 * voltava". Grava o que está pendente antes (nunca sobrescreve mudança não enviada), lê tudo junto e só troca a memória se nada
 * mudou aqui nesse meio tempo. Se falhar, segue com a memória.
 */
export async function atualizarLeads(estado: Estado, ttlMs = 1500) {
  if (!baseLida) return;
  if (baseRelendo) return baseRelendo;
  if (Date.now() - baseLidaEm < ttlMs) return;
  baseRelendo = (async () => {
    await esvaziar(estado);
    if (ultimoErro) return;
    try {
      const cols = FRESCAS().filter((c) => !ausentes.has(c.tabela));
      const antesDeLer = escritas;
      const lidas = await Promise.all(cols.map((c) => lerFresca(c)));
      if (escritas !== antesDeLer) return; // gravamos enquanto líamos: o que veio pode ser anterior à gravação
      if (cols.some((c) => temPendencia(c, estado))) return; // alguém mexeu enquanto lia: tenta de novo na próxima
      cols.forEach((c, k) => {
        const novos = lidas[k].map((r) => c.deLinha(r));
        if (c === funis && !novos.length) return; // banco sem funis: mantém os padrões da memória
        fundirLista(c, estado, novos);
        const m = new Map<string, string>();
        for (const x of (c.lista as (e: Estado) => unknown[])(estado)) { const l = (c.paraLinha as (x: unknown) => Linha)(x); m.set(chaveDe(c, l), JSON.stringify(l)); }
        noBanco.set(c.tabela, m);
      });
      baseLidaEm = Date.now();
    } catch (e) { console.error(`[crm] não consegui reler os dados do banco: ${(e as Error).message}`); }
  })().finally(() => { baseRelendo = null; });
  return baseRelendo;
}

let usuariosLidosEm = 0;
/**
 * Relê as contas do banco. Na Vercel há várias instâncias, cada uma com a sua memória: sem isto, a conta criada numa
 * instância não existe nas outras (e "some" ao atualizar a página). Grava o que está pendente antes, para nunca
 * sobrescrever uma mudança ainda não enviada; se a gravação ou a leitura falhar, mantém o que está na memória.
 */
export async function atualizarUsuarios(estado: Estado, ttlMs = 3000) {
  if (ausentes.has(usuarios.tabela) || Date.now() - usuariosLidosEm < ttlMs) return;
  await esvaziar(estado);
  if (ultimoErro) return;
  try {
    const linhas = await sbLer<Linha>(usuarios.tabela, { ordem: usuarios.ordem });
    estado.usuarios = linhas.map((r) => usuarios.deLinha(r));
    const m = new Map<string, string>();
    for (const x of estado.usuarios) { const l = usuarios.paraLinha(x); m.set(chaveDe(usuarios, l), JSON.stringify(l)); }
    noBanco.set(usuarios.tabela, m);
    usuariosLidosEm = Date.now();
  } catch (e) { console.error(`[usuarios] não consegui reler as contas do banco: ${(e as Error).message}`); }
}

