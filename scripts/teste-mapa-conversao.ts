/**
 * Testes do mapa de conversão (src/crm/pipeline/mapa-conversao.ts): a data é a do kanban (entrada na coluna de convertido, em Belém),
 * removidos e colunas que não são de conversão ficam fora, o No-show entra como "recuperado" e o mês anterior é comparado no mesmo
 * período. Rodar: npx tsx scripts/teste-mapa-conversao.ts
 */
import assert from 'node:assert/strict';
import { mapaConversao } from '../src/crm/pipeline/mapa-conversao.js';
import { funisPadrao } from '../src/crm/pipeline/regras.js';
import type { Atribuicao, EstadoFunis } from '../src/crm/pipeline/tipos.js';

let ok = 0;
const caso = (nome: string, fn: () => void) => { fn(); ok++; console.log('  ok ', nome); };

const agora = new Date('2026-12-15T15:00:00Z'); // 12:00 em Belém
const [orc, ns, leads] = funisPadrao(new Date('2026-10-01T12:00:00Z'));
const col = (f: typeof orc, rot: string) => f.stages.find((s) => s.label === rot)!.id;
let n = 0;
function card(f: typeof orc, coluna: string, entrou: string, valor: number, extra: Partial<Atribuicao> = {}, criado = '2026-12-01T13:00:00Z'): Atribuicao {
  const id = `c${++n}`;
  const snap = { id, codigo: `OR-${n}`, paciente: `Paciente ${n}`, valor, itens: ['Exame A', 'Exame B'], criadoEm: criado, unidade: n % 2 ? 'Guamá' : 'Telegrafo', status: 'aberto' };
  const sid = col(f, coluna);
  return {
    funilId: f.id, cardId: id, stageId: sid, enteredAt: entrou, manual: true,
    historico: [{ stageId: f.stages[0].id, em: criado, manual: false }, { stageId: sid, em: entrou, manual: true, por: 'Karla' }],
    originSnapshot: snap, ultimoSnapshot: snap, originStatus: 'aberto', caseStatus: 'aberto', ...extra,
  };
}

const atribs: Atribuicao[] = [
  card(orc, 'CONVERTIDO ATIVO', '2026-12-09T14:00:00Z', 300),
  card(orc, 'CONVERTIDO ATIVO', '2026-12-09T20:00:00Z', 200),
  card(orc, 'CONVERTIDO - ORGANICO', '2026-12-10T02:30:00Z', 100), // 23:30 do dia 09 em Belém
  card(orc, 'CONVERTIDO ATIVO', '2026-12-14T12:00:00Z', 500, { caseStatus: 'removido' }), // removido: fora
  card(orc, 'EM NEGOCIAÇÃO', '2026-12-14T12:00:00Z', 900), // não é conversão
  card(ns, 'Recuperado', '2026-12-12T12:00:00Z', 150),
  card(orc, 'CONVERTIDO ATIVO', '2026-11-05T12:00:00Z', 1000, {}, '2026-10-30T12:00:00Z'), // novembro, dentro de 1 a 15
  card(orc, 'CONVERTIDO ATIVO', '2026-11-20T12:00:00Z', 4000, {}, '2026-11-01T12:00:00Z'), // novembro, depois do dia 15
  card(leads, 'Convertido', '2026-12-09T12:00:00Z', 777), // funil escondido: fora
];
const P: EstadoFunis = { funis: [orc, ns, leads], atribuicoes: atribs, extras: { c1: { responsavel: 'Ana' }, c2: { valorNegociado: 250 } }, followups: [], contatos: [], rotina: {} };

console.log('mapa de conversão');
caso('mês padrão é o de hoje em Belém e o intervalo cobre o mês inteiro', () => {
  const m = mapaConversao(P, undefined, {}, agora);
  assert.equal(m.mes, '2026-12'); assert.equal(m.de, '2026-12-01'); assert.equal(m.ate, '2026-12-31'); assert.equal(m.hoje, '2026-12-15');
});
caso('conta só quem está numa coluna de conversão, sem removidos e sem o funil escondido', () => {
  const m = mapaConversao(P, '2026-12', {}, agora);
  assert.deepEqual(m.conversoes.map((c) => c.cardId).sort(), ['c1', 'c2', 'c3', 'c6']);
  assert.equal(m.funis.length, 2);
});
caso('o dia é o da entrada na coluna em Belém (23:30 do dia 09 fica no dia 09)', () => {
  const m = mapaConversao(P, '2026-12', {}, agora);
  assert.equal(m.conversoes.find((c) => c.cardId === 'c3')!.dia, '2026-12-09');
  assert.equal(m.conversoes.filter((c) => c.dia === '2026-12-09').length, 3);
});
caso('tipo, valor negociado, autor, responsável e dias até converter', () => {
  const m = mapaConversao(P, '2026-12', {}, agora); const by = (id: string) => m.conversoes.find((c) => c.cardId === id)!;
  assert.equal(by('c1').tipo, 'ativo'); assert.equal(by('c3').tipo, 'organico'); assert.equal(by('c6').tipo, 'recuperado');
  assert.equal(by('c2').valor, 250); assert.equal(by('c1').por, 'Karla'); assert.equal(by('c1').responsavel, 'Ana');
  assert.equal(by('c1').diasAteConverter, 8); assert.equal(by('c1').codigo, 'OR-1');
});
caso('mês anterior comparado no mesmo período (1 a 15 de novembro), com a divisão por tipo', () => {
  const m = mapaConversao(P, '2026-12', {}, agora);
  assert.equal(m.anterior.de, '2026-11-01'); assert.equal(m.anterior.ate, '2026-11-15');
  assert.equal(m.anterior.n, 1); assert.equal(m.anterior.valor, 1000); assert.equal(m.anterior.porTipo.ativo.n, 1); assert.equal(m.anterior.porTipo.organico.n, 0);
});
caso('mês fechado compara com o mês anterior inteiro e o 1º mês vem do card mais antigo', () => {
  const m = mapaConversao(P, '2026-11', {}, agora);
  assert.equal(m.conversoes.length, 2); assert.equal(m.anterior.ate, '2026-10-31'); assert.equal(m.primeiroMes, '2026-11');
});
caso('filtros de pipeline e unidade; mês inválido cai no mês atual', () => {
  assert.deepEqual(mapaConversao(P, '2026-12', { funilId: ns.id }, agora).conversoes.map((c) => c.cardId), ['c6']);
  assert.ok(mapaConversao(P, '2026-12', { unidade: 'Guamá' }, agora).conversoes.every((c) => c.unidade === 'Guamá'));
  assert.equal(mapaConversao(P, '2026-13', {}, agora).mes, '2026-12');
  assert.equal(mapaConversao(P, 'x', {}, agora).mes, '2026-12');
});
console.log(`${ok} testes passaram.`);
