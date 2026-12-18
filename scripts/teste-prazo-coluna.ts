/**
 * Prazo da coluna (pedido de 18/12/2026): passou do prazo da coluna no Kanban (pelo dia em que o card entrou nela), vai para a próxima
 * etapa. Orçamentos: Nova tentativa, Desconto e Em negociação -> Sem retorno no encerramento. No-show: Retomada 1 -> Sem Retorno, com o
 * lead na cadência do no-show. Espera quem respondeu hoje ou ontem e quem tem retorno combinado. Sem rede e sem banco.
 * Rodar: npx tsx scripts/teste-prazo-coluna.ts
 */
import assert from 'node:assert/strict';
process.env.CRM_PERSISTIR = 'false';
const { regrasPadrao } = await import('../src/crm/automacoes.js');
const { leadsDosOrcamentos } = await import('../src/crm/leadsOrcamento.js');
const { aplicar, criarLead, proximoPasso, somaDias, hojeDe } = await import('../src/crm/motor.js');
const { funilDestino, ingerir } = await import('../src/crm/pipeline/ingestao.js');
const { atrasado, funisPadrao, moverCard } = await import('../src/crm/pipeline/regras.js');
const { alinharCardsELeads } = await import('../src/crm/sincroniaCardLead.js');
const { prazoDasColunas, porQueParado } = await import('../src/crm/prazo-coluna.js');
type Estado = import('../src/crm/banco.js').Estado;
type CardSnap = import('../src/crm/pipeline/tipos.js').CardSnap;
type Lead = import('../src/crm/motor.js').Lead;

const em = (dia: string, hora = '10:00') => new Date(`${dia}T${hora}:00-03:00`);
const T0 = em('2026-11-09', '09:00');
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).stack?.split('\n').slice(0, 3).join('\n        ')}`); process.exitCode = 1; } };

/** orçamento com o card arrastado para Em negociação em 10/11 e o relógio do lead reiniciado em 24/11 (o vai-e-volta de 16-17/12) */
function orcamento() {
  const snap: CardSnap = { id: '1a2b3c4d-0000-4000-8000-000000000001', codigo: 'C1', paciente: 'Paciente 1', contato: '(91) 98888-7766', valor: 400, itens: ['Ultrassom'], criadoEm: '2026-11-06T08:00:00Z', origem: 'Indicação', unidade: 'CLINEX GUAMÁ' } as CardSnap;
  const e: Estado = { versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: regrasPadrao(T0), logAuto: [], pipelines: { funis: funisPadrao(T0), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as unknown as Estado;
  const f = funilDestino(e.pipelines, 'orcamento', T0);
  ingerir(e.pipelines, f, [snap], T0);
  leadsDosOrcamentos(e, T0);
  const col = (re: RegExp) => f.stages.find((s) => re.test(s.label.toLowerCase()))!;
  const card = () => e.pipelines.atribuicoes[0];
  moverCard(card(), f, col(/em negocia/).id, em('2026-11-10'), { por: 'Vanuza' });
  alinharCardsELeads(e, em('2026-11-10', '10:05'));
  const l = e.leads[0];
  assert.equal(l.status, 'negociacao');
  l.statusDesde = '2026-11-24'; l.negD0 = '2026-11-24';
  return { e, f, l, card, col, coluna: () => f.stages.find((s) => s.id === card().stageId)!.label };
}

const AGORA = em('2026-11-26', '10:00'); // 16 dias na coluna Em negociação (prazo 10)

teste('Em negociação acima do prazo da coluna (pelo card, não pelo lead): vai para Sem retorno com o encerramento hoje', () => {
  const c = orcamento();
  assert.ok(atrasado(c.card(), c.f, AGORA), 'o Kanban mostra fora');
  assert.equal(prazoDasColunas(c.e, AGORA), 1);
  assert.equal(c.l.status, 'sem_retorno');
  const px = proximoPasso(c.l, hojeDe(AGORA))!;
  assert.equal(px.passo.id, 'encerramento'); assert.equal(px.vence, '2026-11-26', 'msg 4 vence hoje');
  assert.match(c.coluna(), /sem retorno/i, 'o card foi atrás do lead');
  assert.equal(prazoDasColunas(c.e, em('2026-11-26', '10:10')), 0, 'idempotente');
});

teste('dentro do prazo (10 dias na coluna): fica', () => {
  const c = orcamento();
  assert.equal(prazoDasColunas(c.e, em('2026-11-20', '10:00')), 0); assert.equal(c.l.status, 'negociacao');
});

teste('respondeu ontem: espera (o encerramento não vai para quem está conversando)', () => {
  const c = orcamento();
  aplicar(c.l, { tipo: 'resposta', texto: 'Vou ver e te falo' } as never, em('2026-11-25', '18:00'));
  const esp: { cardId: string; motivo: string }[] = [];
  assert.equal(prazoDasColunas(c.e, AGORA, esp), 0); assert.equal(esp[0]?.motivo, 'conversando');
});

teste('retorno combinado de hoje em diante: espera', () => {
  const c = orcamento();
  c.l.retornoData = '2026-11-30';
  assert.equal(prazoDasColunas(c.e, AGORA), 0); assert.equal(c.l.status, 'negociacao');
});

teste('fora do horário (15h em diante): não mexe', () => {
  const c = orcamento();
  assert.equal(prazoDasColunas(c.e, em('2026-11-26', '15:30')), 0);
});

/** no-show: falta em 10/12, convite em 11/12, o paciente respondeu em 12/12 e ninguém mexeu; card em Retomada 1 desde 11/12 */
function noshow(opc: { comLead?: boolean } = {}) {
  const e: Estado = { versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: [], logAuto: [], pipelines: { funis: funisPadrao(em('2026-12-10')), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as never;
  const f = e.pipelines.funis.find((x) => x.dimensao === 'agendamento')!;
  const id = (rot: string) => f.stages.find((s) => s.label === rot)!.id;
  const snap = { id: 'ag1', paciente: 'MARIA JOSE SILVA', contato: '91988887777', valor: 300, itens: ['CONSULTA'], criadoEm: '2026-12-10T10:00:00-03:00', status: 'faltou' };
  e.pipelines.atribuicoes.push({ funilId: f.id, cardId: 'ag1', stageId: id('Retomada 1'), enteredAt: em('2026-12-11', '08:31').toISOString(), manual: false, caseStatus: 'aberto',
    historico: [{ stageId: id('No-show'), em: em('2026-12-10', '20:00').toISOString(), manual: false }, { stageId: id('Retomada 1'), em: em('2026-12-11', '08:31').toISOString(), manual: false }],
    originSnapshot: snap, ultimoSnapshot: snap } as never);
  let l: Lead | undefined;
  if (opc.comLead !== false) {
    l = criarLead({ nome: 'MARIA JOSE SILVA', telefone: '91988887777', exame: 'CONSULTA', valor: 300, d0: '2026-12-10' } as never, em('2026-12-11', '06:00'));
    l.fonte = 'noshow'; l.cardId = 'ag1'; l.status = 'negociacao'; l.noShow = true; l.statusDesde = '2026-12-11'; l.negD0 = '2026-12-11'; l.faseId = 'negociacao:2026-12-11:2'; l.seqFase = 2;
    aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'noshow', msg: 10, auto: true } as never, em('2026-12-11', '08:30'));
    aplicar(l, { tipo: 'resposta', texto: 'Oi, vou ver' } as never, em('2026-12-12', '09:00'));
    l.status = 'negociacao';
    e.leads.push(l);
  }
  return { e, f, l, coluna: () => f.stages.find((s) => s.id === e.pipelines.atribuicoes[0].stageId)!.label };
}

teste('No-show: Retomada 1 acima do prazo (respondeu há dias e parou) -> Sem Retorno, e o lead entra na cadência do no-show', () => {
  const c = noshow();
  const agora = em('2026-12-18', '10:00');
  assert.ok(atrasado(c.e.pipelines.atribuicoes[0], c.f, agora));
  assert.equal(prazoDasColunas(c.e, agora), 1);
  assert.equal(c.coluna(), 'Sem Retorno');
  assert.equal(c.l!.status, 'sem_retorno');
  assert.equal(proximoPasso(c.l!, '2026-12-18')!.passo.id, 'encerramento', 'depois do D7: encerramento hoje');
});

teste('No-show: card sem lead acima do prazo também anda para Sem Retorno', () => {
  const c = noshow({ comLead: false });
  assert.equal(prazoDasColunas(c.e, em('2026-12-18', '10:00')), 1); assert.equal(c.coluna(), 'Sem Retorno');
});

teste('No-show: respondeu ontem fica na Retomada 1', () => {
  const c = noshow();
  aplicar(c.l!, { tipo: 'resposta', texto: 'Posso amanhã?' } as never, em('2026-12-17', '17:00'));
  c.l!.status = 'negociacao';
  assert.equal(prazoDasColunas(c.e, em('2026-12-18', '10:00')), 0); assert.equal(c.coluna(), 'Retomada 1');
});

teste('teto do Sem retorno (Orçamentos): 7 dias na coluna fica; no 8º dia vai para Descarte, motivo Sem retorno', () => {
  const c = orcamento();
  assert.equal(prazoDasColunas(c.e, AGORA), 1); // 26/11: Em negociação -> Sem retorno
  assert.match(c.coluna(), /sem retorno/i);
  assert.equal(prazoDasColunas(c.e, em('2026-12-03', '10:00')), 0, '7 dias: fica');
  assert.equal(c.l.status, 'sem_retorno');
  assert.equal(prazoDasColunas(c.e, em('2026-12-04', '10:00')), 1, '8º dia: sai');
  assert.equal(c.l.status, 'descarte'); assert.equal(c.l.descarte?.motivo, 'Sem retorno');
  assert.match(c.coluna(), /descart/i, 'o card foi para Descarte');
  assert.equal(prazoDasColunas(c.e, em('2026-12-04', '10:10')), 0, 'idempotente');
});

teste('teto do Sem retorno: quem respondeu ontem espera', () => {
  const c = orcamento();
  prazoDasColunas(c.e, AGORA);
  aplicar(c.l, { tipo: 'resposta', texto: 'Ainda estou vendo' } as never, em('2026-12-03', '18:00'));
  c.l.status = 'sem_retorno';
  const esp: { cardId: string; motivo: string }[] = [];
  assert.equal(prazoDasColunas(c.e, em('2026-12-04', '10:00'), esp), 0); assert.equal(esp[0]?.motivo, 'conversando');
  assert.match(c.coluna(), /sem retorno/i);
});

teste('régua vencida: lead de orçamento que cai em Sem retorno no D14 vai direto ao encerramento (msg 4 hoje), sem nova tentativa', () => {
  const c = orcamento();
  c.l.status = 'sem_retorno'; c.l.statusDesde = '2026-11-20'; // lead de 06/11 (D14)
  const hoje = '2026-11-20', agora = em(hoje, '10:00');
  assert.notEqual(proximoPasso(c.l, hoje)?.passo.id, 'encerramento', 'antes: recomeçaria a régua');
  assert.equal(prazoDasColunas(c.e, agora), 1);
  const px = proximoPasso(c.l, hoje)!;
  assert.equal(px.passo.id, 'encerramento'); assert.equal(px.vence, hoje);
  assert.match(c.coluna(), /sem retorno/i, 'o card foi atrás do lead');
});

teste('régua vencida: lead novo (D4) em Sem retorno segue a régua normal', () => {
  const c = orcamento();
  c.l.d0 = '2026-11-16'; c.l.status = 'sem_retorno'; c.l.statusDesde = '2026-11-20';
  const antes = proximoPasso(c.l, '2026-11-20')?.passo.id;
  assert.equal(prazoDasColunas(c.e, em('2026-11-20', '10:00')), 0);
  assert.equal(proximoPasso(c.l, '2026-11-20')?.passo.id, antes);
});

teste('teto do Sem Retorno (No-show): 8 dias na coluna -> Perdido e o lead descartado', () => {
  const c = noshow();
  assert.equal(prazoDasColunas(c.e, em('2026-12-18', '10:00')), 1); assert.equal(c.coluna(), 'Sem Retorno');
  assert.equal(prazoDasColunas(c.e, em('2026-12-25', '10:00')), 0, '7 dias: fica'); assert.equal(c.coluna(), 'Sem Retorno');
  assert.equal(prazoDasColunas(c.e, em('2026-12-26', '10:00')), 1); assert.equal(c.coluna(), 'Perdido');
  assert.equal(c.l!.status, 'descarte');
});

teste('teto do Sem Retorno (No-show): card sem lead também sai para Perdido', () => {
  const c = noshow({ comLead: false });
  prazoDasColunas(c.e, em('2026-12-18', '10:00'));
  assert.equal(prazoDasColunas(c.e, em('2026-12-26', '10:00')), 1); assert.equal(c.coluna(), 'Perdido');
});

teste('porQueParado: explica por que o card acima do prazo não andou (respondeu hoje, sem responsável) e some quando anda', () => {
  const c = orcamento();
  aplicar(c.l, { tipo: 'resposta', texto: 'Oi' } as never, em('2026-11-26', '08:00'));
  const t = porQueParado(c.f, c.card(), c.l, AGORA)!;
  assert.match(t, /Respondeu hoje às 8h/); assert.match(t, /SEM RESPONSÁVEL/);
  const c2 = orcamento();
  assert.match(porQueParado(c2.f, c2.card(), c2.l, em('2026-11-26', '16:00'))!, /8h às 15h/);
  assert.equal(porQueParado(c2.f, c2.card(), c2.l, em('2026-11-18', '10:00')), null, 'dentro do prazo: sem justificativa');
});

void somaDias;
console.log(`\n${ok} testes ok`);
