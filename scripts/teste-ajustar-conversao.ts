/**
 * Ajustar a DATA de uma conversão que já existe (conciliação com os lançamentos do mês, pedido de 15/12/2026). Sem rede e sem banco.
 * Rodar: npx tsx scripts/teste-ajustar-conversao.ts
 */
import assert from 'node:assert/strict';
import { regrasPadrao } from '../src/crm/automacoes.js';
import type { Estado } from '../src/crm/banco.js';
import { leadsDosOrcamentos } from '../src/crm/leadsOrcamento.js';
import { aplicarAjuste, planejarAjuste } from '../src/crm/pipeline/ajustar-conversao.js';
import { funilDestino, ingerir } from '../src/crm/pipeline/ingestao.js';
import { mapaConversao } from '../src/crm/pipeline/mapa-conversao.js';
import { classeDaEtapa, diaBRT, funisPadrao, moverCard, recortar } from '../src/crm/pipeline/regras.js';
import { FunilError, type CardSnap } from '../src/crm/pipeline/tipos.js';
import { alinharCardsELeads } from '../src/crm/sincroniaCardLead.js';

const T0 = new Date('2026-11-20T12:00:00Z'), AGORA = new Date('2026-12-15T15:00:00-03:00');
const uuid = (i: number) => `${String(i).repeat(8)}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const snap = (i: number, criadoEm = '2026-11-20T08:00:00-03:00'): CardSnap => ({ id: uuid(i), codigo: `C${i}`, paciente: `Paciente ${i}`, contato: `(91) 98888-77${String(i).padStart(2, '0')}`, valor: 100 * i, itens: ['Ultrassom'], criadoEm, origem: 'Indicação', unidade: 'CLINEX GUAMÁ' } as CardSnap);
function cenario(criadoEm?: string) {
  const e = { versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: regrasPadrao(T0), logAuto: [], pipelines: { funis: funisPadrao(T0), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as unknown as Estado;
  const f = funilDestino(e.pipelines, 'orcamento', T0);
  ingerir(e.pipelines, f, [snap(1, criadoEm)], T0);
  leadsDosOrcamentos(e, T0);
  const etapa = (re: RegExp) => f.stages.find((s) => re.test(s.label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()))!.id;
  const card = () => e.pipelines.atribuicoes.find((a) => a.cardId === uuid(1))!;
  const lead = () => e.leads.find((l) => l.cardId === uuid(1))!;
  const ativo = f.stages.find((s) => classeDaEtapa(s.label) === 'ganho_ativo')!.id;
  return { e, f, card, lead, etapa, ativo };
}
const codigo = (fn: () => void) => { try { fn(); } catch (e) { return e instanceof FunilError ? e.codigo : `INESPERADO ${(e as Error).message}`; } return null; };
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; } };

teste('conversão de 10/12 vai para 03/12: mesma hora, mesma coluna, lead acompanha, Mapa e kanban mostram o dia novo', () => {
  const c = cenario();
  moverCard(c.card(), c.f, c.etapa(/negocia/), new Date('2026-12-01T09:00:00-03:00'), { por: 'Vanuza', manual: true });
  moverCard(c.card(), c.f, c.ativo, new Date('2026-12-10T14:25:00-03:00'), { por: 'Vanuza', manual: true });
  alinharCardsELeads(c.e, new Date('2026-12-10T14:26:00-03:00')) // na hora do arraste, como em produção;
  assert.equal(c.lead().status, 'convertido_ativo'); assert.equal(c.lead().statusDesde, '2026-12-10');
  const nEv = c.lead().eventos.length;
  const p = planejarAjuste(c.e, uuid(1), '2026-12-03', AGORA);
  assert.equal(p.ajuste.de, '2026-12-10'); assert.equal(p.ajuste.para, '2026-12-03'); assert.equal(p.ajuste.entradaJunto, false);
  aplicarAjuste(c.e, p, 'Acesso mestre', 'conciliação', AGORA);
  const a = c.card();
  assert.equal(a.stageId, c.ativo); assert.equal(a.enteredAt, new Date('2026-12-03T14:25:00-03:00').toISOString());
  assert.equal(a.historico.at(-1)!.em, a.enteredAt); assert.equal(diaBRT(a.historico.at(-2)!.em), '2026-12-01', 'o movimento anterior não muda');
  assert.equal(c.lead().statusDesde, '2026-12-03'); assert.match(c.lead().faseId, /^convertido_ativo:2026-12-03:/);
  assert.equal(c.lead().eventos.length, nEv + 1, 'só ganha a nota');
  assert.ok(c.lead().eventos.some((x) => x.tipo === 'nota' && /ajustada de 10\/12\/2026 para 03\/12\/2026 por Acesso mestre \(conciliação\)/.test(x.texto)));
  const m = mapaConversao(c.e.pipelines, '2026-12', {}, AGORA);
  assert.deepEqual(m.conversoes.map((x) => x.dia), ['2026-12-03']);
  assert.equal(recortar(c.f, c.e.pipelines.atribuicoes, { de: '2026-12-03', ate: '2026-12-03' }).length, 1);
  assert.equal(recortar(c.f, c.e.pipelines.atribuicoes, { de: '2026-12-10', ate: '2026-12-10' }).length, 0);
  assert.deepEqual(alinharCardsELeads(c.e, AGORA), { leads: 0, cards: 0 }, 'card e lead seguem de acordo');
  assert.equal(c.lead().status, 'convertido_ativo'); assert.equal(c.card().stageId, c.ativo);
});
teste('só a entrada antes da conversão: a entrada vai junto para o novo dia (novembro)', () => {
  const c = cenario();
  // card que entrou e converteu sem passar por outra coluna
  c.card().historico[0].em = new Date('2026-12-05T08:00:00-03:00').toISOString(); c.card().enteredAt = c.card().historico[0].em;
  moverCard(c.card(), c.f, c.ativo, new Date('2026-12-05T10:00:00-03:00'), { por: 'Vanuza', manual: true });
  alinharCardsELeads(c.e, new Date('2026-12-05T10:01:00-03:00'));
  assert.equal(c.lead().statusDesde, '2026-12-05'); 
  const p = planejarAjuste(c.e, uuid(1), '2026-11-30', AGORA);
  assert.equal(p.ajuste.entradaJunto, true);
  aplicarAjuste(c.e, p, 'Acesso mestre', '', AGORA);
  const h = c.card().historico;
  assert.equal(diaBRT(h[0].em), '2026-11-30'); assert.ok(Date.parse(h[0].em) < Date.parse(h[1].em), 'entrada antes da conversão');
  assert.equal(diaBRT(h[1].em), '2026-11-30');
  assert.deepEqual(mapaConversao(c.e.pipelines, '2026-11', {}, AGORA).conversoes.map((x) => x.dia), ['2026-11-30']);
  assert.equal(mapaConversao(c.e.pipelines, '2026-12', {}, AGORA).conversoes.length, 0);
});
teste('recusa: antes do orçamento, antes de um movimento intermediário, no futuro, card fora da conversão', () => {
  const c = cenario('2026-12-02T08:00:00-03:00');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-12-03', AGORA)), 'card', 'ainda não converteu');
  moverCard(c.card(), c.f, c.etapa(/negocia/), new Date('2026-12-04T09:00:00-03:00'), { por: 'Vanuza', manual: true });
  moverCard(c.card(), c.f, c.ativo, new Date('2026-12-08T14:00:00-03:00'), { por: 'Vanuza', manual: true });
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-12-01', AGORA)), 'ordem', 'antes do orçamento');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-12-03', AGORA)), 'ordem', 'antes do Em negociação de 04/12');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-12-20', AGORA)), 'dados', 'futuro');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '12/05/2026', AGORA)), 'dados', 'formato');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-12-05', AGORA)), null, 'depois do 04/12 pode');
});
teste('mesmo dia de um movimento anterior, mas numa hora antes dele: a conversão fica 1 minuto depois, no mesmo dia', () => {
  const c = cenario();
  moverCard(c.card(), c.f, c.etapa(/negocia/), new Date('2026-11-28T16:40:00-03:00'), { por: 'Vanuza', manual: true });
  moverCard(c.card(), c.f, c.ativo, new Date('2026-12-06T09:10:00-03:00'), { por: 'Vanuza', manual: true });
  alinharCardsELeads(c.e, new Date('2026-12-06T09:11:00-03:00'));
  const p = planejarAjuste(c.e, uuid(1), '2026-11-28', AGORA);
  assert.equal(p.novo.toISOString(), new Date('2026-11-28T16:41:00-03:00').toISOString());
  aplicarAjuste(c.e, p, 'Acesso mestre', '', AGORA);
  assert.equal(diaBRT(c.card().enteredAt), '2026-11-28'); assert.equal(c.lead().statusDesde, '2026-11-28');
  assert.equal(codigo(() => planejarAjuste(c.e, uuid(1), '2026-11-27', AGORA)), 'ordem', 'dia anterior ao movimento continua recusado');
});
console.log(`\n${ok} testes ok`);
