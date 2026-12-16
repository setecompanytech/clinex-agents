/**
 * Funil de No-show andando sozinho pelo guia (pedido de 16/12/2026): Retomada 1 -> Sem retorno (1 dia sem resposta ao convite), a
 * cadência de Sem retorno do lead (msg 2 no D3, msg 4 no D7, descarte no D8), o card acompanhando o lead (Perdido, Recuperado) e quem
 * voltou no Clinilink. Sem rede e sem banco. Rodar: npx tsx scripts/teste-noshow-fluxo.ts
 */
import assert from 'node:assert/strict';
process.env.CRM_PERSISTIR = 'false';
const { aplicar, automatizar, criarLead, proximoPasso, somaDias } = await import('../src/crm/motor.js');
const { andarNoShow, mesmaPessoa, mesmoServico, voltouEm } = await import('../src/crm/noshow-fluxo.js');
const { funisPadrao } = await import('../src/crm/pipeline/regras.js');
const { chaveFone } = await import('../src/crm/whatsapp.js');
type Estado = import('../src/crm/banco.js').Estado;
type Lead = import('../src/crm/motor.js').Lead;

const em = (dia: string, hora = '09:00') => new Date(`${dia}T${hora}:00-03:00`);
const FALTA = '2026-12-10';
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).stack?.split('\n').slice(0, 3).join('\n        ')}`); process.exitCode = 1; } };

/** estado com o funil padrão e um no-show: falta em 10/12, convite (msg 10) em 11/12 08:30, card em Retomada 1 */
function cenario(opc: { falta?: string; convite?: string | null; coluna?: string; manual?: boolean } = {}) {
  const falta = opc.falta ?? FALTA, convite = opc.convite === undefined ? somaDias(falta, 1) : opc.convite;
  const e: Estado = { versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: [], logAuto: [], pipelines: { funis: funisPadrao(em(falta)), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } } as never;
  const f = e.pipelines.funis.find((x) => x.dimensao === 'agendamento')!;
  const id = (rot: string) => f.stages.find((s) => s.label === rot)!.id;
  const snap = { id: 'ag1', paciente: 'MARIA JOSE SILVA', contato: '91988887777', valor: 300, itens: ['CONSULTA DERMATOLOGIA'], criadoEm: `${falta}T10:00:00-03:00`, status: 'faltou' };
  const coluna = opc.coluna ?? 'Retomada 1';
  const entrou = convite ? em(convite, '08:31').toISOString() : em(falta, '20:00').toISOString();
  e.pipelines.atribuicoes.push({ funilId: f.id, cardId: 'ag1', stageId: id(coluna), enteredAt: entrou, manual: opc.manual ?? false, historico: [{ stageId: id('No-show'), em: em(falta, '20:00').toISOString(), manual: false }, ...(coluna !== 'No-show' ? [{ stageId: id(coluna), em: entrou, manual: opc.manual ?? false }] : [])], originSnapshot: snap, ultimoSnapshot: snap, originStatus: 'faltou', caseStatus: 'aberto' });
  const l: Lead = criarLead({ nome: 'MARIA JOSE SILVA', telefone: '91988887777', exame: 'CONSULTA DERMATOLOGIA', valor: 300, d0: falta } as never, em(somaDias(falta, 1), '06:00'));
  l.fonte = 'noshow'; l.cardId = 'ag1'; l.status = 'negociacao'; l.noShow = true; l.statusDesde = somaDias(falta, 1); l.negD0 = l.statusDesde; l.faseId = `negociacao:${l.statusDesde}:2`; l.seqFase = 2;
  if (convite) aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'noshow', msg: 10, auto: true } as never, em(convite, '08:30'));
  e.leads.push(l);
  const card = () => f.stages.find((s) => s.id === e.pipelines.atribuicoes[0].stageId)!.label;
  return { e, f, l, card, id };
}

teste('Retomada 1: um dia depois do convite, sem resposta, às 8h vai para Sem retorno e o lead entra na cadência (msg 2 no D3, msg 4 no D7)', () => {
  const { e, l, card } = cenario();
  assert.equal(andarNoShow(e, em('2026-12-11', '15:00')), 0, 'no mesmo dia do convite, não');
  assert.equal(andarNoShow(e, em('2026-12-12', '07:30')), 0, 'antes das 8h, não');
  assert.ok(andarNoShow(e, em('2026-12-12', '08:05')) >= 2);
  assert.equal(card(), 'Sem Retorno');
  assert.equal(l.status, 'sem_retorno');
  assert.deepEqual(l.pulados, ['desconto']);
  const px = proximoPasso(l, '2026-12-12')!;
  assert.equal(px.passo.id, 'tentativa'); assert.equal(px.vence, '2026-12-13'); // D3
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'tentativa', msg: 2, auto: true } as never, em('2026-12-13', '11:30'));
  const px2 = proximoPasso(l, '2026-12-13')!;
  assert.equal(px2.passo.id, 'encerramento'); assert.equal(px2.vence, '2026-12-17'); // D7
  assert.ok(l.eventos.some((x) => /nova tentativa \(msg 2\) em 13\/12 às 11:30 e encerramento \(msg 4\) em 17\/12 às 16:00/.test(x.texto)));
});

teste('D8 sem resposta ao encerramento: o motor descarta o lead e o card vai para Perdido', () => {
  const { e, l, card } = cenario();
  andarNoShow(e, em('2026-12-12', '08:05'));
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'tentativa', msg: 2, auto: true } as never, em('2026-12-13', '11:30'));
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'encerramento', msg: 4, auto: true } as never, em('2026-12-17', '16:00'));
  automatizar(l, em('2026-12-18', '09:00'));
  assert.equal(l.status, 'descarte'); assert.equal(l.descarte?.motivo, 'Sem retorno');
  andarNoShow(e, em('2026-12-18', '09:01'));
  assert.equal(card(), 'Perdido');
});

teste('entrou em Sem retorno depois do D7 (caso dos 144 de 15/12): só o encerramento, no mesmo dia; antes das 8h ou depois das 12h não entra', () => {
  const { e, l } = cenario({ falta: '2026-11-30', coluna: 'Sem Retorno' });
  assert.equal(andarNoShow(e, em('2026-12-16', '14:00')), 0, 'à tarde não entra (o passo já não sairia no dia)');
  assert.equal(l.status, 'negociacao');
  andarNoShow(e, em('2026-12-17', '08:10'));
  assert.equal(l.status, 'sem_retorno');
  assert.deepEqual(l.pulados, ['tentativa', 'desconto']);
  const px = proximoPasso(l, '2026-12-17')!;
  assert.equal(px.passo.id, 'encerramento'); assert.equal(px.vence, '2026-12-17'); assert.equal(px.situacao, 'hoje');
});

teste('D3 já passou mas o D7 não: vai direto ao encerramento no D7', () => {
  const { e, l } = cenario({ falta: '2026-12-12', coluna: 'Sem Retorno' });
  andarNoShow(e, em('2026-12-17', '08:10'));
  const px = proximoPasso(l, '2026-12-17')!;
  assert.equal(px.passo.id, 'encerramento'); assert.equal(px.vence, '2026-12-19');
});

teste('respondeu ao convite: fica na Retomada 1 (a equipe decide)', () => {
  const { e, l, card } = cenario();
  aplicar(l, { tipo: 'resposta', texto: 'Quero remarcar' } as never, em('2026-12-11', '10:00'));
  andarNoShow(e, em('2026-12-13', '09:00'));
  assert.equal(card(), 'Retomada 1'); assert.equal(l.status, 'negociacao');
});

teste('respondeu com o card em Sem retorno: o card volta para Retomada 1 e o lead sai da cadência', () => {
  const { e, l, card } = cenario();
  andarNoShow(e, em('2026-12-12', '08:05'));
  aplicar(l, { tipo: 'resposta', texto: 'Oi, posso ir sexta?' } as never, em('2026-12-12', '15:00'));
  assert.equal(l.status, 'negociacao');
  andarNoShow(e, em('2026-12-12', '15:01'));
  assert.equal(card(), 'Retomada 1');
  andarNoShow(e, em('2026-12-14', '09:00'));
  assert.equal(card(), 'Retomada 1', 'quem respondeu não volta sozinho para Sem retorno');
});

teste('sem convite (msg 10 não saiu) não sai da Retomada 1; card arrastado pela equipe para a Retomada depois do convite também não', () => {
  const a = cenario({ convite: null });
  andarNoShow(a.e, em('2026-12-14', '09:00'));
  assert.equal(a.card(), 'Retomada 1');
  const b = cenario({ manual: true });
  b.e.pipelines.atribuicoes[0].enteredAt = em('2026-12-11', '14:00').toISOString();
  andarNoShow(b.e, em('2026-12-13', '09:00'));
  assert.equal(b.card(), 'Retomada 1');
});

teste('a equipe fecha o card com o lead na cadência: Perdido descarta o lead; Agendado ou Recuperado tiram da cadência (a IA para)', () => {
  for (const [col, st] of [['Perdido', 'descarte'], ['Agendado', 'negociacao'], ['Recuperado', 'negociacao']] as const) {
    const { e, l, id } = cenario();
    andarNoShow(e, em('2026-12-12', '08:05'));
    assert.equal(l.status, 'sem_retorno');
    const a = e.pipelines.atribuicoes[0];
    a.stageId = id(col); a.enteredAt = em('2026-12-12', '10:00').toISOString(); a.manual = true; a.historico.push({ stageId: id(col), em: a.enteredAt, manual: true, por: 'Karla' });
    andarNoShow(e, em('2026-12-12', '10:01'));
    assert.equal(l.status, st, col);
    assert.ok(l.eventos.some((x) => x.texto === `Acompanhou o funil de No-show: o card foi para "${col}".`), col);
    assert.equal(andarNoShow(e, em('2026-12-12', '10:02')), 0, `${col}: estável`);
  }
});

teste('lead de no-show que converteu (foi à recepção) com o card ainda em Sem retorno: o card vai para Recuperado', () => {
  const { e, l, card } = cenario({ coluna: 'Sem Retorno' });
  aplicar(l, { tipo: 'recepcao', atendente: 'Clinilink' } as never, em('2026-12-14', '10:00'));
  assert.equal(l.status, 'convertido_organico');
  andarNoShow(e, em('2026-12-14', '15:00'));
  assert.equal(card(), 'Recuperado');
  assert.equal(e.pipelines.atribuicoes[0].caseStatus, 'recuperado');
});

teste('estável: rodar de novo não muda nada', () => {
  const { e } = cenario();
  andarNoShow(e, em('2026-12-12', '08:05'));
  assert.equal(andarNoShow(e, em('2026-12-12', '08:15')), 0);
  assert.equal(andarNoShow(e, em('2026-12-12', '11:00')), 0);
});

teste('quem voltou no Clinilink: mesmo agendamento remarcado e atendido, ou outro do mesmo serviço e da mesma pessoa', () => {
  assert.ok(mesmaPessoa('MARIA JOSE SILVA', 'Maria Silva')); assert.ok(!mesmaPessoa('MARIA JOSE SILVA', 'MARIA SOUZA'));
  assert.ok(mesmoServico('CONSULTA DERMATOLOGIA', 'CONSULTA DERMATOLOGIA RETORNO')); assert.ok(!mesmoServico('CONSULTA DERMATOLOGIA', 'HEMOGRAMA COMPLETO'));
  const falta = Date.parse('2026-12-10T10:00:00-03:00'), agora = Date.parse('2026-12-16T12:00:00-03:00');
  const c = { cardId: 'ag1', ids: ['ag1'], contato: '91988887777', paciente: 'MARIA JOSE SILVA', itens: ['CONSULTA DERMATOLOGIA'], falta };
  const ag = (id: string, dataHora: string, status: string, nome = 'MARIA JOSE SILVA', proc = 'CONSULTA DERMATOLOGIA', tel = '(91) 98888-7777') => ({ agendamentoId: id, dataHora, status, paciente: { nome, telefone: tel }, procedimentos: [{ nome: proc }] });
  const rodar = (xs: ReturnType<typeof ag>[]) => {
    const porFone = new Map<string, never[]>(); for (const x of xs) { const k = chaveFone(x.paciente.telefone); porFone.set(k, [...(porFone.get(k) ?? []), x as never]); }
    return voltouEm(c, new Map(xs.map((x) => [x.agendamentoId, x as never])), porFone, agora);
  };
  assert.equal(rodar([ag('ag1', '2026-12-14T09:00:00-03:00', 'atendido')]), Date.parse('2026-12-14T09:00:00-03:00'), 'remarcou e veio');
  assert.equal(rodar([ag('ag1', '2026-12-10T10:00:00-03:00', 'faltou')]), null, 'a própria falta');
  assert.equal(rodar([ag('ag9', '2026-12-15T08:00:00-03:00', 'quitado')]), Date.parse('2026-12-15T08:00:00-03:00'), 'outro agendamento, mesmo serviço, pago');
  assert.equal(rodar([ag('ag9', '2026-12-15T08:00:00-03:00', 'atendido', 'MARIA JOSE SILVA', 'HEMOGRAMA COMPLETO')]), null, 'outro serviço não recupera');
  assert.equal(rodar([ag('ag9', '2026-12-15T08:00:00-03:00', 'atendido', 'JOAO PEREIRA')]), null, 'outra pessoa no mesmo telefone');
  assert.equal(rodar([ag('ag9', '2026-12-20T08:00:00-03:00', 'quitado')]), null, 'pago para o futuro ainda não voltou');
  assert.equal(rodar([ag('ag9', '2026-12-15T08:00:00-03:00', 'agendado')]), null, 'só agendado não conta');
});

console.log(`\n${ok} testes passaram.`);
