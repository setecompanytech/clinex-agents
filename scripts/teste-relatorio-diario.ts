/**
 * Testes do relatório diário do CRM (src/crm/pipeline/relatorio-diario.ts), com as conferências do modelo (página 4):
 * ativo + orgânico = total; linhas (equipe + Sistema) fecham com o total; em cada coluna de trabalho início + entraram − saíram = estão;
 * soma das mensagens por tipo = total disparado; crédito do ativo (quem trabalha o lead) e do orgânico (quem moveu); usuário sem ação
 * fica com zero; dia de Belém. Rodar: npx tsx scripts/teste-relatorio-diario.ts
 */
import assert from 'node:assert/strict';
import { relatorioDiario } from '../src/crm/pipeline/relatorio-diario.js';
import { placarDoFunil } from '../src/crm/pipeline/placar.js';
import { funisPadrao } from '../src/crm/pipeline/regras.js';
import type { Atribuicao, EstadoFunis, Mov } from '../src/crm/pipeline/tipos.js';
import type { Lead } from '../src/crm/motor.js';

let ok = 0;
const caso = (nome: string, fn: () => void) => { fn(); ok++; console.log('  ok ', nome); };

const agora = new Date('2026-12-22T18:00:00Z'); // 15:00 em Belém
const [orc, ns] = funisPadrao(new Date('2026-10-01T12:00:00Z'));
const col = (f: typeof orc, rot: string) => { const s = f.stages.find((x) => x.label.toLowerCase().startsWith(rot.toLowerCase())); if (!s) throw new Error('coluna ' + rot); return s.id; };
let n = 0;
function card(f: typeof orc, passos: [string, string, string?][], valor: number, unidade = 'CLINEX GUAMÁ'): Atribuicao {
  const id = `c${++n}`;
  const snap = { id, codigo: `${1000 + n}`, paciente: `Paciente ${n}`, valor, itens: ['Exame'], criadoEm: passos[0][1], unidade, status: 'aberto' };
  const historico: Mov[] = passos.map(([rot, em, por]) => ({ stageId: col(f, rot), em, manual: !!por, ...(por ? { por } : {}) }));
  const ult = historico[historico.length - 1];
  return { funilId: f.id, cardId: id, stageId: ult.stageId as string, enteredAt: ult.em, manual: true, historico, originSnapshot: snap, ultimoSnapshot: snap, originStatus: 'aberto', caseStatus: 'aberto' };
}
const ONTEM = '2026-12-20T15:00:00Z';
const atribs: Atribuicao[] = [
  // c1: ativo hoje, arrastado pela Vanuza, mas o card é da Karla (responsável): conta para a Karla
  card(orc, [['Em aberto', ONTEM], ['Em negocia', '2026-12-21T13:00:00Z', 'CRM (lead)'], ['Convertido ativo', '2026-12-22T12:00:00Z', 'VANUZA GOMES DA SILVA']], 500),
  // c2: orgânico hoje movido pela Rafaela (nome curto no histórico): vai para o nome completo
  card(orc, [['Em aberto', ONTEM], ['Agendado', '2026-12-21T13:00:00Z', 'Rafaela'], ['Convertido - org', '2026-12-22T13:00:00Z', 'Rafaela']], 200, 'CLINEX TELEGRAFO'),
  // c3: orgânico pela conferência do Clinilink: Sistema
  card(orc, [['Em aberto', ONTEM], ['Agendado', '2026-12-21T13:00:00Z', 'Karla'], ['Convertido - org', '2026-12-22T14:00:00Z', 'Conferência Clinilink']], 100),
  // c4: IA andou com o card hoje (Em aberto → Primeiro contato), Sistema
  card(orc, [['Em aberto', ONTEM], ['Primeiro contato', '2026-12-22T11:30:00Z', 'CRM (lead)']], 300),
  // c5: entrou hoje no funil (Em aberto) e foi para Sem retorno pelo prazo
  card(orc, [['Em aberto', '2026-12-22T06:00:00Z'], ['Sem retorno', '2026-12-22T15:00:00Z', 'CRM (prazo da coluna)']], 80),
  // c6: parado em Em negociação desde o começo do mês
  card(orc, [['Em aberto', '2026-12-01T12:00:00Z'], ['Em negocia', '2026-12-02T12:00:00Z', 'Karla']], 900),
  // c7: 23:30 de Belém do dia 21 (02:30Z do dia 22): é de ONTEM
  card(orc, [['Em aberto', ONTEM], ['Convertido ativo', '2026-12-22T02:30:00Z', 'Karla']], 1000),
  // c8: No-show recuperado hoje: fora do total
  card(ns, [['No-show', ONTEM], ['Recuperado', '2026-12-22T16:00:00Z', 'Conferência Clinilink']], 150),
];
const P: EstadoFunis = { funis: funisPadrao(new Date('2026-10-01T12:00:00Z')).filter((f) => f.id === orc.id || f.id === ns.id).map((f) => f), atribuicoes: atribs, extras: { c1: { responsavel: 'KARLA BRITO LOBO' } }, followups: [], contatos: [], rotina: {} };
P.funis = [orc, ns];
const lead = (id: string, cardId: string, eventos: Lead['eventos'], fonte: Lead['fonte'] = 'clinilink'): Lead => ({ id, nome: `Lead ${id}`, telefone: '91999990000', exame: 'Exame', valor: 100, cardId, fonte, criadoEm: ONTEM, d0: '2026-12-20', status: 'aberto', statusDesde: ONTEM, faseId: 'f', seqFase: 1, eventos, unidade: 'CLINEX GUAMÁ' } as Lead);
const leads: Lead[] = [
  lead('l4', 'c4', [
    { id: 'e1', quando: '2026-12-22T11:30:00Z', tipo: 'contato', texto: 'WhatsApp · modelo msg1', msg: 1, auto: true, atendente: 'IA' },
    { id: 'e2', quando: '2026-12-22T12:00:00Z', tipo: 'resposta', texto: 'oi' },
  ]),
  lead('l6', 'c6', [
    { id: 'e3', quando: '2026-12-22T11:31:00Z', tipo: 'contato', texto: 'WhatsApp · modelo msg2', msg: 2, auto: true, atendente: 'IA' },
    { id: 'e4', quando: '2026-12-22T11:32:00Z', tipo: 'nota', texto: 'IA: o WhatsApp recusou a Msg 3 (Desconto): número inválido. Confira.', atendente: 'IA' },
  ]),
  lead('l9', 'c8', [{ id: 'e5', quando: '2026-12-22T12:00:00Z', tipo: 'contato', texto: 'WhatsApp · modelo msg10', msg: 10, auto: true, atendente: 'IA' }], 'noshow'),
];
const equipe = ['KARLA BRITO LOBO', 'RAFAELA DOS REIS BARROS', 'BIANCA CAROLINE GOUVEA TRINDADE'];
const R = relatorioDiario(P, leads, equipe, { dia: '2026-12-22' }, agora);

console.log('relatório diário');
caso('ativo + orgânico = total (quantidade e valor); recuperado fora do total; 23:30 de ontem não entra', () => {
  const c = R.conversao;
  assert.equal(c.ativo.n, 1); assert.equal(c.ativo.v, 500);
  assert.equal(c.organico.n, 2); assert.equal(c.organico.v, 300);
  assert.equal(c.total.n, c.ativo.n + c.organico.n); assert.equal(c.total.v, c.ativo.v + c.organico.v);
  assert.equal(c.recuperado.n, 1); assert.equal(c.ontem.n, 1); assert.equal(c.ontem.v, 1000);
});
caso('crédito: ativo para o responsável, orgânico para quem moveu (nome curto vira o completo), automático no Sistema', () => {
  const by = (nome: string) => R.conversao.linhas.find((l) => l.nome === nome)!;
  assert.equal(by('KARLA BRITO LOBO').ativo.n, 1);
  assert.equal(by('RAFAELA DOS REIS BARROS').organico.n, 1);
  assert.equal(by('Sistema').organico.n, 1);
  assert.equal(by('VANUZA GOMES DA SILVA').total.n, 0); // arrastou, mas não é a dona do lead
});
caso('soma das linhas (equipe + Sistema) fecha com ativo, orgânico e total', () => {
  const s = (k: 'ativo' | 'organico' | 'total') => R.conversao.linhas.reduce((t, l) => t + l[k].v, 0);
  assert.equal(s('ativo'), R.conversao.ativo.v); assert.equal(s('organico'), R.conversao.organico.v); assert.equal(s('total'), R.conversao.total.v);
});
caso('usuário sem ação fica na lista com zero', () => {
  const b = R.conversao.linhas.find((l) => l.nome === 'BIANCA CAROLINE GOUVEA TRINDADE');
  assert.ok(b); assert.equal(b!.movs, 0); assert.ok(R.atencao.semMovimentacao.includes('BIANCA CAROLINE GOUVEA TRINDADE'));
});
caso('em cada coluna de trabalho: início + entraram − saíram = estão', () => {
  for (const p of R.funil) for (const c of p.colunas) if (!c.final) assert.equal(c.inicio.length + c.entraram.length - c.sairam.length, c.agora.length, `${p.nome} / ${c.label}`);
  const ea = R.funil[0].colunas.find((c) => c.label.toLowerCase() === 'em aberto')!;
  assert.equal(ea.criados.length, 1); // c5 entrou hoje
});
caso('taxa = convertidos ÷ (convertidos + descarte + sem retorno do dia)', () => {
  assert.equal(R.conversao.taxa.convertidos, 3); assert.equal(R.conversao.taxa.chegaram, 4);
});
caso('movimentações: pessoa x sistema e o 1º registro (entrada) não conta', () => {
  assert.equal(R.movimentacoes.equipe, 2); // c1 Vanuza e c2 Rafaela; o da c7 (23:30 do dia 21) é de ontem
  assert.equal(R.movimentacoes.sistema, 4); // c3 conferência, c4 IA, c5 prazo, c8 conferência
  assert.equal(R.movimentacoes.lista.length, 6);
});
caso('mensagens: soma por tipo = total, respondida e falha', () => {
  const t = R.mensagens.tipos;
  assert.equal(t.reduce((s, x) => s + x.disparadas.length, 0), R.mensagens.total);
  assert.equal(t.find((x) => x.tipo === 'Primeiro contato')!.responderam.length, 1);
  assert.equal(t.find((x) => x.tipo === 'Desconto')!.falharam.length, 1);
  assert.equal(t.find((x) => x.tipo === 'No-show')!.disparadas.length, 1);
  assert.deepEqual(R.atencao.falhas, ['l6']);
});
caso('cards parados há mais de 7 dias', () => { assert.deepEqual(R.atencao.parados, ['c6']); });
caso('filtro de unidade e de usuário', () => {
  const T = relatorioDiario(P, leads, equipe, { dia: '2026-12-22', unidade: 'CLINEX TELEGRAFO' }, agora);
  assert.equal(T.conversao.total.n, 1); assert.equal(T.conversao.organico.v, 200);
  const K = relatorioDiario(P, leads, equipe, { dia: '2026-12-22', usuario: 'Karla' }, agora);
  assert.equal(K.usuario, 'KARLA BRITO LOBO'); assert.equal(K.conversao.total.n, 1); assert.equal(K.conversao.linhas.length, 1);
});
caso('dia inválido ou futuro vira hoje', () => {
  assert.equal(relatorioDiario(P, leads, equipe, { dia: '2027-01-10' }, agora).dia, '2026-12-22');
  assert.equal(relatorioDiario(P, leads, equipe, { dia: 'x' }, agora).dia, '2026-12-22');
});
caso('Placar: orgânico conta para quem moveu o card (pessoa); o da conferência fica só no total', () => {
  const pl = placarDoFunil(P, leads, orc, '2026-12-22', '2026-12-22');
  assert.equal(pl.org.n, 2); assert.equal(pl.org.v, 300);
  const raf = pl.linhas.find((l) => l.n === 'Rafaela')!;
  assert.deepEqual(raf.org, ['card:c2']); assert.equal(raf.valOrg, 200);
  assert.ok(!pl.linhas.some((l) => l.org.includes('card:c3')));
  assert.ok(pl.colunas.org.length > 0);
});
console.log(`\n${ok} casos ok`);
