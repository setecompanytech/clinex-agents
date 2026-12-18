import type { Estado } from './banco.js';
import { descartarPorPrazo, diaDoInstante, diffDias, encerrarPorPrazo, hojeDe, horaDe, noShowEmSemRetorno, proximoPasso, type Lead } from './motor.js';
import { chaveDaEtapa } from './noshow.js';
import { atrasado, diaBRT, diasNaEtapa, etapaDe, moverCard } from './pipeline/regras.js';
import { alinharCardsELeads } from './sincroniaCardLead.js';
import type { Atribuicao, Funil } from './pipeline/tipos.js';

/**
 * Prazo da coluna (pedido de 18/12/2026: "todos os leads de orçamentos em aberto e no-show batendo com a cadência; passou do prazo,
 * arrasta para a próxima etapa"). O "fora" do Kanban conta pelo dia em que o card ENTROU na coluna; o motor contava pelo relógio do lead,
 * que o vai-e-volta de 16-17/12 reiniciou. Resultado: 126 cards acima do prazo e parados (58 em Em negociação há 11 a 31 dias, 2 no
 * Desconto há 11 dias, 66 na Retomada 1 do No-show há até 25 dias). Agora, pelo mesmo relógio do Kanban (atrasado() de regras.ts):
 *  - Orçamentos, Nova tentativa / Desconto / Em negociação acima do prazo -> Sem retorno no encerramento (msg 4 hoje às 16h; D8 descarta);
 *  - No-show, Retomada 1 acima do prazo -> Sem Retorno, e o lead entra na cadência do no-show (msg 2/msg 4, depois Perdido).
 * Espera quem respondeu hoje ou ontem (o encerramento não vai para quem está conversando) e quem tem retorno combinado de hoje em diante.
 * Em aberto e Primeiro contato andam pela régua do motor (D1, D2). Só das 8h às 15h, para a mensagem do dia ainda sair no mesmo dia.
 * Também (pedido de 18/12/2026, "o Sem retorno tem que sair no oitavo dia dessa coluna; leads sem retorno há 41 dias, tem que escoar"):
 *  - teto do Sem retorno: card no 8º dia da coluna Sem retorno (Orçamentos) ou Sem Retorno (No-show) -> Descarte / Perdido, motivo
 *    "Sem retorno", sem mensagem (o normal é sair no D8, um dia depois do encerramento; o teto pega quem travou);
 *  - régua vencida: lead de orçamento que cai em Sem retorno depois do D7 (ficou semanas em outra etapa) não recomeça a régua pela nova
 *    tentativa e o desconto: vai direto ao encerramento (msg 4 hoje) e o D8 descarta. Em 18/12, 74 leads de 15 a 44 dias estavam assim.
 */
const POR = 'CRM (prazo da coluna)';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = (iso: string) => { const d = diaBRT(iso); return `${d.slice(8, 10)}/${d.slice(5, 7)}`; };
const fmtD = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** dias no Sem retorno para o teto: sai no 8º dia da coluna */
export const TETO_SEM_RETORNO = 8;

export type Espera = { cardId: string; motivo: 'conversando' | 'retorno combinado' | 'status' };

const ROT: Record<string, string> = { aberto: 'Em aberto', sem_retorno: 'Sem retorno', negociacao: 'Em negociação', agendado: 'Agendado', convertido_ativo: 'Convertido ativo', convertido_organico: 'Convertido orgânico', descarte: 'Descarte' };

/**
 * Por que um card acima do prazo continua na coluna, em texto para a tela (pedido de 18/12/2026: "esse que tá aí, por que a automação
 * não levou pra frente? tem que ter uma justificativa"). Segue as MESMAS regras do prazoDasColunas abaixo, na mesma ordem. null = o card
 * não está acima do prazo.
 */
export function porQueParado(f: Funil, a: Atribuicao, l: Lead | undefined, agora: Date): string | null {
  const e = etapaDe(f, a.stageId);
  if (!e || a.caseStatus === 'removido') return null;
  const hoje = hojeDe(agora), ns = f.dimensao === 'agendamento', lbl = norm(e.label);
  const teto = (ns ? chaveDaEtapa(e.label) === 'semretorno' : /^sem retorno/.test(lbl)) && diasNaEtapa(a, agora) >= TETO_SEM_RETORNO;
  if (!teto && !atrasado(a, f, agora)) return null;
  if (!teto && !ns && !/nova tentativa|desconto|em negociacao/.test(lbl)) return `A coluna ${e.label} anda pela régua de mensagens, não pelo prazo: sai quando a próxima mensagem for enviada.`;
  if (!teto && ns && chaveDaEtapa(e.label) !== 'retomada') return 'No No-show a automação do prazo só move a Retomada 1.';
  if (!ns && !teto && !l) return 'Card sem lead no CRM: a automação não mexe nele. Mova o card à mão.';
  if (l && !ns && !teto && (l.noShow || l.fonte === 'noshow')) return 'Lead do No-show num card de Orçamentos: a automação não mexe. Confira à mão.';
  if (l) {
    const r = [...l.eventos].reverse().find((x) => x.tipo === 'resposta');
    if (r && diffDias(diaDoInstante(r.quando), hoje) <= 1) {
      const quando = diaDoInstante(r.quando) === hoje ? 'hoje' : 'ontem';
      return `Respondeu ${quando} às ${horaDe(new Date(r.quando)).h}h: a automação não tira da coluna quem está conversando. ${l.atendente ? `Responsável: ${l.atendente}, precisa responder.` : 'Está SEM RESPONSÁVEL: alguém precisa assumir o lead e responder.'}`;
    }
    if (l.retornoData && l.retornoData >= hoje) return `Retorno combinado com o paciente para ${fmtD(l.retornoData)}: espera a data.`;
    const ok = teto ? l.status === 'sem_retorno' || l.status === 'negociacao' || l.status === 'aberto' || l.status === 'descarte'
      : ns ? l.status === 'negociacao' : l.status === 'negociacao' || l.status === 'sem_retorno';
    if (!ok) return `O lead está em ${ROT[l.status] ?? l.status} e o card em ${e.label}: card e lead desalinhados, a automação não mexe. Mova o card à mão.`;
  }
  const h = horaDe(agora).h;
  if (h < 8 || h >= 15) return 'A automação do prazo roda das 8h às 15h: o card anda na próxima rodada, amanhã a partir das 8h.';
  return 'Vai andar na próxima rodada da automação (roda várias vezes ao dia, das 8h às 15h).';
}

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
    const perda = ns ? f.stages.find((s) => chaveDaEtapa(s.label) === 'perdido') : f.stages.find((s) => /^descart/.test(norm(s.label)));
    for (const a of est.pipelines.atribuicoes) {
      if (a.funilId !== f.id || a.caseStatus === 'removido') continue;
      const e = etapaDe(f, a.stageId);
      if (!e) continue;
      const l = leadDoCard.get(a.cardId);
      // teto do Sem retorno (coluna final, sem o "fora" do Kanban): no 8º dia sai para Descarte / Perdido
      if ((ns ? chaveDaEtapa(e.label) === 'semretorno' : /^sem retorno/.test(norm(e.label))) && diasNaEtapa(a, agora) >= TETO_SEM_RETORNO && perda) {
        if (l && conversando(l)) { espera(a.cardId, 'conversando'); continue; }
        if (l && combinado(l)) { espera(a.cardId, 'retorno combinado'); continue; }
        const txt = `Teto da coluna ${e.label}: ${diasNaEtapa(a, agora)} dias na coluna desde ${fmt(a.enteredAt)} (sai no ${TETO_SEM_RETORNO}º dia). Descartado automaticamente. Motivo: Sem retorno.`;
        if (l && l.status !== 'descarte' && !descartarPorPrazo(l, agora, txt)) { espera(a.cardId, 'status'); continue; }
        if (ns || !l) { try { moverCard(a, f, perda.id, agora, { por: POR, manual: false }); } catch { /* o alinhamento leva o card */ } }
        n++;
        continue;
      }
      if (!atrasado(a, f, agora)) continue;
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
  // régua vencida: lead de orçamento em Sem retorno depois do D7 com a nova tentativa ou o desconto ainda por fazer -> encerramento hoje
  for (const l of est.leads) {
    if (l.demo || l.status !== 'sem_retorno' || l.noShow || l.fonte === 'noshow' || diffDias(l.d0, hoje) <= 7) continue;
    const px = proximoPasso(l, hoje);
    if (!px || (px.passo.id !== 'tentativa' && px.passo.id !== 'desconto')) continue;
    if (conversando(l)) { if (l.cardId) espera(l.cardId, 'conversando'); continue; }
    if (combinado(l)) { if (l.cardId) espera(l.cardId, 'retorno combinado'); continue; }
    if (encerrarPorPrazo(l, agora, `Régua vencida: o lead entrou em ${fmtD(l.d0)} (D${diffDias(l.d0, hoje)}) e já passou do D7. Seguiu direto para o encerramento (msg 4 hoje), sem a ${px.passo.rotulo.toLowerCase()} atrasada.`)) n++;
  }
  if (n) alinharCardsELeads(est, agora); // o card de orçamento vai atrás do lead (Sem retorno, Descarte) na mesma rodada
  return n;
}
