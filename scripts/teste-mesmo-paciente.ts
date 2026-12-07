/**
 * O mesmo paciente com dois orçamentos (mesmo telefone) e o envio recusado pelo WhatsApp. Rodar: npx tsx scripts/teste-mesmo-paciente.ts
 */
import assert from 'node:assert/strict';
import { aplicar, automatizar, criarLead, proximoPasso, somaDias, type Lead } from '../src/crm/motor.js';
import { checagens, configAuto, enviadosPelaIAHoje, PREFIXO_RECUSA } from '../src/crm/ia-disparo.js';
import { enviadosAntigosHoje } from '../src/crm/base-antiga.js';
import { cobrirPeloMesmoPaciente, ehCobertura, vinculosPorCard } from '../src/crm/mesmo-paciente.js';
import { MARCA } from '../src/crm/whatsapp.js';
import type { Estado } from '../src/crm/banco.js';

let ok = 0;
const teste = (nome: string, fn: () => void) => {
  try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; }
};
const quando = (dia: string, hora = '10:00') => new Date(`${dia}T${hora}:00-03:00`);
const D0 = '2026-03-02'; // segunda-feira
const dia = (n: number) => somaDias(D0, n);
const TEL = '91981628017';
const lead = (exame: string, tel = TEL, d = D0, hora = '03:00') => criarLead({ nome: 'Maria Souza', telefone: tel, exame, valor: 300 }, quando(d, hora));
const estadoCom = (...leads: Lead[]) => ({ leads, pipelines: { funis: [], atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } }) as unknown as Estado;
/** um envio de verdade (como o enviarModelo grava) */
const envio = (l: Lead, d: string, passo: string, msg: number, hora = '08:40') =>
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo, msg, auto: true, atendente: 'IA', texto: `${MARCA}${passo} (pt_BR) para +55*******8017` }, quando(d, hora));
const check = (estado: Estado, l: Lead, d: string, hora: string, id: string) => checagens(estado, l, quando(d, hora), configAuto(estado)).checks.find((c) => c.id === id);

console.log('Mesmo paciente com dois orçamentos');
teste('o segundo orçamento registra o Primeiro contato que saiu pelo primeiro (sem enviar)', () => {
  const a = lead('ENDOSCOPIA'), b = lead('HEMOGRAMA'), e = estadoCom(a, b);
  envio(a, dia(1), 'primeiro', 1);
  assert.equal(check(e, b, dia(1), '08:50', 'travas')?.ok, false); // a trava do número segura o reenvio
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(1), '08:50')), 1);
  const c = b.eventos.find(ehCobertura)!;
  assert.equal(c.passo, 'primeiro');
  assert.match(c.texto, /ENDOSCOPIA/);
  assert.notEqual(proximoPasso(b, dia(2))?.passo.id, 'primeiro'); // não fica mais "atrasado" no Primeiro contato
  assert.equal(enviadosPelaIAHoje(e, quando(dia(1), '09:00')), 1); // a cobertura não conta como envio da IA
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(1), '09:00')), 0); // uma vez só
});
teste('cobre também o card que já estava atrasado, sem contar na cota da base antiga', () => {
  const a = lead('ENDOSCOPIA'), b = lead('HEMOGRAMA'), e = estadoCom(a, b);
  envio(a, dia(1), 'primeiro', 1);
  assert.equal(proximoPasso(b, dia(4))!.situacao, 'atrasada');
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(4), '10:00')), 1);
  assert.equal(enviadosAntigosHoje(e, dia(4)), 0);
});
teste('mensagem que saiu antes do orçamento existir não cobre (o paciente nunca ouviu falar dele)', () => {
  const a = lead('ENDOSCOPIA'); const e = estadoCom(a);
  envio(a, dia(1), 'primeiro', 1);
  const b = lead('HEMOGRAMA', TEL, dia(1), '20:00'); e.leads.push(b);
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(2), '08:31')), 0);
});
teste('outro telefone não cobre', () => {
  const a = lead('ENDOSCOPIA'), b = lead('HEMOGRAMA', '91988887777'), e = estadoCom(a, b);
  envio(a, dia(1), 'primeiro', 1);
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(1), '09:00')), 0);
});
teste('o lead que segue o outro nunca recebe envio sozinho, mas acompanha os passos seguintes', () => {
  const a = lead('ENDOSCOPIA'), b = lead('HEMOGRAMA'), e = estadoCom(a, b);
  envio(a, dia(1), 'primeiro', 1);
  cobrirPeloMesmoPaciente(e, quando(dia(1), '08:50'));
  for (const l of [a, b]) automatizar(l, quando(dia(3), '07:00'));
  assert.equal(proximoPasso(b, dia(3))?.passo.id, 'tentativa');
  assert.equal(check(e, b, dia(3), '11:40', 'irmao')?.ok, false);
  assert.equal(check(e, a, dia(3), '11:40', 'irmao'), undefined);
  envio(a, dia(3), 'tentativa', 2, '11:40');
  assert.equal(cobrirPeloMesmoPaciente(e, quando(dia(3), '11:50')), 1);
  assert.equal(proximoPasso(b, dia(4))?.passo.id, 'desconto');
});
teste('lead sem outro orçamento não ganha a checagem nova', () => {
  const a = lead('ENDOSCOPIA'), e = estadoCom(a);
  assert.equal(check(e, a, dia(1), '08:40', 'irmao'), undefined);
});

teste('os dois cards ganham o vínculo um com o outro (quem segue e quem é seguido)', () => {
  const a = lead('ENDOSCOPIA'), b = lead('HEMOGRAMA'), e = estadoCom(a, b);
  a.cardId = 'card-a'; b.cardId = 'card-b';
  const snap = (codigo: string, itens: string[], valor: number) => ({ id: codigo, codigo, paciente: 'Maria', valor, itens, criadoEm: '2026-03-02T09:00:00Z', status: 'aberto' });
  (e.pipelines as any).funis = [{ id: 'orc', nome: 'Orçamentos', stages: [{ id: 's1', label: 'Em aberto' }, { id: 's2', label: 'Primeiro contato' }] }];
  (e.pipelines as any).atribuicoes = [
    { cardId: 'card-a', funilId: 'orc', stageId: 's2', ultimoSnapshot: snap('111', ['ENDOSCOPIA'], 420) },
    { cardId: 'card-b', funilId: 'orc', stageId: 's1', ultimoSnapshot: snap('222', ['HEMOGRAMA'], 60) },
  ];
  assert.equal(vinculosPorCard(e).size, 0);
  envio(a, dia(1), 'primeiro', 1);
  cobrirPeloMesmoPaciente(e, quando(dia(1), '08:50'));
  const v = vinculosPorCard(e);
  assert.deepEqual(v.get('card-b')!.map((x) => [x.cardId, x.codigo, x.papel, x.etapa]), [['card-a', '111', 'segue', 'Primeiro contato']]);
  assert.deepEqual(v.get('card-a')!.map((x) => [x.cardId, x.codigo, x.papel, x.valor]), [['card-b', '222', 'seguido', 60]]);
});

console.log('Envio recusado pelo WhatsApp');
teste('depois de uma recusa a IA espera 2 horas; depois de 3 no dia, desiste do dia', () => {
  const a = lead('ENDOSCOPIA'), e = estadoCom(a);
  const recusa = (hora: string) => aplicar(a, { tipo: 'nota', texto: `${PREFIXO_RECUSA}1 (Primeiro contato): número sem WhatsApp. Confira o número ou ligue para o paciente.`, atendente: 'IA' }, quando(dia(1), hora));
  assert.equal(check(e, a, dia(1), '08:40', 'recusa'), undefined);
  recusa('08:40');
  const c1 = check(e, a, dia(1), '09:00', 'recusa')!;
  assert.equal(c1.ok, false); assert.equal(c1.falha, 'espera');
  assert.equal(check(e, a, dia(1), '10:41', 'recusa')!.ok, true);
  recusa('10:41'); recusa('12:50');
  const c3 = check(e, a, dia(1), '16:00', 'recusa')!;
  assert.equal(c3.ok, false); assert.equal(c3.falha, 'pulado');
  assert.equal(check(e, a, dia(2), '08:40', 'recusa'), undefined); // as recusas valem só no dia
});

console.log(`\n${ok} cenários ok`);
