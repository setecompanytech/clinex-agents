/**
 * Lançar a conversão de um orçamento antigo que nunca virou card (pedido de 15/12/2026, caso Lorena). Sem rede e sem banco.
 * Rodar: npx tsx scripts/teste-lancar-conversao.ts
 */
import assert from 'node:assert/strict';
import { regrasPadrao } from '../src/crm/automacoes.js';
import type { Estado } from '../src/crm/banco.js';
import type { OrcamentoCrm } from '../src/crm/clinilink.js';
import { leadsDosOrcamentos } from '../src/crm/leadsOrcamento.js';
import { tarefasDoDia } from '../src/crm/motor.js';
import { avaliarLead } from '../src/crm/ia-disparo.js';
import { lancarConversao } from '../src/crm/pipeline/lancar-conversao.js';
import { mapaConversao } from '../src/crm/pipeline/mapa-conversao.js';
import { classeDaEtapa, diaBRT, funisPadrao, recortar } from '../src/crm/pipeline/regras.js';
import { FunilError } from '../src/crm/pipeline/tipos.js';
import { alinharCardsELeads, atribuirResponsaveis } from '../src/crm/sincroniaCardLead.js';

const T0 = new Date('2026-10-31T12:00:00Z'), PAGO = new Date('2026-12-14T07:45:00-03:00'), AGORA = new Date('2026-12-15T15:00:00-03:00');
const orc = (id: string, extra: Partial<OrcamentoCrm> = {}): OrcamentoCrm => ({
  orcamentoId: id, codigo: '2026090123', status: 'aberto', criadoEm: '2026-09-25T10:00:00-03:00', unidade: { id: 'u1', nome: 'CLINEX GUAMÁ' },
  paciente: { nome: 'PACIENTE ANTIGA', telefone: '91991114427' }, valorLiquido: 532, itens: ['HEMOGRAMA COMPLETO', 'TSH', 'FERRITINA'], ...extra,
});
const novo = (): Estado => ({ versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: regrasPadrao(T0), logAuto: [], pipelines: { funis: funisPadrao(T0), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as unknown as Estado);
const codigoDoErro = (fn: () => void) => { try { fn(); } catch (e) { return e instanceof FunilError ? e.codigo : `INESPERADO ${(e as Error).message}`; } return null; };
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; } };

teste('orçamento de 25/09 pago em 14/12 entra em Convertido ativo de 14/12, com o lead já convertido', () => {
  const e = novo();
  const r = lancarConversao(e, orc('11111111-2222-4333-8444-555555555555'), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'Acesso mestre' });
  assert.equal(classeDaEtapa(r.destino.label), 'ganho_ativo');
  assert.equal(r.a.stageId, r.destino.id); assert.equal(diaBRT(r.a.enteredAt), '2026-12-14'); assert.equal(r.a.historico.length, 2);
  const l = e.leads.find((x) => x.cardId === r.a.cardId)!;
  assert.equal(l.status, 'convertido_ativo'); assert.equal(l.d0, '2026-09-25'); assert.equal(l.fonte, 'clinilink');
  assert.ok(l.eventos.some((x) => x.tipo === 'nota' && /anterior ao CRM/.test(x.texto)), 'nota explica o lançamento');
});
teste('depois do lançamento, rotina, Fluxo e responsáveis não mexem: card fica, lead fica, nada de tarefa nem IA', () => {
  const e = novo();
  const r = lancarConversao(e, orc('11111111-2222-4333-8444-555555555555'), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'Acesso mestre' });
  assert.equal(leadsDosOrcamentos(e, AGORA).criados, 0, 'não cria outro lead');
  assert.deepEqual(alinharCardsELeads(e, AGORA), { leads: 0, cards: 0 }, 'o Fluxo não puxa o card de volta');
  assert.equal(r.a.stageId, r.destino.id);
  assert.equal(atribuirResponsaveis(e), 0, '"Acesso mestre" não vira responsável');
  assert.equal(tarefasDoDia(e.leads, AGORA).length, 0, 'sem tarefa para a equipe');
  assert.equal(avaliarLead(e, e.leads[0], AGORA)?.tipo === 'pronto', false, 'a IA não tem mensagem para mandar');
});
teste('conta no Mapa de conversão e no kanban de 14/12', () => {
  const e = novo();
  const r = lancarConversao(e, orc('11111111-2222-4333-8444-555555555555'), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'Acesso mestre' });
  const m = mapaConversao(e.pipelines, '2026-12', {}, AGORA);
  assert.equal(m.conversoes.length, 1); assert.equal(m.conversoes[0].dia, '2026-12-14'); assert.equal(m.conversoes[0].tipo, 'ativo'); assert.equal(m.conversoes[0].valor, 532);
  assert.equal(recortar(r.f, e.pipelines.atribuicoes, { de: '2026-12-14', ate: '2026-12-14' }).length, 1);
  assert.equal(recortar(r.f, e.pipelines.atribuicoes, { de: '2026-12-15', ate: '2026-12-15' }).length, 0);
});
teste('com responsável: crédito no lead, no card e no Mapa; orgânico também funciona', () => {
  const e = novo();
  const r = lancarConversao(e, orc('11111111-2222-4333-8444-555555555555'), { quando: PAGO, agora: AGORA, tipo: 'ativo', responsavel: 'Rafaela', quem: 'Acesso mestre' });
  assert.equal(e.leads[0].atendente, 'Rafaela'); assert.equal(e.pipelines.extras[r.a.cardId].responsavel, 'Rafaela');
  const c = mapaConversao(e.pipelines, '2026-12', {}, AGORA).conversoes[0]; assert.equal(c.por, 'Rafaela'); assert.equal(c.responsavel, 'Rafaela');
  const o = lancarConversao(e, orc('99999999-2222-4333-8444-555555555555', { codigo: 'X2' }), { quando: PAGO, agora: AGORA, tipo: 'organico', quem: 'Acesso mestre' });
  assert.equal(classeDaEtapa(o.destino.label), 'ganho_organico'); assert.equal(e.leads[0].status, 'convertido_organico');
});
teste('não duplica, não aceita data fora (antes do orçamento ou no futuro) e sem telefone fica só o card', () => {
  const e = novo(); const id = '11111111-2222-4333-8444-555555555555';
  lancarConversao(e, orc(id), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'Acesso mestre' });
  assert.equal(codigoDoErro(() => lancarConversao(e, orc(id), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'x' })), 'existe');
  assert.equal(codigoDoErro(() => lancarConversao(novo(), orc(id), { quando: new Date('2026-09-20T10:00:00-03:00'), agora: AGORA, tipo: 'ativo', quem: 'x' })), 'dados');
  assert.equal(codigoDoErro(() => lancarConversao(novo(), orc(id), { quando: new Date('2026-12-16T10:00:00-03:00'), agora: AGORA, tipo: 'ativo', quem: 'x' })), 'dados');
  const e2 = novo(); const r = lancarConversao(e2, orc(id, { paciente: { nome: 'SEM FONE' } }), { quando: PAGO, agora: AGORA, tipo: 'ativo', quem: 'x' });
  assert.equal(r.leadId, null); assert.equal(e2.pipelines.atribuicoes.length, 1);
});

console.log(process.exitCode ? 'FALHOU' : `${ok} testes passaram.`);
