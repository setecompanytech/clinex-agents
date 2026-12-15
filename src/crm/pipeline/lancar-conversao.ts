import type { Estado } from '../banco.js';
import type { OrcamentoCrm } from '../clinilink.js';
import { idDoLead } from '../leadsOrcamento.js';
import { acompanharCard, aplicar, criarLead } from '../motor.js';
import { funilDestino, snapDeOrcamento } from './ingestao.js';
import { classeDaEtapa, diaBRT, moverCard, topo } from './regras.js';
import { FunilError, type Atribuicao } from './tipos.js';

/**
 * Lança a conversão de um orçamento que nunca virou card (criado antes de o CRM começar, em 31/10/2026, ou fora da janela da rotina) e
 * foi pago depois. Pedido de 15/12/2026 (caso Lorena: orçada em 25/09, paga em 14/12).
 * - O card entra direto na coluna de convertido (ativo ou orgânico) com a data da conversão: conta no kanban, no Mapa de conversão e no
 *   relatório desse dia. A entrada no kanban fica no mesmo instante (o card não existia antes).
 * - O lead já nasce convertido nessa data: a IA não manda nada e o Fluxo não puxa o card de volta para Em aberto.
 * - O crédito vai para `responsavel`, se vier; sem ele, quem lançou fica no histórico e o card segue sem responsável.
 */
export function lancarConversao(e: Estado, o: OrcamentoCrm, opc: { quando: Date; agora: Date; tipo: 'ativo' | 'organico'; responsavel?: string; quem: string }) {
  const snap = snapDeOrcamento(o), { quando, agora } = opc;
  if (e.pipelines.atribuicoes.some((a) => a.cardId === snap.id)) throw new FunilError('existe', 'Este orçamento já tem card no CRM.');
  if (Number.isNaN(quando.getTime()) || quando > agora || quando.getTime() < Date.parse(snap.criadoEm)) throw new FunilError('dados', 'A data da conversão precisa ficar entre a criação do orçamento e agora.');
  const f = funilDestino(e.pipelines, 'orcamento', agora);
  const classe = opc.tipo === 'organico' ? 'ganho_organico' : 'ganho_ativo';
  const destino = f.stages.find((s) => classeDaEtapa(s.label) === classe);
  if (!destino) throw new FunilError('etapa', 'O funil de orçamentos não tem a coluna de convertido.');
  const por = opc.responsavel || opc.quem, t = topo(f), em = quando.toISOString();
  const a: Atribuicao = { funilId: f.id, cardId: snap.id, stageId: t.id, enteredAt: em, manual: true, historico: [{ stageId: t.id, em, manual: true, por }], originSnapshot: snap, ultimoSnapshot: snap, originStatus: snap.status, caseStatus: 'aberto' };
  moverCard(a, f, destino.id, quando, { por, manual: true });
  e.pipelines.atribuicoes.push(a);
  if (opc.responsavel) e.pipelines.extras[a.cardId] = { ...e.pipelines.extras[a.cardId], responsavel: opc.responsavel }; // o mesmo campo que o card edita
  let leadId: string | null = null;
  try {
    const lead = criarLead({
      nome: snap.paciente, telefone: snap.contato ?? '', valor: snap.valor, origem: snap.origem, unidade: snap.unidade, exame: snap.itens[0] || snap.subtitulo || 'Orçamento',
      obs: [snap.codigo ? `Orçamento ${snap.codigo}` : '', snap.observacao ?? ''].filter(Boolean).join(' · ') || undefined, d0: diaBRT(snap.criadoEm), atendente: opc.responsavel,
    }, quando);
    lead.id = idDoLead(a.cardId); lead.cardId = a.cardId; lead.fonte = 'clinilink';
    acompanharCard(lead, classe === 'ganho_ativo' ? 'convertido_ativo' : 'convertido_organico', quando, destino.label, opc.responsavel);
    aplicar(lead, { tipo: 'nota', texto: `Conversão lançada à mão por ${opc.quem} em ${diaBRT(agora)}: orçamento de ${diaBRT(snap.criadoEm)}, anterior ao CRM, pago em ${diaBRT(quando)}.`, atendente: 'CRM' } as never, quando);
    e.leads.unshift(lead); leadId = lead.id;
  } catch { /* sem telefone válido: fica só no funil */ }
  return { a, f, destino, leadId };
}
