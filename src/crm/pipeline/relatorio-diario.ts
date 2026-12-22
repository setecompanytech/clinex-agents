/**
 * Relatório diário do CRM (pedido de 22/12/2026, modelo "CLINEX - Modelo de relatorio diario do CRM.pdf"). Menu Relatórios da V2:
 *  1. Conversões do dia: quanto entrou (ativo, orgânico), quem converteu, por unidade, taxa e o que precisa de atenção;
 *  2. Funil dos pipelines: quantos estão em cada coluna no fim do dia, quantos entraram, saíram e para onde;
 *  3. Mensagens e movimentações: o que o CRM disparou e cada troca de coluna, de quem foi.
 *
 * Regras (página 4 do modelo):
 *  - o dia é o do FATO (movimento, envio, conversão), das 00:00 às 23:59 de Belém; nunca a data de criação do lead;
 *  - conversão = a MESMA do Mapa de conversão e do selo do card: o card está hoje na coluna de convertido e entrou nela no dia.
 *    Ativo conta para quem trabalha o lead (responsável do card, como no Placar); orgânico, para quem moveu o card; sem pessoa, Sistema.
 *    Valor = o negociado no card; sem ele, o do orçamento. Recuperado (No-show) fica só no funil do No-show, fora do total;
 *  - taxa = convertidos ÷ cards que chegaram ao fim no dia (convertidos + descarte + sem retorno), só no pipeline de orçamentos;
 *  - funil: "estão" = coluna no fim do dia, reconstruída pelo histórico (vale para dia passado); entraram/saíram = movimentos do dia,
 *    então início + entraram − saíram = estão (a conferência fecha por construção). Colunas finais: só o que chegou no dia;
 *  - movimentação de pessoa x sistema: o "CRM (lead)" (card seguiu o lead) é da pessoa que mexeu no lead naquele minuto, como no
 *    Placar; sem pessoa, Sistema (IA, prazo da coluna, rotina, conferência do Clinilink);
 *  - mensagens: cada envio do CRM pelo WhatsApp no dia, respondida (o paciente respondeu antes do envio seguinte) ou falhou (o
 *    WhatsApp recusou: nota "IA: o WhatsApp recusou a Msg N" no lead). Não se dividem por usuário;
 *  - quem é da equipe e não fez nada continua na lista com zero.
 * Só lê a memória (estado do CRM): nenhuma consulta ao Clinilink nem ao banco.
 */
import type { Lead } from '../motor.js';
import { ehEnvio } from '../whatsapp.js';
import { PREFIXO_RECUSA } from '../ia-disparo.js';
import { MENSAGENS } from '../modelo.js';
import { ehDoTime } from './placar.js';
import { classeDaEtapa, diaBRT, diffDia, etapaDe, etapaHist, somaDia, stageIdDoHistorico, valorExibido, visiveis, type Classe } from './regras.js';
import type { Atribuicao, EstadoFunis, Funil } from './tipos.js';

export const SISTEMA = 'Sistema';
export type FiltroRelatorio = { dia: string; unidade?: string; usuario?: string };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const diaValido = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
/** 00:00 de Belém do dia (Belém = UTC−3, sem horário de verão) */
const inicioDoDia = (dia: string) => Date.parse(`${dia}T03:00:00Z`);
const horaBRT = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(11, 16);
const final = (c: Classe) => c === 'ganho_ativo' || c === 'ganho_organico' || c === 'perda' || c === 'recuperado';
const unidadeDe = (a: Atribuicao) => (a.ultimoSnapshot.unidade ?? '').trim() || 'Sem unidade';
const TITULO_MSG = new Map(MENSAGENS.map((m) => [m.n, m.titulo]));

/**
 * Nomes da equipe: o mesmo atendente aparece como "Rafaela" (evento do lead) e "RAFAELA DOS REIS BARROS" (usuário). Junta pelo nome
 * igual (sem acento e caixa) ou pelo primeiro nome quando só um da equipe começa por ele.
 */
export function canonizador(equipe: string[]) {
  const nomes = equipe.map((n) => n.trim()).filter(Boolean);
  const completos = nomes.filter((n) => norm(n).includes(' '));
  const porNome = new Map(completos.map((n) => [norm(n), n] as const));
  const porPrimeiro = new Map<string, string[]>();
  for (const n of completos) { const p = norm(n).split(' ')[0]; porPrimeiro.set(p, [...(porPrimeiro.get(p) ?? []), n]); }
  const simples = new Map<string, string>(); // nome de uma palavra só que não casa com ninguém: a 1ª grafia vale para as outras
  for (const n of nomes) if (!norm(n).includes(' ') && !simples.has(norm(n))) simples.set(norm(n), n);
  return (nome: string) => {
    const k = norm(nome); if (!k) return nome.trim();
    const igual = porNome.get(k); if (igual) return igual;
    if (!k.includes(' ')) { const c = porPrimeiro.get(k); if (c?.length === 1) return c[0]; return simples.get(k) ?? nome.trim(); }
    return nome.trim();
  };
}

/** Pessoas que mexeram em card nos últimos dias (entram na lista mesmo sem ser atendente cadastrado: ex. a gestora, que é admin). */
export function pessoasRecentes(est: EstadoFunis, leads: Lead[], ate: string, dias = 30): string[] {
  const de = somaDia(ate, -dias), out = new Set<string>();
  const leadDoCard = new Map(leads.filter((l) => l.cardId).map((l) => [l.cardId as string, l] as const));
  for (const a of est.atribuicoes) {
    const l = leadDoCard.get(a.cardId);
    for (let i = 1; i < a.historico.length; i++) {
      const m = a.historico[i], d = diaBRT(m.em); if (d < de || d > ate) continue;
      const p = quemMoveu(m.por ?? '', m.em, l); if (p) out.add(p);
    }
  }
  return [...out];
}

/** Pessoa que fez o movimento; null = sistema. "CRM (lead)": o card seguiu o lead, vale quem mexeu no lead naquele minuto. */
function quemMoveu(por: string, em: string, l: Lead | undefined): string | null {
  const p = por.trim();
  if (ehDoTime(p)) return p;
  if (/^crm \(lead\)$/i.test(p) && l) {
    const t = Date.parse(em);
    const ev = [...l.eventos].reverse().find((e) => { const q = Date.parse(e.quando); return q <= t + 60_000 && q >= t - 10 * 60_000 && ehDoTime(e.atendente); });
    if (ev?.atendente) return ev.atendente.trim();
  }
  return null;
}
/** rótulo do sistema para a lista detalhada (de onde veio o movimento automático) */
function origemSistema(por: string): string {
  const p = por.trim();
  if (/^crm \(lead\)$/i.test(p)) return 'card seguiu o lead';
  if (/prazo/i.test(p)) return 'prazo da coluna';
  if (/no-?show/i.test(p)) return 'rotina do No-show';
  if (/confer|clinilink/i.test(p)) return 'conferência do Clinilink';
  return p ? p.replace(/^CRM \((.*)\)$/i, '$1') : 'automático';
}

/** p paciente, c código, f pipeline, col coluna de hoje, u unidade, v valor, r quem trabalha, l lead da V2 (null = card sem lead) */
type CardInfo = { p: string; c: string | null; f: string; col: string; u: string; v: number; r: string | null; l: string | null };
type Num = { n: number; v: number; ids: string[] };
const num = (): Num => ({ n: 0, v: 0, ids: [] });
const soma = (x: Num, id: string, v: number) => { x.n++; x.v += v; x.ids.push(id); };

export function relatorioDiario(est: EstadoFunis, leads: Lead[], equipeBase: string[], filtro: FiltroRelatorio, agora = new Date()) {
  const hoje = diaBRT(agora);
  const dia = diaValido(filtro.dia) && filtro.dia <= hoje ? filtro.dia : hoje;
  const ini = inicioDoDia(dia), fim = ini + 86_400_000;
  const unidade = filtro.unidade?.trim() || '';
  const funis = est.funis.filter((f) => !f.oculto);
  const leadDoCard = new Map(leads.filter((l) => l.cardId).map((l) => [l.cardId as string, l] as const));
  const equipe = [...new Set([...equipeBase, ...pessoasRecentes(est, leads, dia)].map((n) => n.trim()).filter((n) => n && ehDoTime(n)))];
  const canon = canonizador(equipe);
  const equipeC = [...new Set(equipe.map(canon))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const usuario = filtro.usuario?.trim() ? canon(filtro.usuario) : '';

  // quem trabalha o card: responsável do card; sem ele, o atendente do lead; sem ele, quem fez o último contato (igual ao Placar)
  const respDo = (a: Atribuicao): string | null => {
    const r0 = est.extras[a.cardId]?.responsavel, l = leadDoCard.get(a.cardId);
    if (r0 && ehDoTime(r0)) return canon(r0);
    if (l?.atendente && ehDoTime(l.atendente)) return canon(l.atendente);
    const c = l ? [...l.eventos].reverse().find((e) => e.tipo === 'contato' && ehDoTime(e.atendente))?.atendente : undefined;
    return c ? canon(c) : null;
  };
  const cards: Record<string, CardInfo> = {};
  const info = (f: Funil, a: Atribuicao) => {
    if (!cards[a.cardId]) cards[a.cardId] = { p: a.ultimoSnapshot.paciente, c: a.ultimoSnapshot.codigo ?? null, f: f.nome, col: etapaHist(f, a.stageId)?.label ?? '?', u: unidadeDe(a), v: valorExibido(a, est.extras[a.cardId]), r: respDo(a), l: leadDoCard.get(a.cardId)?.id ?? null };
    return cards[a.cardId];
  };
  const naUnidade = (a: Atribuicao) => !unidade || unidadeDe(a) === unidade;
  const unidades = new Set<string>();

  // ---------------------------------------------------------------- conversões (mesma regra do Mapa de conversão)
  const conversoesDoDia = (d: string) => {
    const out: { cardId: string; tipo: 'ativo' | 'organico' | 'recuperado'; quem: string; valor: number; unidade: string; hora: string; f: Funil; a: Atribuicao }[] = [];
    for (const f of funis) for (const a of visiveis(f, est.atribuicoes)) {
      const e = etapaDe(f, a.stageId); if (!e) continue;
      const c = classeDaEtapa(e.label);
      const tipo = c === 'ganho_ativo' ? 'ativo' : c === 'ganho_organico' ? 'organico' : c === 'recuperado' ? 'recuperado' : null;
      if (!tipo || diaBRT(a.enteredAt) !== d || !naUnidade(a)) continue;
      const mov = [...a.historico].reverse().find((m) => stageIdDoHistorico(m) === a.stageId);
      const moveu = mov ? quemMoveu(mov.por ?? '', mov.em, leadDoCard.get(a.cardId)) : null;
      const quem = tipo === 'organico' ? (moveu ? canon(moveu) : SISTEMA) : (respDo(a) ?? (moveu ? canon(moveu) : SISTEMA));
      out.push({ cardId: a.cardId, tipo, quem, valor: valorExibido(a, est.extras[a.cardId]), unidade: unidadeDe(a), hora: horaBRT(a.enteredAt), f, a });
    }
    return out.filter((c) => !usuario || c.quem === usuario);
  };
  const conv = conversoesDoDia(dia);
  for (const c of conv) info(c.f, c.a);
  const ontem = conversoesDoDia(somaDia(dia, -1)).filter((c) => c.tipo !== 'recuperado');
  const tot = { ativo: num(), organico: num(), total: num(), recuperado: num() };
  for (const c of conv) { soma(tot[c.tipo], c.cardId, c.valor); if (c.tipo !== 'recuperado') soma(tot.total, c.cardId, c.valor); }

  // ---------------------------------------------------------------- movimentos do dia e funil reconstruído
  type MovDia = { cardId: string; hora: string; em: string; quem: string | null; sis: string | null; de: string | null; para: string; noshow: boolean; valor: number };
  const movs: MovDia[] = [];
  type Col = { id: string; label: string; cor: string; final: boolean; classe: Classe; inicio: string[]; agora: string[]; entraram: string[]; sairam: string[]; para: Record<string, string[]>; parado: number; criados: string[] };
  const pipes: { id: string; nome: string; dimensao: string; colunas: Col[] }[] = [];
  const parados: string[] = [];
  const chegaramAoFim = new Set<string>(); // cards de orçamento que entraram numa coluna final (taxa de conversão)
  for (const f of funis) {
    const noshow = f.dimensao === 'agendamento';
    const temGanho = f.stages.some((s) => { const c = classeDaEtapa(s.label); return c === 'ganho_ativo' || c === 'ganho_organico'; });
    const cols = new Map<string, Col>(f.stages.map((s) => { const c = classeDaEtapa(s.label); return [s.id, { id: s.id, label: s.label, cor: s.color, final: final(c), classe: c, inicio: [], agora: [], entraram: [], sairam: [], para: {}, parado: 0, criados: [] }]; }));
    const col = (id: string | null) => (id ? cols.get(id) : undefined);
    const rot = (id: string | null) => (id ? etapaHist(f, id)?.label ?? '?' : null);
    for (const a of visiveis(f, est.atribuicoes)) {
      unidades.add(unidadeDe(a)); // as opções do filtro não dependem do filtro escolhido
      if (!naUnidade(a)) continue;
      const h = a.historico, l = leadDoCard.get(a.cardId);
      let s0: string | null = null, s1: string | null = null, em1 = '';
      for (const m of h) { const t = Date.parse(m.em); if (t < ini) s0 = stageIdDoHistorico(m); if (t < fim) { s1 = stageIdDoHistorico(m); em1 = m.em; } }
      const doUsuario = !usuario || respDo(a) === usuario;
      const v = valorExibido(a, est.extras[a.cardId]);
      // movimentos do dia (o 1º registro do histórico é a entrada do card no funil: entra na coluna, mas não é movimentação de ninguém)
      for (let i = 0; i < h.length; i++) {
        const m = h[i], t = Date.parse(m.em); if (t < ini || t >= fim) continue;
        const para = stageIdDoHistorico(m), de = i > 0 ? stageIdDoHistorico(h[i - 1]) : null;
        if (de === para) continue;
        if (doUsuario) {
          const cd = col(de), cp = col(para);
          if (cd && de) { cd.sairam.push(a.cardId); (cd.para[rot(para) ?? '?'] ??= []).push(a.cardId); }
          if (cp) { cp.entraram.push(a.cardId); if (!de) cp.criados.push(a.cardId); }
          if (temGanho && cp?.classe === 'perda') chegaramAoFim.add(a.cardId); // convertidos entram abaixo, pela regra do Mapa
        }
        if (i === 0) continue;
        const p = quemMoveu(m.por ?? '', m.em, l), quem = p ? canon(p) : null;
        if (usuario && quem !== usuario) continue;
        movs.push({ cardId: a.cardId, hora: horaBRT(m.em), em: m.em, quem, sis: quem ? null : origemSistema(m.por ?? ''), de: rot(de), para: rot(para) ?? '?', noshow, valor: v });
        info(f, a);
      }
      if (!doUsuario) continue;
      const c0 = col(s0), c1 = col(s1);
      if (c0 && !c0.final) c0.inicio.push(a.cardId);
      // coluna final: só o que chegou no dia (o acumulado de meses não interessa ao relatório diário)
      if (c1 && (!c1.final || diaBRT(em1) === dia)) {
        c1.agora.push(a.cardId); c1.parado += v; info(f, a);
        if (!c1.final && em1 && diffDia(diaBRT(em1), dia) > 7) parados.push(a.cardId);
      }
    }
    pipes.push({ id: f.id, nome: f.nome, dimensao: f.dimensao, colunas: [...cols.values()] });
  }
  const convIds = new Set([...tot.ativo.ids, ...tot.organico.ids]);
  const fimDoDia = new Set([...chegaramAoFim, ...convIds]);

  // ---------------------------------------------------------------- por usuário e por unidade
  type Linha = { nome: string; ativo: Num; organico: Num; total: Num; movs: number; sistema: boolean };
  const linhas = new Map<string, Linha>();
  const L = (nome: string) => { let x = linhas.get(nome); if (!x) { x = { nome, ativo: num(), organico: num(), total: num(), movs: 0, sistema: nome === SISTEMA }; linhas.set(nome, x); } return x; };
  for (const n of equipeC) if (!usuario || n === usuario) L(n);
  if (!usuario) L(SISTEMA);
  for (const c of conv) { if (c.tipo === 'recuperado') continue; const x = L(c.quem); soma(x[c.tipo], c.cardId, c.valor); soma(x.total, c.cardId, c.valor); }
  for (const m of movs) L(m.quem ?? SISTEMA).movs++;
  const ordemLinhas = [...linhas.values()].sort((a, b) => Number(a.sistema) - Number(b.sistema) || b.total.v - a.total.v || b.movs - a.movs || a.nome.localeCompare(b.nome, 'pt-BR'));
  const porUnidade = new Map<string, { ativo: Num; organico: Num; total: Num }>();
  for (const c of conv) { if (c.tipo === 'recuperado') continue; let x = porUnidade.get(c.unidade); if (!x) { x = { ativo: num(), organico: num(), total: num() }; porUnidade.set(c.unidade, x); } soma(x[c.tipo], c.cardId, c.valor); soma(x.total, c.cardId, c.valor); }

  // movimentações agrupadas por quem e por "de → para"
  const grupos = new Map<string, Map<string, { n: number; ids: string[]; noshow: boolean; de: string; para: string }>>();
  for (const m of movs) {
    const q = m.quem ?? SISTEMA; let g = grupos.get(q); if (!g) { g = new Map(); grupos.set(q, g); }
    const k = `${m.noshow ? 'ns' : 'or'}|${m.de}|${m.para}`; let x = g.get(k); if (!x) { x = { n: 0, ids: [], noshow: m.noshow, de: m.de ?? '—', para: m.para }; g.set(k, x); }
    x.n++; x.ids.push(m.cardId);
  }
  const quemFez = ordemLinhas.map((x) => ({ nome: x.nome, sistema: x.sistema, total: x.movs, oque: [...(grupos.get(x.nome)?.values() ?? [])].sort((a, b) => b.n - a.n) }))
    .filter((x) => !x.sistema || x.total > 0 || !usuario);

  // ---------------------------------------------------------------- mensagens do CRM no dia
  type Envio = { leadId: string; cardId: string | null; paciente: string; hora: string; tipo: string; sit: 'enviada' | 'respondida' | 'falhou'; auto: boolean };
  const envios: Envio[] = [];
  const tipoMsg = (l: Lead, n: number) => (l.fonte === 'noshow' ? 'No-show' : TITULO_MSG.get(n) ?? `Msg ${n || '?'}`);
  for (const l of leads) {
    if (l.demo) continue;
    if (unidade && ((l.unidade ?? '').trim() || 'Sem unidade') !== unidade) continue;
    const evs = [...l.eventos].sort((x, y) => x.quando.localeCompare(y.quando));
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i], t = Date.parse(e.quando); if (t < ini || t >= fim) continue;
      const base = { leadId: l.id, cardId: l.cardId ?? null, paciente: l.nome, hora: horaBRT(e.quando) };
      if (e.tipo === 'contato' && ehEnvio(e.texto)) {
        let resp = false;
        for (let j = i + 1; j < evs.length; j++) { const x = evs[j]; if (x.tipo === 'contato' && ehEnvio(x.texto)) break; if (x.tipo === 'resposta') { resp = true; break; } }
        envios.push({ ...base, tipo: tipoMsg(l, e.msg ?? 0), sit: resp ? 'respondida' : 'enviada', auto: e.auto === true });
      } else if (e.tipo === 'nota' && e.texto.startsWith(PREFIXO_RECUSA)) {
        envios.push({ ...base, tipo: tipoMsg(l, parseInt(e.texto.slice(PREFIXO_RECUSA.length), 10) || 0), sit: 'falhou', auto: true });
      }
    }
  }
  const ORDEM_MSG = ['Primeiro contato', 'Nova tentativa', 'Desconto', 'Encerramento', 'No-show'];
  const porTipo = new Map<string, { tipo: string; disparadas: string[]; responderam: string[]; falharam: string[] }>(ORDEM_MSG.map((t) => [t, { tipo: t, disparadas: [], responderam: [], falharam: [] }]));
  for (const e of envios) {
    let x = porTipo.get(e.tipo); if (!x) { x = { tipo: e.tipo, disparadas: [], responderam: [], falharam: [] }; porTipo.set(e.tipo, x); }
    x.disparadas.push(e.leadId); if (e.sit === 'respondida') x.responderam.push(e.leadId); if (e.sit === 'falhou') x.falharam.push(e.leadId);
  }
  const leadsInfo: Record<string, { p: string; card: string | null }> = {};
  for (const e of envios) leadsInfo[e.leadId] = { p: e.paciente, card: e.cardId };

  const semMov = quemFez.filter((x) => !x.sistema && x.total === 0).map((x) => x.nome);
  return {
    dia, hoje, unidade: unidade || null, usuario: usuario || null, geradoEm: agora.toISOString(),
    filtros: { unidades: [...unidades].sort(), equipe: equipeC },
    conversao: {
      ativo: tot.ativo, organico: tot.organico, total: tot.total, recuperado: tot.recuperado,
      ontem: { n: ontem.length, v: ontem.reduce((s, c) => s + c.valor, 0) },
      taxa: { convertidos: convIds.size, chegaram: fimDoDia.size, ids: [...fimDoDia] },
      linhas: ordemLinhas,
      unidades: [...porUnidade.entries()].map(([u, x]) => ({ unidade: u, ...x })).sort((a, b) => b.total.v - a.total.v),
    },
    atencao: { semMovimentacao: semMov, falhas: envios.filter((e) => e.sit === 'falhou').map((e) => e.leadId), parados },
    funil: pipes.map((p) => ({ ...p, colunas: p.colunas.map((c) => ({ id: c.id, label: c.label, cor: c.cor, final: c.final, classe: c.classe, inicio: c.inicio, agora: c.agora, entraram: c.entraram, sairam: c.sairam, criados: c.criados, para: Object.entries(c.para).map(([para, ids]) => ({ para, ids })).sort((a, b) => b.ids.length - a.ids.length), parado: c.parado })) })),
    mensagens: { total: envios.length, pelaEquipe: envios.filter((e) => !e.auto).length, tipos: [...porTipo.values()], lista: envios.sort((a, b) => a.hora.localeCompare(b.hora)) },
    movimentacoes: { equipe: movs.filter((m) => m.quem).length, sistema: movs.filter((m) => !m.quem).length, quem: quemFez, lista: movs.sort((a, b) => a.em.localeCompare(b.em)).map(({ em: _e, ...m }) => m) },
    cards, leads: leadsInfo,
  };
}
