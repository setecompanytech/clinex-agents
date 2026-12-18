import type { Estado } from './banco.js';
import { diaDoInstante, diffDias, encerrarPorPrazo, hojeDe, horaDe, noShowEmSemRetorno, type Lead } from './motor.js';
import { chaveDaEtapa } from './noshow.js';
import { atrasado, diaBRT, diasNaEtapa, etapaDe, moverCard } from './pipeline/regras.js';
import { alinharCardsELeads } from './sincroniaCardLead.js';

/**
 * Prazo da coluna (pedido de 18/12/2026: "todos os leads de orçamentos em aberto e no-show batendo com a cadência; passou do prazo,
 * arrasta para a próxima etapa"). O "fora" do Kanban conta pelo dia em que o card ENTROU na coluna; o motor contava pelo relógio do lead,
 * que o vai-e-volta de 16-17/12 reiniciou. Resultado: 126 cards acima do prazo e parados (58 em Em negociação há 11 a 31 dias, 2 no
 * Desconto há 11 dias, 66 na Retomada 1 do No-show há até 25 dias). Agora, pelo mesmo relógio do Kanban (atrasado() de regras.ts):
 *  - Orçamentos, Nova tentativa / Desconto / Em negociação acima do prazo -> Sem retorno no encerramento (msg 4 hoje às 16h; D8 descarta);
 *  - No-show, Retomada 1 acima do prazo -> Sem Retorno, e o lead entra na cadência do no-show (msg 2/msg 4, depois Perdido).
 * Espera quem respondeu hoje ou ontem (o encerramento não vai para quem está conversando) e quem tem retorno combinado de hoje em diante.
 * Em aberto e Primeiro contato andam pela régua do motor (D1, D2). Só das 8h às 15h, para a mensagem do dia ainda sair no mesmo dia.
 */
const POR = 'CRM (prazo da coluna)';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = (iso: string) => { const d = diaBRT(iso); return `${d.slice(8, 10)}/${d.slice(5, 7)}`; };

export type Espera = { cardId: string; motivo: 'conversando' | 'retorno combinado' | 'status' };

export function prazoDasColunas(est: Estado, agora: Date, esperas?: Espera[]): number {
  const hoje = hojeDe(agora), h = horaDe(agora).h;
  if (h < 8 || h >= 15) return 0;
  const leadDoCard = new Map(est.leads.filter((l) => l.cardId && !l.demo).map((l) => [l.cardId as string, l] as const));
  const conversando = (l: Lead) => l.eventos.some((e) => e.tipo === 'resposta' && diffDias(diaDoInstante(e.quando), hoje) <= 1);
  const combinado = (l: Lead) => !!l.retornoData && l.retornoData >= hoje;
  const espera = (cardId: string, motivo: Espera['motivo']) => { esperas?.push({ cardId, motivo }); };
  let n = 0;
  for (const f of est.pipelines.funis) {
    if (f.oculto || (f.dimensao !== 'orcamento' && f.dimensao !== 'agendamento')) continue;
    const ns = f.dimensao === 'agendamento';
    const semRet = ns ? f.stages.find((s) => chaveDaEtapa(s.label) === 'semretorno') : undefined;
    for (const a of est.pipelines.atribuicoes) {
      if (a.funilId !== f.id || a.caseStatus === 'removido' || !atrasado(a, f, agora)) continue;
      const e = etapaDe(f, a.stageId);
      if (!e) continue;
      const l = leadDoCard.get(a.cardId);
      const dias = diasNaEtapa(a, agora);
      const txt = `Prazo da coluna ${e.label} no Kanban (${e.cadenciaDias} ${e.cadenciaDias === 1 ? 'dia' : 'dias'}): ${dias} dias na coluna desde ${fmt(a.enteredAt)}.`;
      if (!ns) {
        if (!/nova tentativa|desconto|em negociacao/.test(norm(e.label))) continue;
        if (!l || l.noShow || l.fonte === 'noshow') continue;
        if (conversando(l)) { espera(a.cardId, 'conversando'); continue; }
        if (combinado(l)) { espera(a.cardId, 'retorno combinado'); continue; }
        if (encerrarPorPrazo(l, agora, `${txt} Seguiu para Sem retorno: o encerramento (msg 4) sai hoje.`)) n++;
        else espera(a.cardId, 'status');
        continue;
      }
      if (chaveDaEtapa(e.label) !== 'retomada' || !semRet) continue;
      if (l) {
        if (conversando(l)) { espera(a.cardId, 'conversando'); continue; }
        if (combinado(l)) { espera(a.cardId, 'retorno combinado'); continue; }
        if (l.status !== 'negociacao') { espera(a.cardId, 'status'); continue; }
      }
      try { if (!moverCard(a, f, semRet.id, agora, { por: POR, manual: false })) continue; } catch { continue; }
      if (l) noShowEmSemRetorno(l, agora, `${txt} O card seguiu para Sem Retorno.`);
      n++;
    }
  }
  if (n) alinharCardsELeads(est, agora); // o card de orçamento vai atrás do lead (Sem retorno) na mesma rodada
  return n;
}
