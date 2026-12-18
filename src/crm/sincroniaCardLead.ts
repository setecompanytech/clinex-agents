import type { Estado } from './banco.js';
import { acompanharCard, acompanharCardTrabalho, aplicar, ultimoMovimentoDoLead, vistaDoLead, type EventoLead, type Lead } from './motor.js';
import { etapaDoItem, itemDaEtapa } from './conferencia.js';
import type { Status } from './modelo.js';
import { classeDaEtapa, etapaDe, moverCard, valorExibido } from './pipeline/regras.js';
import type { Atribuicao, Etapa, Funil } from './pipeline/tipos.js';
import { chaveFone } from './whatsapp.js';

/** Começo da nota do card de no-show que não recebeu o convite porque o mesmo número já tinha recebido por outro card. */
export const NOTA_CONVITE_IRMAO = 'Convite de no-show já enviado a este número pelo card de ';

/**
 * O lead (telas Hoje, Leads, Funil) e o card (quadro de Pipelines) são o mesmo orçamento: o que acontece em um precisa
 * aparecer no outro. Vale o que foi mudado por último:
 *  - card movido depois da última mudança do lead  -> o lead acompanha (convertido, agendado, descartado, em negociação);
 *  - lead mudado depois do último movimento do card -> o card vai para a etapa correspondente.
 * Idempotente: se os dois já dizem a mesma coisa, não faz nada. Chame depois de qualquer mudança em um dos lados.
 */

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const MUDANCAS = new Set(['etapa', 'agendamento', 'descarte', 'recepcao', 'comparecimento']);

/** O status que uma etapa do card representa para o lead (null = etapa de trabalho, que não muda o status). */
export function statusDaEtapa(e: Etapa): Status | null {
  const c = classeDaEtapa(e.label);
  if (c === 'ganho_ativo') return 'convertido_ativo';
  if (c === 'ganho_organico') return 'convertido_organico';
  if (c === 'agendado') return 'agendado';
  if (c === 'perda') return 'descarte';
  if (c === 'aberto' && /em negociacao/.test(norm(e.label))) return 'negociacao';
  return null;
}

/** A etapa do funil que corresponde a um status do lead (null = o lead não tem etapa própria no funil). */
export function etapaDoStatus(f: Funil, s: Status): Etapa | undefined {
  const por = (fn: (e: Etapa) => boolean) => f.stages.find(fn);
  switch (s) {
    case 'convertido_ativo': return por((e) => classeDaEtapa(e.label) === 'ganho_ativo');
    case 'convertido_organico': return por((e) => classeDaEtapa(e.label) === 'ganho_organico');
    case 'agendado': return por((e) => classeDaEtapa(e.label) === 'agendado');
    case 'negociacao': return por((e) => /em negociacao/.test(norm(e.label)));
    case 'descarte': return por((e) => /descart/.test(norm(e.label))) ?? por((e) => classeDaEtapa(e.label) === 'perda');
    default: return undefined;
  }
}

/** Nomes que não são uma pessoa do time: o sistema, a IA, o WhatsApp, o acesso mestre compartilhado. */
const NAO_PESSOA = new Set(['', 'ia', 'whatsapp', 'crm', 'crm (lead)', 'painel', 'sistema', 'acesso mestre', 'painel (api)', 'conferência (fluxo)', 'conferência clinilink', 'disjuntor']);
export const ehPessoa = (nome?: string) => !NAO_PESSOA.has((nome ?? '').trim().toLowerCase());
/** O que conta como "movimentar o lead": contato, resposta, mudança de etapa, agendamento, retorno, descarte, comparecimento e recepção. */
const MOVIMENTOS = new Set(['contato', 'resposta', 'etapa', 'agendamento', 'retorno', 'descarte', 'comparecimento', 'recepcao']);

/**
 * Responsável = a PRIMEIRA pessoa que movimentou o lead: o autor do primeiro movimento feito por uma pessoa, olhando os
 * eventos do lead e os movimentos do card no Pipelines (o 1º registro do histórico do card é a entrada dele, não um movimento).
 * Quem já tem responsável definido nunca é trocado. Null se ninguém (de verdade) mexeu ainda.
 */
export function primeiroResponsavel(l: Lead, a?: Atribuicao): string | null {
  let melhor: { t: number; nome: string } | null = null;
  const ver = (quando: string, nome?: string) => { const t = Date.parse(quando); if (t && ehPessoa(nome) && (!melhor || t < melhor.t)) melhor = { t, nome: nome!.trim() }; };
  for (const e of l.eventos as EventoLead[]) if (MOVIMENTOS.has(e.tipo)) ver(e.quando, e.atendente);
  if (a) for (const m of a.historico.slice(1)) ver(m.em, m.por);
  return (melhor as { nome: string } | null)?.nome ?? null;
}

const quandoDoLead = (l: Lead) => l.eventos.reduce((m, e) => (MUDANCAS.has(e.tipo) ? Math.max(m, Date.parse(e.quando) || 0) : m), 0);
/** Um card que nunca saiu da entrada não conta como "movido": o horário dele é só o da ingestão. */
const quandoDoCard = (a: Atribuicao) => (a.historico.length > 1 ? Date.parse(a.enteredAt) || 0 : 0);

/**
 * Valor do lead = valor do card (enxugamento v4, 17/12/2026: "adicionar um jeito de editar o valor do lead" e o número igual em todas as telas).
 * O Kanban mostra o valor negociado do card (senão o do Clinilink); a V2 e o Painel geral usam o valor do lead. Editar um passa a editar o outro.
 * Igual ao do Clinilink = sem valor negociado (o card volta a seguir o orçamento).
 */
export function valorDoLeadNoCard(estado: Estado, l: Lead, por: string | undefined, agora: Date): void {
  if (!l.cardId) return;
  const P = estado.pipelines;
  const a = P.atribuicoes.find((x) => x.cardId === l.cardId);
  if (!a) return;
  const x = P.extras[l.cardId] ?? {};
  const v = l.valor === a.ultimoSnapshot.valor ? undefined : l.valor;
  if (v === x.valorNegociado) return;
  x.valorNegociado = v; x.valorNegociadoPor = v === undefined ? undefined : por; x.valorNegociadoEm = v === undefined ? undefined : agora.toISOString();
  P.extras[l.cardId] = x;
}
/** O outro sentido: o valor negociado do card (aba do card no Kanban) vira o valor do lead dele. */
export function valorDoCardNoLead(estado: Estado, cardId: string, por: string | undefined, agora: Date): void {
  const a = estado.pipelines.atribuicoes.find((y) => y.cardId === cardId), l = estado.leads.find((y) => y.cardId === cardId);
  if (!a || !l) return;
  const nv = valorExibido(a, estado.pipelines.extras[cardId]);
  if (l.valor !== nv) aplicar(l, { tipo: 'editar', campos: { valor: nv }, atendente: por }, agora);
}

export function alinharCardsELeads(estado: Estado, agora: Date): { leads: number; cards: number } {
  let leads = 0, cards = 0;
  const atribs = new Map(estado.pipelines.atribuicoes.map((a) => [a.cardId, a]));
  // mesmo número com mais de uma falta (a mesma pessoa em vários exames, ou alguém da família que marcou para outros): a IA manda o
  // convite uma vez só (não repete o modelo ao número em 24 h). Os outros cards andam junto, com uma nota dizendo por qual card foi.
  const conviteDoNumero = new Map<string, { nome: string; t: number }>();
  for (const o of estado.leads) if (o.fonte === 'noshow') for (const e of o.eventos) if (e.tipo === 'contato' && e.passo === 'noshow') {
    const t = Date.parse(e.quando) || 0, k = chaveFone(o.telefone);
    if (agora.getTime() - t < 24 * 3_600_000 && !(conviteDoNumero.get(k)?.t ?? 0)) conviteDoNumero.set(k, { nome: o.nome, t });
  }
  for (const l of estado.leads) {
    if (l.fonte === 'noshow') {
      // o card deles é do funil No-show e não acompanha o Fluxo; só sai da primeira coluna quando o convite de reagendar foi enviado
      const c = l.cardId ? atribs.get(l.cardId) : undefined, fn = c && estado.pipelines.funis.find((x) => x.id === c.funilId);
      if (c && fn && c.caseStatus === 'aberto' && fn.stages[1] && c.stageId === fn.stages[0].id) {
        const irmao = !l.eventos.some((e) => e.tipo === 'contato') ? conviteDoNumero.get(chaveFone(l.telefone)) : undefined;
        if (irmao && !l.eventos.some((e) => e.tipo === 'nota' && e.texto.startsWith(NOTA_CONVITE_IRMAO))) {
          aplicar(l, { tipo: 'nota', texto: `${NOTA_CONVITE_IRMAO}${irmao.nome} (mesmo telefone). A IA não manda a mesma mensagem duas vezes ao número.`, atendente: 'CRM' } as never, agora); leads++;
        }
        if (irmao || l.eventos.some((e) => e.tipo === 'contato' && e.passo === 'noshow')) {
          try { if (moverCard(c, fn, fn.stages[1].id, agora, { por: 'CRM (lead)', manual: false })) cards++; } catch { /* o card fica onde está */ }
        }
      }
      continue;
    }
    const a = l.cardId ? atribs.get(l.cardId) : undefined;
    if (!a || a.caseStatus === 'removido') continue;
    const f = estado.pipelines.funis.find((x) => x.id === a.funilId);
    const etapa = f && etapaDe(f, a.stageId);
    if (!f || !etapa) continue;
    const doCard = statusDaEtapa(etapa);
    if (doCard !== l.status) {
    // card que só foi para a coluna acompanhando o lead ("CRM (lead)") não manda no lead: o encerramento leva o card para "Sem retorno"
    // (coluna de perda) e o lead era descartado 10 min depois, antes da msg 4 sair (17/12/2026: só 17 de 611 descartes tinham a msg 4)
    const ecoDoLead = a.historico[a.historico.length - 1]?.por === 'CRM (lead)';
    const tCard = ecoDoLead ? 0 : quandoDoCard(a), tLead = quandoDoLead(l);
    if (tCard > 0 && tCard >= tLead) {
      const por = a.historico[a.historico.length - 1]?.por;
      if (doCard && acompanharCard(l, doCard, agora, etapa.label, ehPessoa(por) ? por : undefined)) leads++;
    } else if (tLead > tCard) {
      const alvo = etapaDoStatus(f, l.status);
      // o card já está na coluna que a visão do lead pede (ex.: Retorno personalizado de lead em negociação com data combinada): não leva
      // para a coluna do status, senão o alinhamento das colunas de trabalho (abaixo) devolve o card e ele vai e volta a cada rodada
      // (laço de 17-18/12/2026: um card fez ~600 movimentos entre Retorno personalizado e Em negociação).
      const v0 = vistaDoLead(l, agora).item, jaNoItem = itemDaEtapa(etapa.label) === (v0 === 'reativacao' ? 'descarte' : v0);
      try { if (alvo && !jaNoItem && alvo.id !== a.stageId && moverCard(a, f, alvo.id, agora, { por: 'CRM (lead)', manual: false, forcar: true })) cards++; }
      catch { /* o card fica onde está */ }
    }
    }
    // colunas de trabalho (Em aberto, Primeiro contato, Nova tentativa, Desconto...): vale quem mudou por último.
    // Card arrastado pela equipe depois do último movimento do lead -> o Fluxo acompanha o card; senão o card vai para onde o Fluxo diz.
    const e2 = etapaDe(f, a.stageId), cardItem = e2 ? itemDaEtapa(e2.label) : null;
    const item0 = vistaDoLead(l, agora).item, leadItem = item0 === 'reativacao' ? 'descarte' : item0;
    if (!cardItem || cardItem === leadItem) continue;
    const humano = a.manual && a.historico.length > 1 ? Date.parse(a.enteredAt) || 0 : 0;
    if (humano > ultimoMovimentoDoLead(l) && acompanharCardTrabalho(l, cardItem, agora, e2!.label, ehPessoa(a.historico[a.historico.length - 1]?.por) ? a.historico[a.historico.length - 1]?.por : undefined)) { leads++; continue; }
    const destino = etapaDoItem(f, leadItem);
    try { if (destino && destino.id !== a.stageId && moverCard(a, f, destino.id, agora, { por: 'CRM (lead)', manual: false, forcar: true })) cards++; }
    catch { /* o card fica onde está */ }
  }
  return { leads, cards };
}

/**
 * Define o responsável dos leads que ainda não têm: a primeira pessoa que os movimentou (ver primeiroResponsavel). Roda junto
 * com o alinhamento card e lead, então vale para o que já existe e para tudo que acontecer daqui para frente. Devolve quantos
 * leads ganharam responsável (quem chama salva se for maior que zero).
 */
export function atribuirResponsaveis(estado: Estado): number {
  const atribs = new Map(estado.pipelines.atribuicoes.map((a) => [a.cardId, a]));
  let n = 0;
  for (const l of estado.leads) {
    if (l.atendente?.trim()) continue;
    const quem = primeiroResponsavel(l, l.cardId ? atribs.get(l.cardId) : undefined);
    if (quem) { l.atendente = quem; n++; }
  }
  return n;
}
