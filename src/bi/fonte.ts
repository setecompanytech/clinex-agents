import { buscarEventos, logsConfigurado, type Evento } from '../logs/vercel.js';
import { estadoArmazem, eventosDaMemoria, eventosJaCarregados } from './armazem.js';
import { analisar, construirConversas } from './analise.js';
import { gerarDemo } from './demo.js';
import { lerContatos } from '../lib/estado.js';
import { sbLerEmOrdem, supabaseConfigurado } from '../lib/supabase.js';
import { T_EVENTOS } from '../aquisicao/campanhas.js';

const HORA = 3_600_000;
export const PERIODOS = { '24h': 24 * HORA, '7d': 7 * 24 * HORA, '30d': 30 * 24 * HORA } as const;
const ROTULOS = { '24h': 'últimas 24 horas', '7d': 'últimos 7 dias', '30d': 'últimos 30 dias' } as const;
export type Periodo = keyof typeof PERIODOS;
export type Fonte = 'real' | 'demo';

let demo: { ate: number; eventos: Evento[] } | null = null;
let vercel: { ate: number; eventos: Evento[]; erro?: string } | null = null;

const chave = (e: Evento) => JSON.stringify(e);

/** Tempos da última montagem (cabeçalho Server-Timing das rotas do BI, para achar lentidão em produção). */
export const temposBI: Record<string, number> = {};

async function eventosReais(agora: number, janelaMs: number, desdeMs?: number, esperaMs?: number) {
  const avisos: string[] = [];
  const origens: string[] = [];
  const desde = desdeMs ?? agora - janelaMs * 2; // o dobro: o período atual + o anterior, para as comparações
  const t0 = Date.now();
  const da = await eventosDaMemoria(desde, { esperaMs });
  temposBI.eventos = Date.now() - t0;
  const arm = estadoArmazem();
  origens.push(arm.destino === 'supabase' ? 'Supabase (histórico completo)' : arm.destino === 'arquivo' ? `arquivo local (${arm.arquivo})` : 'memória do servidor');
  let todos = da;

  // Com o Supabase o histórico já está completo: os logs da Vercel (até 3 deploys em sequência, ~27 s cada no pior caso) só
  // atrasavam a tela de Conversas sem trazer nada novo (caso real 05/12/2026).
  if (logsConfigurado() && arm.destino !== 'supabase') {
    if (!vercel || agora - vercel.ate > 60_000) {
      const r = await buscarEventos({ minutos: 24 * 60, limite: 1000 });
      vercel = { ate: agora, eventos: r.eventos, erro: r.erro };
    }
    origens.push('logs da Vercel (últimas 24 h)');
    if (vercel.erro) avisos.push(vercel.erro);
    if (vercel.eventos.length >= 1000) avisos.push('A Vercel entrega no máximo 1000 eventos por consulta: em dias movimentados o fim do período pode ficar incompleto.');
    const vistos = new Set(todos.map(chave));
    todos = [...todos, ...vercel.eventos.filter((e) => !vistos.has(chave(e)))];
  } else if (!arm.persistente) {
    avisos.push('Sem histórico: este servidor não grava eventos em disco (está na Vercel ou BI_PERSISTIR=false) e LOGS_VERCEL_TOKEN não está configurado. O BI só enxerga o que aconteceu desde que a instância subiu.');
  }
  return { todos, origens, avisos };
}

export async function montarBI(periodo: Periodo, fonte: Fonte, agora = Date.now(), esperaMs?: number) {
  const janela = PERIODOS[periodo];
  const opcoes = { desde: agora - janela, ate: agora, rotulo: ROTULOS[periodo] };
  if (fonte === 'demo') {
    if (!demo || agora - demo.ate > 30 * 60_000) demo = { ate: agora, eventos: gerarDemo(agora) };
    return analisar(demo.eventos, { ...opcoes, fonte: { tipo: 'demo', origens: ['dados simulados'], avisos: [] } });
  }
  const r = await eventosReais(agora, janela, undefined, esperaMs);
  return analisar(r.todos, { ...opcoes, fonte: { tipo: 'real', origens: r.origens, avisos: r.avisos } });
}

/**
 * Período escolhido na tela (De/Até da Minha operação geral, enxugamento v4 de 17/12/2026). Só dentro dos últimos 30 dias: o BI de 30 dias
 * já guarda na memória 60 dias de eventos (o período + o anterior), então o período escolhido e o anterior a ele saem do mesmo histórico,
 * sem leitura nova no banco.
 */
export async function montarBIJanela(desdeMs: number, ateMs: number, rotulo: string, agora = Date.now(), esperaMs?: number, passoAnterior?: number) {
  const janela = Math.max(HORA, ateMs - desdeMs);
  const r = await eventosReais(agora, janela, desdeMs - Math.max(janela, passoAnterior ?? 0) - 12 * HORA, esperaMs);
  return analisar(r.todos, { desde: desdeMs, ate: ateMs, rotulo, fonte: { tipo: 'real', origens: r.origens, avisos: r.avisos }, passoAnterior });
}

/**
 * Monitor de conversas: TODAS as conversas do período (até 500, as mais recentes primeiro), só com o resumo de cada uma.
 * Com `id`, devolve a conversa inteira (as mensagens dos dois lados) para o detalhe.
 */
/** TODAS as conversas do período (sem o corte de 500 do monitor), só com a situação final: usado pelo motivo do não agendamento do funil. */
/** Conversas que terminaram a partir de `desdeMs` (o funil pede só o período dele, não os 30 dias: a carga do BI fica curta). */
/** Como conversasDesde, mas só com o que esta instância já tem na memória: não lê o banco (o funil usa só para o motivo de quem
 *  não agendou, e antes um funil de 30 dias obrigava a ler 30 dias de eventos do BI: caso real 09/12/2026, o banco travou). */
export function conversasJaCarregadas(desdeMs: number, agora = Date.now()) {
  return construirConversas(eventosJaCarregados(desdeMs - 12 * HORA), agora).filter((c) => c.fim >= desdeMs).map((c) => ({ id: c.id, status: c.status as string, estagio: c.estagio, etapa: c.etapaFinal, motivo: c.motivo }));
}
export async function conversasDesde(desdeMs: number, agora = Date.now()) {
  const r = await eventosReais(agora, agora - desdeMs, desdeMs - 12 * HORA);
  return construirConversas(r.todos, agora).filter((c) => c.fim >= desdeMs).map((c) => ({ id: c.id, status: c.status as string, estagio: c.estagio, etapa: c.etapaFinal, motivo: c.motivo }));
}
export async function conversasDoPeriodo(periodo: Periodo, agora = Date.now()) {
  const janela = PERIODOS[periodo];
  const r = await eventosReais(agora, janela);
  return construirConversas(r.todos, agora).filter((c) => c.fim >= agora - janela).map((c) => ({ id: c.id, status: c.status as string, estagio: c.estagio, etapa: c.etapaFinal, motivo: c.motivo }));
}

/**
 * Conversas que vieram de ANÚNCIO (filtro "Anúncios" da tela Conversas, pedido do usuário em 03/12/2026):
 * o webhook grava um lead "ads:" com o id do atendimento quando a 1ª mensagem chega com o referral da Meta.
 * Casa pelo atendimento; se não houver, pelo telefone com o lead registrado até 1 dia antes do início da conversa.
 */
/**
 * Leads de anúncio do período, só com o que o monitor usa (antes vinha o JSON inteiro de cada lead, com a última mensagem e as
 * confirmações, a cada 30 s em cada aba aberta: caso real 09/12/2026, o banco ficou lento). Vale 1 min por instância.
 */
type LeadAnuncio = { id: number | string; t: string; atendimento: string | null; telefone: string | null; titulo: string | null };
let anunciosLidos: { desde: number; em: number; linhas: LeadAnuncio[] } | null = null;
async function leadsDeAnuncio(desde: number): Promise<LeadAnuncio[]> {
  if (anunciosLidos && anunciosLidos.desde <= desde && Date.now() - anunciosLidos.em < 60_000) return anunciosLidos.linhas;
  const linhas = await sbLerEmOrdem<LeadAnuncio>(T_EVENTOS, { filtro: { campanha: 'like.ads:*', etapa: 'eq.lead' }, desde: new Date(desde).toISOString(), select: 'id,t,atendimento,telefone,titulo:dados->>titulo', max: 5000, ritmo: { esperaMs: 15_000, tentativas: 1 } });
  anunciosLidos = { desde, em: Date.now(), linhas };
  return linhas;
}
async function anunciosDasConversas(lista: { id: string; inicio: number; fim: number; tel?: string }[], desde: number): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!lista.length || !supabaseConfigurado()) return out;
  try {
    const leads = await leadsDeAnuncio(desde - 2 * 86_400_000);
    const tel8 = (t?: string | null) => String(t ?? '').replace(/\D/g, '').slice(-8);
    const porAt = new Map<string, string>(); const porTel = new Map<string, { t: number; titulo: string }[]>();
    for (const l of leads) {
      const titulo = String(l.titulo ?? 'Anúncio');
      if (l.atendimento) porAt.set(l.atendimento, titulo);
      const k = tel8(l.telefone); if (k.length === 8) (porTel.get(k) ?? porTel.set(k, []).get(k)!).push({ t: Date.parse(l.t), titulo });
    }
    for (const c of lista) {
      const viaAt = porAt.get(c.id);
      if (viaAt) { out[c.id] = viaAt; continue; }
      const k = tel8(c.tel); const hit = k.length === 8 ? porTel.get(k)?.find((x) => x.t >= c.inicio - 86_400_000 && x.t <= c.fim) : undefined;
      if (hit) out[c.id] = hit.titulo;
    }
  } catch (e) { console.error('[bi] anuncios das conversas:', (e as Error).message); }
  return out;
}

export async function montarMonitor(periodo: Periodo, id?: string, agora = Date.now(), esperaMs?: number) {
  const janela = PERIODOS[periodo];
  // o monitor não compara com o período anterior: basta o período + 12 h (conversas que começaram antes e terminaram dentro)
  const r = await eventosReais(agora, janela, agora - janela - 12 * HORA, esperaMs);
  const t = Date.now();
  const convs = construirConversas(r.todos, agora).filter((c) => c.fim >= agora - janela).sort((a, b) => b.fim - a.fim);
  temposBI.conversas = Date.now() - t;
  if (id) {
    const c = convs.find((x) => x.id === id);
    return { turnos: (c?.turnos ?? []).slice(0, 80).map((t) => ({ t: t.t, paciente: t.paciente.slice(0, 600), amanda: t.amanda.slice(0, 900), etapa: t.etapa, transferiu: t.transferiu, motivo: t.motivo?.slice(0, 240) })) };
  }
  const lista = convs.slice(0, 500);
  const resto = convs.slice(500);
  const contatos = await lerContatos(lista.map((c) => c.id));
  // anúncio: as 500 mais recentes também pelo telefone; as demais só pelo id do atendimento (sem ler os contatos de todas)
  const anuncios = await anunciosDasConversas([...lista.map((c) => ({ id: c.id, inicio: c.inicio, fim: c.fim, tel: contatos[c.id]?.telefone })), ...resto.map((c) => ({ id: c.id, inicio: c.inicio, fim: c.fim }))], agora - janela);
  temposBI.contatos = Date.now() - t - temposBI.conversas;
  return {
    geradoEm: agora, periodo, origens: r.origens, avisos: r.avisos, total: convs.length,
    conversas: lista.map((c) => ({
      contato: contatos[c.id]?.contato, telefone: contatos[c.id]?.telefone, paciente: contatos[c.id]?.paciente,
      id: c.id, curto: c.id.slice(-6), inicio: c.inicio, fim: c.fim, status: c.status, mensagens: c.turnos.length, etapa: c.etapaFinal,
      motivo: c.motivo?.slice(0, 200), problemas: c.problemas, estagio: c.estagio, motor: c.motor, anuncio: anuncios[c.id], simulada: c.simulada, primeira: (c.turnos.find((t) => t.paciente)?.paciente ?? '').slice(0, 140),
    })),
    // as demais conversas do período entram nas contagens e no fluxo, sem contato nem 1ª mensagem (antes ficavam de fora: "30 dias"
    // contava no máximo as 500 mais recentes; caso real 09/12/2026)
    resto: resto.map((c) => ({ id: c.id, curto: c.id.slice(-6), inicio: c.inicio, fim: c.fim, status: c.status, mensagens: c.turnos.length, etapa: c.etapaFinal, motivo: c.motivo?.slice(0, 120), estagio: c.estagio, motor: c.motor, anuncio: anuncios[c.id], resumida: true })),
  };
}
