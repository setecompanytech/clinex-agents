// Funil de aquisição: confirmação cujo paciente tem OUTRO telefone no Clinilink (caso Jackson, 15/12/2026).
// Sem banco e sem Clinilink: só as regras de nome, dia e escolha na agenda.   npx tsx scripts/teste-funil-pelo-nome.ts
import { diaDaConfirmacao, mesmoNome, pacienteNaAgenda, tokensNome } from '../src/aquisicao/geral.js';

let falhas = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'OK    ' : 'FALHOU'} ${m}`); if (!c) falhas++; };

// nomes
ok(tokensNome('José da Silva').join(' ') === 'jose silva', 'tira acento e "da"');
ok(mesmoNome('JACKSON RODRIGUES FERREIRA', 'Jackson Rodrigues Ferreira'), 'mesmo nome, maiúscula e minúscula');
ok(mesmoNome('Jackson Rodrigues', 'JACKSON RODRIGUES FERREIRA'), 'nome mais curto contido no cadastro');
ok(mesmoNome('Maria Silva', 'Maria José da Silva'), 'primeiro e último nome iguais (cadastro com nome do meio)');
ok(mesmoNome('Conceição Araújo', 'CONCEICAO ARAUJO'), 'acento não importa');
ok(!mesmoNome('Maria Silva', 'Maria Souza'), 'sobrenome diferente não casa');
ok(!mesmoNome('Jackson', 'Jackson Rodrigues Ferreira'), 'só o primeiro nome não basta');
ok(!mesmoNome('Ana Paula Costa', 'Ana Maria Santos'), 'mesmo primeiro nome e resto diferente não casa');
ok(!mesmoNome('', 'Ana Costa') && !mesmoNome(undefined, undefined), 'nome vazio não casa');

// dia da confirmação
ok(diaDaConfirmacao({ data: '14/12/2026', em: '2026-12-12T15:00:00Z' }) === '2026-12-14', 'data com ano');
ok(diaDaConfirmacao({ data: '14/12', em: '2026-12-12T15:00:00Z' }) === '2026-12-14', 'data sem ano: o ano da mensagem');
ok(diaDaConfirmacao({ data: '05/01', em: '2026-12-20T15:00:00Z' }) === '2027-01-05', 'data sem ano em janeiro, mensagem de dezembro: ano seguinte');
ok(diaDaConfirmacao({ data: '', em: '2026-12-20T15:00:00Z' }) === undefined && diaDaConfirmacao({ data: '14/12', em: 'x' }) === undefined, 'sem data ou sem envio válido: nada');

// escolha na agenda do dia
const ag = (nome: string, tel: string, dataHora: string, proc = 'CONSULTA UROLOGISTA') => ({ dataHora, paciente: { nome, telefone: tel }, procedimentos: [{ id: '1', nome: proc }] });
const agenda = [
  ag('JACKSON RODRIGUES FERREIRA', '(91) 98888-2843', '2026-12-14T12:48:00Z'),
  ag('JACKSON RODRIGUES FERREIRA', '(91) 98888-2843', '2026-12-20T12:48:00Z'),
  ag('MARIA SILVA', '91977776666', '2026-12-14T13:00:00Z', 'CONSULTA DERMATOLOGIA'),
  ag('MARIA JOSE SILVA', '91955554444', '2026-12-14T14:00:00Z', 'ULTRASSOM ABDOMEN'),
  ag('PEDRO SOUZA', '', '2026-12-14T14:00:00Z'),
];
const j = pacienteNaAgenda('JACKSON RODRIGUES FERREIRA', '2026-12-14', 'CONSULTA UROLOGISTA. - Antônio Carlos', agenda);
ok(j?.tel === '91988882843' && j.paciente === 'JACKSON RODRIGUES FERREIRA', 'acha o Jackson pelo nome no dia da consulta, com o telefone do cadastro');
ok(pacienteNaAgenda('Jackson Rodrigues Ferreira', '2026-12-15', 'consulta', agenda) === null, 'outro dia: não acha');
ok(pacienteNaAgenda('Maria Silva', '2026-12-14', 'Consulta dermatologista', agenda)?.tel === '91977776666', 'homônimos no mesmo dia: fica o do serviço da confirmação');
ok(pacienteNaAgenda('Maria Silva', '2026-12-14', 'Consulta cardiologista', agenda) === null, 'homônimos e nenhum serviço bate: não arrisca');
ok(pacienteNaAgenda('Pedro Souza', '2026-12-14', 'consulta', agenda) === null, 'cadastro sem telefone: não acha');
// 13/12 às 23:30 em Belém é 14/12 02:30 UTC: o dia conta no fuso de Belém
ok(pacienteNaAgenda('Ana Lima', '2026-12-13', 'x', [ag('ANA LIMA', '91911112222', '2026-12-14T02:30:00Z')])?.tel === '91911112222', 'dia no fuso de Belém');

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
