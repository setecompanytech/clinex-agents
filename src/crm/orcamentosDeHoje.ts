import type { Estado } from './banco.js';
import { funilDestino } from './pipeline/ingestao.js';
import { diaBRT, topo } from './pipeline/regras.js';

/**
 * Pedido de 17/12/2026: orçamento criado HOJE nunca fica no Pipeline durante o dia (a rotina agora busca só até ontem, ver
 * janelaOrcamentos). Os que entraram antes dessa regra (a janela ia até hoje) saem do Em aberto: card e lead são tirados, e a
 * rotina da madrugada os traz de volta com o mesmo id (o lead nasce de novo pelo idDoLead, com o mesmo D0), como se a regra
 * sempre tivesse valido: entram no Em aberto do dia seguinte e a Msg 1 sai às 08:30 do D1, como antes.
 * Só sai o que ninguém tocou: card da rotina, ainda no Em aberto, sem movimento, sem contato, follow-up, anotação ou valor
 * negociado, e lead sem mensagem, etiqueta nem mudança. O que alguém já trabalhou fica onde está.
 */
export function tirarOrcamentosDeHoje(estado: Estado, agora: Date): { cards: number; leads: number } {
  const P = estado.pipelines;
  if (!P.funis.some((f) => f.dimensao === 'orcamento')) return { cards: 0, leads: 0 };
  const f = funilDestino(P, 'orcamento', agora), t = topo(f), hoje = diaBRT(agora);
  const leadDo = new Map(estado.leads.filter((l) => l.cardId).map((l) => [l.cardId!, l]));
  const cards = new Set<string>(), leads = new Set<string>();
  for (const a of P.atribuicoes) {
    if (a.funilId !== f.id || a.stageId !== t.id || a.caseStatus !== 'aberto' || a.manual || a.historico.length !== 1) continue;
    const criado = a.originSnapshot.criadoEm;
    if (!criado || Number.isNaN(Date.parse(criado)) || diaBRT(criado) !== hoje) continue;
    const x = P.extras[a.cardId];
    if (x && (x.observacoesCrm || x.proximoContato || x.valorNegociado !== undefined)) continue;
    if (P.followups.some((y) => y.cardId === a.cardId) || P.contatos.some((y) => y.cardId === a.cardId)) continue;
    const l = leadDo.get(a.cardId);
    const intocado = !l || (l.fonte === 'clinilink' && l.status === 'aberto' && l.seqFase === 1 && l.eventos.every((e) => e.tipo === 'criado')
      && !l.etiquetas?.length && !Object.keys(l.autoRegras ?? {}).length && !l.itemForcado && !l.semDisparoAuto);
    if (!intocado) continue;
    cards.add(a.cardId); if (l) leads.add(l.id);
  }
  if (!cards.size) return { cards: 0, leads: 0 };
  for (let i = P.atribuicoes.length - 1; i >= 0; i--) { const a = P.atribuicoes[i]; if (a.funilId === f.id && cards.has(a.cardId)) P.atribuicoes.splice(i, 1); }
  for (let i = estado.leads.length - 1; i >= 0; i--) if (leads.has(estado.leads[i].id)) estado.leads.splice(i, 1);
  return { cards: cards.size, leads: leads.size };
}
