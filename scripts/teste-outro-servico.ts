/**
 * Etiqueta "outro serviço" no card do No-show (pedido de 15/12/2026): sai da linha "[Outro serviço]" da observação. Sem rede e sem banco.
 * Rodar: npx tsx scripts/teste-outro-servico.ts
 */
import assert from 'node:assert/strict';
import { outroServicoDaObs } from '../src/crm/pipeline/api.js';

assert.equal(outroServicoDaObs(undefined), null);
assert.equal(outroServicoDaObs('Paciente pediu para ligar à tarde'), null);
assert.deepEqual(outroServicoDaObs('Ligar à tarde\n[Outro serviço] Faltou em 25/11 (RAIO-X); veio em 25/11 para: CONSULTA ORTOPEDISTA.'),
  { rotulo: 'Veio para outro serviço', texto: 'Faltou em 25/11 (RAIO-X); veio em 25/11 para: CONSULTA ORTOPEDISTA.' });
assert.equal(outroServicoDaObs('[outro servico] Faltou em 01/12 (USG); agendou para 20/12: CONSULTA GINECOLOGISTA.')?.rotulo, 'Agendou outro serviço');
assert.equal(outroServicoDaObs('texto [Outro serviço] no meio não conta'), null);
console.log('5 testes ok');
