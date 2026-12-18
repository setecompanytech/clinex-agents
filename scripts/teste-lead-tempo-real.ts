/**
 * Mudar o status do lead na V2 e ele ir NA HORA para a coluna (pedido de 15/12/2026). A ação devolve o lead pronto (umLeadV2),
 * igual ao do /v2/dados, já com o card do Pipelines na coluna nova. Sem rede e sem banco.
 * Rodar: npx tsx scripts/teste-lead-tempo-real.ts
 */
import assert from 'node:assert/strict';
import { regrasPadrao } from '../src/crm/automacoes.js';
import type { Estado } from '../src/crm/banco.js';
import { leadsDosOrcamentos } from '../src/crm/leadsOrcamento.js';
import { aplicar, automatizar, type Acao } from '../src/crm/motor.js';
import { funilDestino, ingerir } from '../src/crm/pipeline/ingestao.js';
import { funisPadrao } from '../src/crm/pipeline/regras.js';
import type { CardSnap } from '../src/crm/pipeline/tipos.js';
import { alinharCardsELeads, atribuirResponsaveis, valorDoCardNoLead, valorDoLeadNoCard } from '../src/crm/sincroniaCardLead.js';
import { dadosV2, umLeadV2 } from '../src/crm/v2/dados.js';

const T0 = new Date('2026-12-10T12:00:00Z'), AGORA = new Date('2026-12-15T15:00:00-03:00');
const uuid = (i: number) => `${String(i).repeat(8)}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const snap = (i: number): CardSnap => ({ id: uuid(i), codigo: `C${i}`, paciente: `Paciente ${i}`, contato: `(91) 98888-77${String(i).padStart(2, '0')}`, valor: 100 * i, itens: ['Ultrassom'], criadoEm: '2026-12-09T08:00:00Z', origem: 'Indicação', unidade: 'CLINEX GUAMÁ' } as CardSnap);
function cenario() {
  const e = { versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: regrasPadrao(T0), logAuto: [], pipelines: { funis: funisPadrao(T0), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as unknown as Estado;
  const f = funilDestino(e.pipelines, 'orcamento', T0);
  ingerir(e.pipelines, f, [snap(1), snap(2)], T0);
  leadsDosOrcamentos(e, T0);
  return { e, f, lead: (i = 1) => e.leads.find((l) => l.cardId === uuid(i))! };
}
/** o mesmo que POST /leads/:id/acao faz antes de responder */
function acao(e: Estado, id: string, a: Acao) {
  const l = e.leads.find((x) => x.id === id)!;
  aplicar(l, a, AGORA); if (a.tipo === 'editar' && a.campos?.valor !== undefined) valorDoLeadNoCard(e, l, a.atendente, AGORA);
  automatizar(l, AGORA); atribuirResponsaveis(e); alinharCardsELeads(e, AGORA);
  return umLeadV2(e, l, AGORA);
}
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; } };

teste('o lead devolvido pela ação é o mesmo do /v2/dados (inclusive a coluna do card)', () => {
  const c = cenario();
  for (const l of c.e.leads) {
    const todos = dadosV2(c.e, AGORA, null).leads.find((x) => x.id === l.id);
    assert.deepEqual(umLeadV2(c.e, l, AGORA), todos);
  }
});
teste('Em negociação: o lead e o card vão para a coluna na mesma resposta', () => {
  const c = cenario();
  const antes = umLeadV2(c.e, c.lead(), AGORA);
  assert.equal(antes.stage, 'Em aberto'); assert.match(antes._c?.col ?? '', /aberto/i);
  const v = acao(c.e, c.lead().id, { tipo: 'resposta', atendente: 'Vanuza' } as Acao);
  assert.equal(v.stage, 'Em negociação'); assert.match(v._c?.col ?? '', /negocia/i, `card na coluna ${v._c?.col}`);
  assert.ok((v._ver ?? 0) > (antes._ver ?? 0), 'versão sobe: a tela não troca por cópia mais velha');
  assert.deepEqual(v, dadosV2(c.e, AGORA, null).leads.find((x) => x.id === v.id), 'igual ao que a releitura traria');
  assert.equal(c.lead(2).status, 'aberto', 'o outro lead não mexe');
});
teste('Descarte e Convertido orgânico também chegam na hora', () => {
  const c = cenario();
  const d = acao(c.e, c.lead().id, { tipo: 'descartar', motivo: 'Desistiu', atendente: 'Vanuza' } as Acao);
  assert.equal(d.stage, 'Descarte'); assert.ok(d.discardDay !== null);
  const o = acao(c.e, c.lead(2).id, { tipo: 'recepcao', atendente: 'Vanuza' } as Acao);
  assert.equal(o.stage, 'Convertido orgânico'); assert.equal(o.convType, 'organico'); assert.match(o._c?.col ?? '', /org/i, `card na coluna ${o._c?.col}`);
});
teste('valor editado no lead vale no card do Kanban (e voltar ao do Clinilink limpa o negociado)', () => {
  const c = cenario();
  const v = acao(c.e, c.lead().id, { tipo: 'editar', campos: { valor: 450 }, atendente: 'Vanuza' } as Acao);
  assert.equal(v.value, 450); assert.equal(v._c?.v, 450, 'o card mostra o mesmo valor');
  assert.equal(c.e.pipelines.extras[c.lead().cardId!]?.valorNegociado, 450); assert.equal(c.e.pipelines.extras[c.lead().cardId!]?.valorNegociadoPor, 'Vanuza');
  const z = acao(c.e, c.lead().id, { tipo: 'editar', campos: { valor: 0 }, atendente: 'Vanuza' } as Acao);
  assert.equal(z._c?.v, 0, 'zero vale');
  const o = acao(c.e, c.lead().id, { tipo: 'editar', campos: { valor: 100 }, atendente: 'Vanuza' } as Acao);
  assert.equal(o._c?.v, 100); assert.equal(c.e.pipelines.extras[c.lead().cardId!]?.valorNegociado, undefined, 'igual ao do Clinilink: sem negociado');
  assert.equal(c.lead(2).valor, 200, 'o outro lead não mexe');
});
teste('valor negociado no card vira o valor do lead', () => {
  const c = cenario(); const id = c.lead().cardId!;
  c.e.pipelines.extras[id] = { valorNegociado: 777 };
  valorDoCardNoLead(c.e, id, 'Karla', AGORA);
  assert.equal(c.lead().valor, 777); assert.match(c.lead().eventos.at(-1)?.texto ?? '', /valor/);
  const v = umLeadV2(c.e, c.lead(), AGORA); assert.equal(v.value, v._c?.v);
});
console.log(`\n${ok} testes ok`);
