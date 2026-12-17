/**
 * Cadência parada (pedido de 15/12/2026): 276 cards presos na Nova tentativa porque a IA não manda passo atrasado e ninguém decidia.
 * 1) Passo da Nova tentativa ou do Desconto vencido há 3 dias, sem resposta e sem movimento -> segue para Sem retorno (encerramento
 *    vence no dia, a mensagem atrasada não sai); encerramento vencido há 3 dias sem sair -> descarte "Sem retorno".
 * 3) Em negociação parada há 5 dias (sem resposta, contato nem movimento) -> Sem retorno direto no encerramento (msg 4 no dia).
 * 2) Arrastar o card PARA FRENTE (ex.: Nova tentativa -> Sem retorno) leva a cadência junto: o passo da coluna vence hoje.
 * Sem rede e sem banco. Rodar: npx tsx scripts/teste-cadencia-parada.ts
 */
import assert from 'node:assert/strict';
import { acompanharCardTrabalho, aplicar, automatizar, criarLead, itemDoLead, proximoPasso, type Lead } from '../src/crm/motor.js';

const em = (dia: string, hora = '10:00') => new Date(`${dia}T${hora}:00-03:00`);
/** lead de orçamento com o primeiro contato (WhatsApp da IA) no D1 e já em Sem retorno (nova tentativa vence no D3 = 04/12) */
function leadNaNovaTentativa(d0 = '2026-12-01'): Lead {
  const l = criarLead({ nome: 'Paciente Teste', telefone: '91988887777', exame: 'Ultrassom', valor: 300, d0 }, em(d0, '08:00'));
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'primeiro', msg: 1, auto: true }, em('2026-12-02', '09:00'));
  automatizar(l, em('2026-12-04', '09:00'));
  assert.equal(l.status, 'sem_retorno');
  assert.equal(proximoPasso(l, '2026-12-04')?.passo.id, 'tentativa');
  return l;
}
let ok = 0;
const teste = (nome: string, fn: () => void) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; } };

teste('nova tentativa vencida há 3 dias, sem resposta: segue para Sem retorno e o encerramento sai no D7 (ou hoje, se já passou)', () => {
  const l = leadNaNovaTentativa();
  automatizar(l, em('2026-12-06')); // atraso 2: ainda não
  assert.equal(proximoPasso(l, '2026-12-06')?.passo.id, 'tentativa');
  automatizar(l, em('2026-12-07'));
  const px = proximoPasso(l, '2026-12-07')!;
  assert.equal(l.status, 'sem_retorno');
  assert.equal(px.passo.id, 'encerramento');
  assert.equal(px.vence, '2026-12-08'); // D7
  assert.equal(proximoPasso(l, '2026-12-08')!.situacao, 'hoje');
  assert.equal(itemDoLead(l, '2026-12-07'), 'semretorno');
  assert.ok(l.eventos.some((e) => /Cadência parada: Nova tentativa vencida desde 04\/12/.test(e.texto)));
  // a mensagem atrasada nunca sai: tentativa e desconto ficaram pulados
  assert.deepEqual(l.pulados, ['tentativa', 'desconto']);
});

teste('depois da mensagem 4, o D8 descarta como sempre', () => {
  const l = leadNaNovaTentativa();
  automatizar(l, em('2026-12-07'));
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'encerramento', msg: 4, auto: true }, em('2026-12-08', '16:00'));
  automatizar(l, em('2026-12-09'));
  assert.equal(l.status, 'descarte');
  assert.equal(l.descarte?.motivo, 'Sem retorno');
});

teste('encerramento que não saiu (base antiga, IA barrada) e venceu há 3 dias: descarta sem mensagem', () => {
  const l = leadNaNovaTentativa();
  automatizar(l, em('2026-12-07')); // foi para Sem retorno, encerramento no D7 (08/12)
  automatizar(l, em('2026-12-10'));
  assert.equal(l.status, 'sem_retorno');
  automatizar(l, em('2026-12-11'));
  assert.equal(l.status, 'descarte');
  assert.equal(l.descarte?.motivo, 'Sem retorno');
  assert.ok(l.eventos.some((e) => /Cadência parada: o encerramento venceu em 08\/12/.test(e.texto)));
});

teste('quem respondeu a última mensagem não anda sozinho (fica com a equipe)', () => {
  const l = leadNaNovaTentativa();
  aplicar(l, { tipo: 'resposta', texto: 'vou ver e te falo', soRegistrar: true }, em('2026-12-05'));
  if (l.status !== 'sem_retorno') return; // a resposta já tirou da cadência: também fica com a equipe
  automatizar(l, em('2026-12-10'));
  assert.equal(l.status, 'sem_retorno');
  assert.equal(proximoPasso(l, '2026-12-10')?.passo.id, 'tentativa');
});

teste('movimento recente (contato da equipe) segura: só anda depois de 3 dias quieto', () => {
  const l = leadNaNovaTentativa();
  aplicar(l, { tipo: 'contato', canal: 'ligacao', naoFoiRecepcao: true, texto: 'liguei, não atendeu' }, em('2026-12-06'));
  automatizar(l, em('2026-12-08'));
  assert.ok(l.eventos.every((e) => !/Cadência parada/.test(e.texto)));
  automatizar(l, em('2026-12-09'));
  assert.ok(l.eventos.some((e) => /Cadência parada/.test(e.texto)));
});

teste('só das 8h às 17h (para a mensagem 4 sair no mesmo dia)', () => {
  const l = leadNaNovaTentativa();
  automatizar(l, em('2026-12-07', '19:30'));
  assert.equal(proximoPasso(l, '2026-12-07')?.passo.id, 'tentativa');
  automatizar(l, em('2026-12-08', '07:50'));
  assert.equal(proximoPasso(l, '2026-12-08')?.passo.id, 'tentativa');
  automatizar(l, em('2026-12-08', '08:05'));
  assert.equal(proximoPasso(l, '2026-12-08')?.passo.id, 'encerramento');
});

teste('desligada na configuração: não mexe (antes do prazo de 6 dias da etapa)', () => {
  const l = leadNaNovaTentativa();
  automatizar(l, em('2026-12-08'), { semResposta: { ativa: true, dia: 3 }, descarteD8: { ativa: true, dias: 1 }, cadenciaParada: { ativa: false, dias: 3 } });
  assert.equal(proximoPasso(l, '2026-12-08')?.passo.id, 'tentativa');
});

teste('arrastar o card parado na Nova tentativa para Sem retorno leva a cadência: o encerramento vence hoje', () => {
  const l = leadNaNovaTentativa();
  const agora = em('2026-12-10', '09:00'); // nova tentativa vencida em 04/12, ninguém decidiu
  assert.equal(acompanharCardTrabalho(l, 'semretorno', agora, 'SEM RETORNO', 'Equipe'), true);
  const px = proximoPasso(l, '2026-12-10')!;
  assert.equal(px.passo.id, 'encerramento');
  assert.equal(px.situacao, 'hoje');
  assert.equal(itemDoLead(l, '2026-12-10'), 'semretorno');
});

teste('arrastar cedo para Sem retorno: o encerramento espera o próprio dia (D7)', () => {
  const l = leadNaNovaTentativa();
  acompanharCardTrabalho(l, 'semretorno', em('2026-12-05', '09:00'), 'SEM RETORNO');
  const px = proximoPasso(l, '2026-12-05')!;
  assert.equal(px.passo.id, 'encerramento');
  assert.equal(px.vence, '2026-12-08');
});

teste('arrastar para Desconto: a nova tentativa fica pulada e o desconto vence hoje', () => {
  const l = leadNaNovaTentativa();
  acompanharCardTrabalho(l, 'desconto', em('2026-12-06', '09:00'), 'DESCONTO');
  const px = proximoPasso(l, '2026-12-06')!;
  assert.equal(px.passo.id, 'desconto');
  assert.equal(px.situacao, 'hoje');
});

teste('arrastar para trás não refaz a cadência', () => {
  const l = leadNaNovaTentativa();
  acompanharCardTrabalho(l, 'semretorno', em('2026-12-05', '09:00'), 'SEM RETORNO');
  const fase = l.faseId;
  acompanharCardTrabalho(l, 'tentativa', em('2026-12-05', '10:00'), 'NOVA TENTATIVA');
  assert.equal(l.faseId, fase);
});

teste('desconto já enviado: voltar e levar de novo para Desconto não manda outra vez', () => {
  const l = leadNaNovaTentativa();
  acompanharCardTrabalho(l, 'desconto', em('2026-12-06', '09:00'), 'DESCONTO');
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'desconto', msg: 3, auto: true }, em('2026-12-06', '16:00'));
  const fase = l.faseId;
  acompanharCardTrabalho(l, 'tentativa', em('2026-12-07', '09:00'), 'NOVA TENTATIVA');
  acompanharCardTrabalho(l, 'desconto', em('2026-12-07', '10:00'), 'DESCONTO');
  assert.equal(l.faseId, fase);
  assert.equal(proximoPasso(l, '2026-12-07')?.passo.id, 'encerramento');
});

// ---------------------------------------------------------------- negociação parada (pedido de 15/12/2026: 200 cards, 5 dias)
/** respondeu "Obrigada" em 05/12 (sexta): foi para Em negociação e ninguém mais falou */
function leadNaNegociacao(): Lead {
  const l = leadNaNovaTentativa();
  aplicar(l, { tipo: 'resposta', texto: 'Obrigada' }, em('2026-12-05', '10:00'));
  assert.equal(l.status, 'negociacao');
  return l;
}
teste('negociação: 4 dias quieto fica; no 5º dia vai para Sem retorno com o encerramento vencendo hoje', () => {
  const l = leadNaNegociacao();
  automatizar(l, em('2026-12-09'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-10'));
  assert.equal(l.status, 'sem_retorno');
  const px = proximoPasso(l, '2026-12-10')!;
  assert.equal(px.passo.id, 'encerramento');
  assert.equal(px.situacao, 'hoje');
  assert.equal(itemDoLead(l, '2026-12-10'), 'semretorno');
  assert.ok(l.eventos.some((e) => /Negociação parada: 5 dias sem resposta nem contato \(último movimento em 05\/12\)/.test(e.texto)));
});
teste('negociação: contato da equipe ou nova resposta recomeça a contagem', () => {
  const l = leadNaNegociacao();
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, texto: 'mandei os horários' }, em('2026-12-08', '15:00'));
  automatizar(l, em('2026-12-12'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-13'));
  assert.equal(l.status, 'sem_retorno');
  const m = leadNaNegociacao();
  aplicar(m, { tipo: 'resposta', texto: 'vou ver com meu marido' }, em('2026-12-09', '11:00'));
  automatizar(m, em('2026-12-13'));
  assert.equal(m.status, 'negociacao');
});
teste('negociação: data combinada (retorno personalizado) segura até 5 dias depois dela', () => {
  const l = leadNaNegociacao();
  aplicar(l, { tipo: 'retorno', data: '2026-12-20' }, em('2026-12-06', '10:00'));
  automatizar(l, em('2026-12-15'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-24'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-25'));
  assert.equal(l.status, 'sem_retorno');
});
teste('negociação: no-show fica com o funil dele', () => {
  const l = leadNaNegociacao();
  l.noShow = true;
  automatizar(l, em('2026-12-20'));
  assert.equal(l.status, 'negociacao');
  const m = leadNaNegociacao();
  m.fonte = 'noshow';
  automatizar(m, em('2026-12-20'));
  assert.equal(m.status, 'negociacao');
});
teste('negociação: só das 8h às 17h; desligada na configuração não mexe', () => {
  const l = leadNaNegociacao();
  automatizar(l, em('2026-12-10', '18:00'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-11', '07:30'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-11', '08:10'));
  assert.equal(l.status, 'sem_retorno');
  const m = leadNaNegociacao();
  automatizar(m, em('2026-12-20'), { semResposta: { ativa: true, dia: 3 }, descarteD8: { ativa: true, dias: 1 }, cadenciaParada: { ativa: true, dias: 3 }, negociacaoParada: { ativa: false, dias: 5 } });
  assert.equal(m.status, 'negociacao');
});
teste('negociação parada: a mensagem 4 saiu e o D8 descarta; não saiu, a cadência parada descarta 3 dias depois', () => {
  const l = leadNaNegociacao();
  automatizar(l, em('2026-12-10'));
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'encerramento', msg: 4, auto: true }, em('2026-12-10', '16:00'));
  automatizar(l, em('2026-12-11'));
  assert.equal(l.status, 'descarte');
  assert.equal(l.descarte?.motivo, 'Sem retorno');
  const m = leadNaNegociacao();
  automatizar(m, em('2026-12-10'));
  automatizar(m, em('2026-12-12'));
  assert.equal(m.status, 'sem_retorno');
  automatizar(m, em('2026-12-13'));
  assert.equal(m.status, 'descarte');
  assert.equal(m.descarte?.motivo, 'Sem retorno');
});
teste('negociação parada: o paciente responde depois de ir para Sem retorno e volta para Em negociação', () => {
  const l = leadNaNegociacao();
  automatizar(l, em('2026-12-10'));
  aplicar(l, { tipo: 'resposta', texto: 'Ainda quero, pode marcar sábado?' }, em('2026-12-10', '17:00'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-14'));
  assert.equal(l.status, 'negociacao');
});

// ---------------------------------------------------------------- prazos das etapas (enxugamento v4, 17/12/2026)
teste('prazo de Sem retorno (6 dias): quem ficou sem o encerramento é descartado no 6º dia, sem mensagem', () => {
  const l = leadNaNovaTentativa(); // em Sem retorno desde 03/12; a equipe liga de 2 em 2 dias, então a cadência parada não age
  aplicar(l, { tipo: 'contato', canal: 'ligacao', naoFoiRecepcao: true, texto: 'liguei, não atendeu' }, em('2026-12-05'));
  aplicar(l, { tipo: 'contato', canal: 'ligacao', naoFoiRecepcao: true, texto: 'liguei, não atendeu' }, em('2026-12-07'));
  automatizar(l, em('2026-12-08'));
  assert.equal(l.status, 'sem_retorno');
  automatizar(l, em('2026-12-09'));
  assert.equal(l.status, 'descarte');
  assert.equal(l.descarte?.motivo, 'Sem retorno');
  assert.ok(l.eventos.some((e) => /Prazo de Sem retorno \(6 dias\): na etapa desde 03\/12/.test(e.texto)));
});
teste('prazo de Sem retorno: quem respondeu desde que entrou, retorno combinado e no-show esperam', () => {
  const l = leadNaNovaTentativa();
  aplicar(l, { tipo: 'resposta', texto: 'vou ver e te falo', soRegistrar: true }, em('2026-12-05'));
  if (l.status === 'sem_retorno') { automatizar(l, em('2026-12-12')); assert.equal(l.status, 'sem_retorno'); }
  const m = leadNaNovaTentativa(); m.noShow = true;
  automatizar(m, em('2026-12-09', '18:00')); assert.equal(m.status, 'sem_retorno');
  const n = leadNaNovaTentativa(); n.retornoData = '2026-12-12';
  automatizar(n, em('2026-12-09', '18:00')); assert.equal(n.status, 'sem_retorno');
});
teste('prazo de Em negociação (10 dias): mesmo com movimento, no 10º dia vai para Sem retorno com o encerramento hoje', () => {
  const l = leadNaNegociacao(); // entrou em 05/12; a equipe fala a cada 3 dias, então a negociação parada (5 dias) não age
  for (const d of ['2026-12-08', '2026-12-11', '2026-12-14']) aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, texto: 'mandei os horários' }, em(d, '09:00'));
  automatizar(l, em('2026-12-14'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-15'));
  assert.equal(l.status, 'sem_retorno');
  assert.equal(proximoPasso(l, '2026-12-15')?.passo.id, 'encerramento');
  assert.equal(proximoPasso(l, '2026-12-15')?.situacao, 'hoje');
  assert.ok(l.eventos.some((e) => /Prazo de Em negociação \(10 dias\): 10 dias na etapa desde 05\/12/.test(e.texto)));
});
teste('prazo de Em negociação: quem respondeu hoje ou ontem espera (o encerramento não vai para quem está conversando); no-show fora', () => {
  const l = leadNaNegociacao();
  for (const d of ['2026-12-08', '2026-12-11']) aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, texto: 'mandei os horários' }, em(d, '09:00'));
  aplicar(l, { tipo: 'resposta', texto: 'vou ver a data' }, em('2026-12-14', '09:00'));
  automatizar(l, em('2026-12-15'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em('2026-12-16'));
  assert.equal(l.status, 'sem_retorno');
  const m = leadNaNegociacao(); m.fonte = 'noshow';
  for (const d of ['2026-12-08', '2026-12-11', '2026-12-14']) aplicar(m, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, texto: 'oi' }, em(d, '09:00'));
  automatizar(m, em('2026-12-16')); assert.equal(m.status, 'negociacao');
});

console.log(process.exitCode ? 'Houve falhas.' : `${ok} testes ok`);
