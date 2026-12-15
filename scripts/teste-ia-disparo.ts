/**
 * IA de disparo (src/crm/ia-disparo.ts) e rastreio das respostas (src/crm/rastreio.ts) contra uma Inovstar FALSA.
 * Nada aqui chama o serviço real nem manda mensagem a ninguém. Rodar: npx tsx scripts/teste-ia-disparo.ts
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const pedidos: { caminho: string; corpo: any }[] = [];
let recusar = false;
const servidor = createServer((req, res) => {
  let txt = ''; req.on('data', (d) => { txt += d; }).on('end', () => {
    pedidos.push({ caminho: req.url!, corpo: txt ? JSON.parse(txt) : undefined });
    const j = (s: number, o: unknown) => res.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(o));
    if (req.url === '/api/company') return j(200, { companies: [{ _id: 'emp1' }] });
    if (req.url === '/api/channels/company/emp1') return j(200, { success: true, data: [{ _id: 'waba', type: 'whatsCloud', status: 'connected' }] });
    if (req.url === '/api/whatsapp/send/template') return recusar ? j(400, { error: { message: 'recusado' } }) : j(200, { data: { whatsappMessageId: `wamid.${pedidos.length}` } });
    j(404, {});
  });
});
await new Promise<void>((r) => servidor.listen(0, r));
process.env.INOVSTAR_BASE_URL = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
process.env.INOVSTAR_TOKEN = 'token-de-teste';
process.env.DISPARO_WHATSAPP = 'true'; process.env.DISPARO_LIBERADO = 'true';
delete process.env.DISPARO_LIMITE_DIA; delete process.env.DISPARO_AUTO; delete process.env.DISPARO_NUMEROS;

const { rodarDisparoAuto, definirModoDisparoAuto, modoDisparoAuto, avaliarLead, configAuto, configPadrao, validarConfigAuto, salvarConfigAuto, checagens } = await import('../src/crm/ia-disparo.js');
const { classificarResposta, registrarResposta } = await import('../src/crm/rastreio.js');
const { criarLead, aplicar, somaDias, hojeDe, automatizar } = await import('../src/crm/motor.js');
const { regrasPadrao } = await import('../src/crm/automacoes.js');
const { funisPadrao } = await import('../src/crm/pipeline/regras.js');
type Estado = import('../src/crm/banco.js').Estado;

const em = (dia: string, h: string) => new Date(`${dia}T${h}:00-03:00`);
const HOJE = '2026-11-09';
const MANHA = em(HOJE, '09:00'), CEDO = em(HOJE, '07:00'), TARDE = em(HOJE, '16:30'), NOITE = em(HOJE, '20:00');
const novo = (): Estado => ({ versao: 1, atendentes: [], leads: [], usuarios: [], automacoes: regrasPadrao(MANHA), logAuto: [], pipelines: { funis: funisPadrao(MANHA), atribuicoes: [], extras: {}, followups: [], contatos: [], rotina: {} } });
// d0 = ontem: o 1º contato (D1) vence hoje às 08:30
const lead = (e: Estado, nome: string, tel: string, extra: Record<string, unknown> = {}, d0 = somaDias(HOJE, -1)) => { const l = criarLead({ nome, telefone: tel, valor: 300, unidade: 'CLINEX GUAMÁ', exame: 'Ultrassom', atendente: 'Carla', d0, ...extra } as never, em(d0, '10:00')); e.leads.push(l); return l; };
const envios = () => pedidos.filter((p) => p.caminho === '/api/whatsapp/send/template');

let ok = 0;
const teste = async (nome: string, fn: () => Promise<void> | void) => { try { await fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; } };

console.log('Modos');
await teste('começa desligada; a variável DISPARO_AUTO=desligado força desligada mesmo com o modo ligado', () => {
  const e = novo();
  assert.equal(modoDisparoAuto(e), 'desligado');
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); assert.equal(modoDisparoAuto(e), 'ligado'); assert.equal(e.disparoAuto?.alteradoPor, 'Ana');
  process.env.DISPARO_AUTO = 'desligado'; assert.equal(modoDisparoAuto(e), 'desligado'); delete process.env.DISPARO_AUTO;
  assert.throws(() => definirModoDisparoAuto(e, 'maluco' as never, 'Ana', MANHA));
});
await teste('desligada: não envia nada', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'MARIA SILVA', '91988887777');
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.equal(envios().length, 0); assert.equal(r.modo, 'desligado');
});

console.log('Modo sombra');
await teste('sombra: anota o que enviaria, não envia e não conta como contato', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777');
  definirModoDisparoAuto(e, 'sombra', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.sombra, 1); assert.equal(r.enviados, 0); assert.equal(envios().length, 0);
  assert.ok(l.eventos.some((x) => x.tipo === 'nota' && x.texto.startsWith('IA (sombra): enviaria a Msg 1')));
  assert.equal(l.eventos.some((x) => x.tipo === 'contato'), false, 'sombra não registra contato');
  await rodarDisparoAuto(e, MANHA);
  assert.equal(l.eventos.filter((x) => x.texto.startsWith('IA (sombra)')).length, 1, 'não repete a anotação no mesmo dia');
});

console.log('Modo ligado');
await teste('envia o 1º contato sozinha, com o modelo e as variáveis certas, marcado como automático', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777');
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const gravou: number[] = [];
  const r = await rodarDisparoAuto(e, MANHA, { gravar: async () => { gravou.push(1); } });
  assert.equal(r.enviados, 1); assert.equal(envios().length, 1); assert.ok(gravou.length >= 1, 'gravou depois do envio');
  const t = envios()[0].corpo.template;
  assert.equal(t.name, 'primeiro_contato'); assert.deepEqual(t.components[0].parameters.map((p: { text: string }) => p.text), ['Maria', 'Carla', 'Ultrassom']);
  const c = l.eventos.find((x) => x.tipo === 'contato')!;
  assert.equal(c.auto, true); assert.equal(c.msg, 1); assert.equal(c.passo, 'primeiro'); assert.equal(c.atendente, 'IA');
});
await teste('rodar de novo não envia duas vezes', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  await rodarDisparoAuto(e, MANHA); const r2 = await rodarDisparoAuto(e, MANHA);
  assert.equal(envios().length, 1); assert.equal(r2.enviados, 0);
});
await teste('espera o horário do passo (08:30) e a janela de contato (8h às 19h)', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', CEDO);
  const r = await rodarDisparoAuto(e, CEDO);
  assert.equal(r.enviados, 0); assert.ok(Object.keys(r.pulados).some((m) => /Aguardando o horário do passo \(08:30\)/.test(m)));
  const r2 = await rodarDisparoAuto(e, NOITE);
  assert.equal(r2.enviados, 0, 'à noite não envia');
  assert.equal(envios().length, 0);
});
await teste('passo atrasado fora da base antiga (mais de 30 dias) NÃO é enviado sozinho', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'ANTIGO', '91988880000', {}, somaDias(HOJE, -40)); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.ok(Object.keys(r.pulados).some((m) => /atrasado/i.test(m)));
});
await teste('quem pediu para não receber mensagens nunca recebe; lead de exemplo também não', async () => {
  pedidos.length = 0; const e = novo(); const a = lead(e, 'A', '91988881111'); a.semDisparoAuto = true; const b = lead(e, 'B', '91988882222'); b.demo = true;
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.equal(envios().length, 0);
});
await teste('respeita as travas do envio manual: telefone inválido, já foi à recepção e limite do dia', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'SEM FONE', '91988880001').telefone = '123'; const rec = lead(e, 'RECEPCAO', '91988883333');
  aplicar(rec, { tipo: 'recepcao' }, MANHA); // virou convertido orgânico: encerrado
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0);
  process.env.DISPARO_LIMITE_DIA = '2';
  const e2 = novo(); for (let i = 0; i < 5; i++) lead(e2, `LEAD ${i}`, `9198888${1000 + i}`); definirModoDisparoAuto(e2, 'ligado', 'Ana', MANHA);
  pedidos.length = 0; const r2 = await rodarDisparoAuto(e2, MANHA);
  assert.equal(r2.enviados, 2, 'para no limite do dia'); assert.equal(envios().length, 2);
  delete process.env.DISPARO_LIMITE_DIA;
});
await teste('máximo por rodada: o resto fica para a próxima', async () => {
  pedidos.length = 0; const e = novo(); for (let i = 0; i < 5; i++) lead(e, `LEAD ${i}`, `9197777${1000 + i}`); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA, { max: 3 });
  assert.equal(r.enviados, 3);
  const r2 = await rodarDisparoAuto(e, MANHA, { max: 3 });
  assert.equal(r2.enviados, 2); assert.equal(envios().length, 5);
});
await teste('a Inovstar recusa: conta erro, o lead não fica marcado como contatado e a rodada segue', async () => {
  pedidos.length = 0; recusar = true; const e = novo(); const l = lead(e, 'MARIA', '91988884444'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA);
  recusar = false;
  assert.equal(r.erros, 1); assert.equal(r.enviados, 0); assert.equal(l.eventos.some((x) => x.tipo === 'contato'), false);
});
await teste('com DISPARO_WHATSAPP desligado no ambiente não envia e avisa', async () => {
  pedidos.length = 0; process.env.DISPARO_WHATSAPP = 'false'; const e = novo(); lead(e, 'MARIA', '91988885555'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const r = await rodarDisparoAuto(e, MANHA); process.env.DISPARO_WHATSAPP = 'true';
  assert.equal(r.enviados, 0); assert.ok(Object.keys(r.pulados).some((m) => /DISPARO_WHATSAPP/.test(m)));
});
await teste('mensagens seguintes da cadência: desconto (D4, 16h) com os 5 dados; só depois do horário', async () => {
  pedidos.length = 0; const e = novo();
  // sem retorno desde D3; D4 (desconto) vence hoje às 16:00
  const l = lead(e, 'ROSA LIMA', '91988886666', { valor: 400 }, somaDias(HOJE, -4));
  l.status = 'sem_retorno'; l.statusDesde = somaDias(HOJE, -1); l.faseId = 'sem_retorno:1';
  l.eventos.push({ id: 'tent', quando: em(somaDias(HOJE, -1), '11:30').toISOString(), tipo: 'contato', canal: 'whatsapp', passo: 'tentativa', fase: l.faseId, texto: 'WhatsApp · Nova tentativa' }); // a nova tentativa (D3) já foi feita
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const cedo = avaliarLead(e, l, MANHA); assert.equal(cedo?.tipo, 'espera', 'de manhã ainda espera as 16:00');
  const r = await rodarDisparoAuto(e, TARDE);
  assert.equal(r.enviados, 1); const t = envios()[0].corpo.template;
  assert.equal(t.name, 'desconto_d4'); assert.deepEqual(t.components[0].parameters.map((p: { text: string }) => p.text), ['Rosa', '10%', 'Ultrassom', 'R$ 400,00', 'R$ 360,00']);
});

console.log('Rastreio das respostas');
await teste('classifica botões e texto livre', () => {
  const c = (t: string | null) => classificarResposta(t).intencao;
  assert.equal(c('Agendar'), 'agendar'); assert.equal(c('Ver valor e horário'), 'valor_horario'); assert.equal(c('Não tenho interesse'), 'sem_interesse');
  assert.equal(c('Esclarecer dúvida'), 'duvida'); assert.equal(c('Ainda quero o exame'), 'ainda_quer'); assert.equal(c('Já fiz o exame'), 'ja_fez');
  assert.equal(c('Quanto custa?'), 'valor_horario'); assert.equal(c('sim'), 'agendar'); assert.equal(c('Quero marcar pra quinta'), 'agendar');
  assert.equal(c('preciso levar pedido médico?'), 'duvida'); assert.equal(c('já fiz em outro lugar'), 'sem_interesse'); assert.equal(c('Vocês aceitam o meu plano'), 'duvida');
  assert.equal(c(null), 'outro'); assert.equal(c('bom dia'), 'outro');
  assert.equal(classificarResposta('pare de me mandar mensagem').parar, true); assert.equal(classificarResposta('Não tenho interesse').parar, false);
});
await teste('resposta a um disparo vira evento no lead certo, com texto, intenção e a mensagem respondida; quem estava em aberto vai para negociação', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777'); const outra = lead(e, 'OUTRA PESSOA', '91955550000');
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); await rodarDisparoAuto(e, MANHA);
  const r = registrarResposta(e, { telefone: '+5591988887777', texto: 'Quanto custa o ultrassom?', tipo: 'text', messageId: 'm1' }, em(HOJE, '09:20'));
  assert.equal(r.registrado, true); assert.equal(r.leadId, l.id); assert.equal(r.intencao, 'valor_horario');
  const ev = l.eventos.find((x) => x.tipo === 'resposta')!;
  assert.equal(ev.resp, 'Quanto custa o ultrassom?'); assert.equal(ev.intencao, 'valor_horario'); assert.equal(ev.msg, 1); assert.equal(ev.msgId, 'm1');
  assert.equal(l.status, 'negociacao', 'seguiu a regra do guia');
  assert.equal(outra.eventos.some((x) => x.tipo === 'resposta'), false);
  assert.equal(l.eventos.filter((x) => x.tipo === 'resposta').length, 1, 'um único evento de resposta (as análises não contam dobrado)');
});
await teste('não registra a mesma mensagem duas vezes, nem resposta de quem nunca recebeu disparo', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); await rodarDisparoAuto(e, MANHA);
  assert.equal(registrarResposta(e, { telefone: '91988887777', texto: 'oi', messageId: 'm9' }, MANHA).registrado, true);
  assert.equal(registrarResposta(e, { telefone: '91988887777', texto: 'oi', messageId: 'm9' }, MANHA).registrado, false, 'reenvio do webhook');
  assert.equal(registrarResposta(e, { telefone: '91911112222', texto: 'oi', messageId: 'x' }, MANHA).registrado, false, 'telefone sem disparo');
  assert.equal(l.eventos.filter((x) => x.tipo === 'resposta').length, 1);
});
await teste('"não tenho interesse" só registra (descartar é decisão de uma pessoa); "pare" bloqueia novos disparos', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); await rodarDisparoAuto(e, MANHA);
  registrarResposta(e, { telefone: '91988887777', texto: 'Não tenho interesse', messageId: 'a' }, MANHA);
  assert.equal(l.status, 'aberto', 'não moveu'); assert.equal(l.eventos.find((x) => x.tipo === 'resposta')?.intencao, 'sem_interesse'); assert.equal(l.semDisparoAuto, undefined);
  registrarResposta(e, { telefone: '91988887777', texto: 'por favor pare de me mandar mensagem', messageId: 'b' }, MANHA);
  assert.equal(l.semDisparoAuto, true);
  const l2 = lead(e, 'OUTRA', '91988889999'); l2.semDisparoAuto = true;
  assert.equal(avaliarLead(e, l2, MANHA)?.tipo, 'pulado');
});
await teste('áudio e imagem (sem texto) também são registrados', async () => {
  pedidos.length = 0; const e = novo(); const l = lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); await rodarDisparoAuto(e, MANHA);
  registrarResposta(e, { telefone: '91988887777', texto: null, tipo: 'audio', messageId: 'au1' }, MANHA);
  assert.equal(l.eventos.find((x) => x.tipo === 'resposta')?.resp, '[áudio]');
});
await teste('resposta depois de 14 dias do disparo não é atribuída', async () => {
  pedidos.length = 0; const e = novo(); lead(e, 'MARIA SILVA', '91988887777'); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); await rodarDisparoAuto(e, MANHA);
  assert.equal(registrarResposta(e, { telefone: '91988887777', texto: 'oi', messageId: 'tarde' }, em(somaDias(HOJE, 20), '10:00')).registrado, false);
});

console.log('IA Manager (configuração dos gatilhos)');
const cfgDe = (e: Estado, mudar: Record<string, unknown>, quem = 'Gerente') => salvarConfigAuto(e, validarConfigAuto(mudar, configAuto(e)), quem, MANHA);
const ligada = () => { const e = novo(); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); return e; };
await teste('padrões: os 5 gatilhos ligados, nos horários do guia, janela 8h–19h, todos os dias', () => {
  const c = configPadrao();
  assert.deepEqual(Object.keys(c.gatilhos), ['primeiro', 'tentativa', 'desconto', 'encerramento', 'noshow']);
  assert.deepEqual([c.gatilhos.primeiro.hora, c.gatilhos.tentativa.hora, c.gatilhos.desconto.hora, c.gatilhos.encerramento.hora, c.gatilhos.noshow.hora], ['08:30', '11:30', '16:00', '16:00', '08:30']);
  assert.equal(c.gatilhos.desconto.desconto, '10%'); assert.equal(c.gatilhos.tentativa.prazo, 'esta semana');
  assert.deepEqual(c.janela, { inicio: 8, fim: 19 }); assert.equal(c.diasSemana.length, 7); assert.equal(c.disjuntor.ativo, true);
});
await teste('validação: o guia só pode ser estreitado e as mensagens de erro são claras', () => {
  const base = configAuto(novo()); const erro = (x: unknown) => { try { validarConfigAuto(x, base); } catch (e) { return (e as Error).message; } return ''; };
  assert.match(erro({ janela: { inicio: 7, fim: 19 } }), /nunca ampliar/); assert.match(erro({ janela: { inicio: 8, fim: 20 } }), /nunca ampliar/); assert.match(erro({ janela: { inicio: 12, fim: 10 } }), /antes do fim/);
  assert.match(erro({ gatilhos: { primeiro: { hora: '07:30' } } }), /entre 8:00 e 18:59/); assert.match(erro({ gatilhos: { primeiro: { hora: '19:00' } } }), /entre 8:00 e 18:59/); assert.match(erro({ gatilhos: { primeiro: { hora: '8h30' } } }), /inválido/);
  assert.match(erro({ diasSemana: [] }), /pelo menos um dia/); assert.match(erro({ diasSemana: [9] }), /inválidos/);
  assert.match(erro({ gatilhos: { primeiro: { valorMin: 500, valorMax: 100 } } }), /mínimo é maior/); assert.match(erro({ gatilhos: { inexistente: {} } }), /desconhecido/);
  assert.match(erro({ gatilhos: { desconto: { desconto: '20%' } } }), /10% ou 5%/); assert.match(erro({ limites: { porRodada: 0 } }), /1 a 200/); assert.match(erro({ pausas: [{ de: '2026-11-10', ate: '2026-11-01' }] }), /início é depois do fim/);
  const ok = validarConfigAuto({ janela: { inicio: 9, fim: 17 }, gatilhos: { primeiro: { hora: '09:15', valorMin: 100, unidades: ['CLINEX GUAMÁ'] } }, diasSemana: [1, 2, 3] }, base);
  assert.equal(ok.janela.inicio, 9); assert.equal(ok.gatilhos.primeiro.hora, '09:15'); assert.deepEqual(ok.gatilhos.primeiro.unidades, ['CLINEX GUAMÁ']); assert.equal(base.janela.inicio, 8, 'não altera a configuração anterior');
});
await teste('gatilho desligado não envia; os outros continuam', async () => {
  pedidos.length = 0; const e = ligada(); lead(e, 'MARIA SILVA', '91988887777'); cfgDe(e, { gatilhos: { primeiro: { ativo: false } } });
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.ok(Object.keys(r.pulados).some((m) => /desligado no IA Manager/.test(m)));
  cfgDe(e, { gatilhos: { primeiro: { ativo: true } } }); assert.equal((await rodarDisparoAuto(e, MANHA)).enviados, 1);
});
await teste('horário do gatilho e janela da IA: só envia depois do horário e dentro da janela', async () => {
  pedidos.length = 0; const e = ligada(); const l = lead(e, 'MARIA SILVA', '91988887777'); cfgDe(e, { gatilhos: { primeiro: { hora: '10:00' } } });
  assert.equal(avaliarLead(e, l, MANHA)?.tipo, 'espera'); assert.equal((await rodarDisparoAuto(e, MANHA)).enviados, 0);
  cfgDe(e, { gatilhos: { primeiro: { hora: '08:30' } }, janela: { inicio: 10, fim: 17 } });
  assert.equal(avaliarLead(e, l, MANHA)?.tipo, 'espera', 'antes da janela (9h)'); assert.equal(avaliarLead(e, l, NOITE)?.tipo, 'espera', 'depois da janela');
  assert.equal(avaliarLead(e, l, TARDE)?.tipo, 'pronto', '16:30 está dentro de 10h–17h'); assert.equal((await rodarDisparoAuto(e, TARDE)).enviados, 1);
});
await teste('dia da semana e pausa programada (feriado)', async () => {
  pedidos.length = 0; const e = ligada(); const l = lead(e, 'MARIA SILVA', '91988887777'); // 09/11/2026 é segunda
  cfgDe(e, { diasSemana: [0, 2, 3, 4, 5, 6] }); const a = avaliarLead(e, l, MANHA);
  assert.equal(a?.tipo, 'pulado'); assert.match((a as { motivo: string }).motivo, /não envia na segunda/);
  cfgDe(e, { diasSemana: [0, 1, 2, 3, 4, 5, 6], pausas: [{ id: 'p', de: HOJE, ate: HOJE, motivo: 'Feriado' }] });
  const b = avaliarLead(e, l, MANHA); assert.equal(b?.tipo, 'pulado'); assert.match((b as { motivo: string }).motivo, /Em pausa: Feriado/);
  assert.equal((await rodarDisparoAuto(e, MANHA)).enviados, 0);
  cfgDe(e, { pausas: [] }); assert.equal((await rodarDisparoAuto(e, MANHA)).enviados, 1);
});
await teste('condições: valor mínimo/máximo e unidades', async () => {
  pedidos.length = 0; const e = ligada(); const barato = lead(e, 'BARATO', '91988881111', { valor: 150 }); const caro = lead(e, 'CARO', '91988882222', { valor: 900 }); const naz = lead(e, 'NAZARE', '91988883333', { unidade: 'CLINEX NAZARÉ' });
  cfgDe(e, { gatilhos: { primeiro: { valorMin: 200, valorMax: 600, unidades: ['clinex guamá'] } } });
  assert.match((avaliarLead(e, barato, MANHA) as { motivo: string }).motivo, /fora do intervalo/); assert.match((avaliarLead(e, caro, MANHA) as { motivo: string }).motivo, /fora do intervalo/);
  assert.match((avaliarLead(e, naz, MANHA) as { motivo: string }).motivo, /não está na lista/);
  const ok = lead(e, 'OK', '91988884444', { valor: 300 }); assert.equal(avaliarLead(e, ok, MANHA)?.tipo, 'pronto', 'valor no intervalo e unidade na lista (sem diferenciar maiúsculas)');
  cfgDe(e, { gatilhos: { primeiro: { valorMin: null, valorMax: null, unidades: [] } } }); assert.equal(avaliarLead(e, barato, MANHA)?.tipo, 'pronto', 'limpar as condições libera de novo');
});
await teste('parâmetros da mensagem: desconto 5% recalcula o valor; prazo da nova tentativa', () => {
  const e = ligada(); const l = lead(e, 'ROSA LIMA', '91988886666', { valor: 400 }, somaDias(HOJE, -4));
  l.status = 'sem_retorno'; l.statusDesde = somaDias(HOJE, -1); l.faseId = 'sem_retorno:1';
  l.eventos.push({ id: 'tent', quando: em(somaDias(HOJE, -1), '11:30').toISOString(), tipo: 'contato', canal: 'whatsapp', passo: 'tentativa', fase: l.faseId, texto: 'WhatsApp · Nova tentativa' });
  cfgDe(e, { gatilhos: { desconto: { desconto: '5%' } } });
  const a = avaliarLead(e, l, TARDE) as { tipo: string; parametros: string[] }; assert.equal(a.tipo, 'pronto'); assert.deepEqual(a.parametros, ['Rosa', '5%', 'Ultrassom', 'R$ 400,00', 'R$ 380,00']);
  const m = lead(e, 'ANA', '91988885555', { valor: 300 }, somaDias(HOJE, -3)); m.status = 'sem_retorno'; m.statusDesde = somaDias(HOJE, 0); m.faseId = 'sem_retorno:1';
  cfgDe(e, { gatilhos: { tentativa: { prazo: 'hoje' } } });
  const b = avaliarLead(e, m, TARDE) as { tipo: string; parametros: string[] }; assert.equal(b.tipo, 'pronto'); assert.deepEqual(b.parametros, ['Ana', 'Ultrassom', 'hoje']);
});
await teste('limite diário da IA e máximo por rodada vindos da configuração', async () => {
  pedidos.length = 0; const e = ligada(); for (let i = 0; i < 6; i++) lead(e, `LEAD ${i}`, `9196666${1000 + i}`); cfgDe(e, { limites: { porRodada: 4, porDia: 5 } });
  const r1 = await rodarDisparoAuto(e, MANHA); assert.equal(r1.enviados, 4);
  const r2 = await rodarDisparoAuto(e, MANHA); assert.equal(r2.enviados, 1, 'só falta 1 para o limite do dia (5)'); assert.ok(Object.keys(r2.pulados).some((m) => /Limite diário da IA atingido \(5\)/.test(m)));
});
await teste('disjuntor: depois de N erros seguidos a IA se desliga sozinha e anota no histórico; desativado, ela insiste', async () => {
  pedidos.length = 0; recusar = true; const e = ligada(); for (let i = 0; i < 6; i++) lead(e, `LEAD ${i}`, `9195555${1000 + i}`); cfgDe(e, { disjuntor: { ativo: true, erros: 3 } });
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.erros, 3); assert.equal(envios().length, 3, 'parou no 3º erro'); assert.equal(modoDisparoAuto(e), 'desligado');
  assert.ok(configAuto(e).historico.some((h) => h.quem === 'Disjuntor' && /3 envios seguidos recusados/.test(h.resumo)));
  const e2 = ligada(); for (let i = 0; i < 6; i++) lead(e2, `LEAD ${i}`, `9194444${1000 + i}`); cfgDe(e2, { disjuntor: { ativo: false } });
  pedidos.length = 0; const r2 = await rodarDisparoAuto(e2, MANHA); recusar = false;
  assert.equal(r2.erros, 6); assert.equal(modoDisparoAuto(e2), 'ligado');
});
await teste('histórico de mudanças: quem mudou o quê (inclusive Power); configuração inválida guardada volta ao padrão', () => {
  const e = novo(); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); cfgDe(e, { gatilhos: { primeiro: { hora: '09:00' }, desconto: { ativo: false } }, janela: { inicio: 9, fim: 18 } }, 'Carla');
  const h = configAuto(e).historico; assert.equal(h[0].quem, 'Carla'); assert.match(h[0].resumo, /Primeiro contato: horário 08:30 → 09:00/); assert.match(h[0].resumo, /Desconto desligado/); assert.match(h[0].resumo, /janela 8h–19h → 9h–18h/);
  assert.ok(h.some((x) => x.quem === 'Ana' && /ligada/.test(x.resumo)));
  const sujo = novo(); sujo.disparoAuto = { modo: 'sombra', config: { janela: { inicio: 3, fim: 30 }, diasSemana: [], gatilhos: { primeiro: { hora: 'abc', ativo: 'sim' as never } }, limites: { porRodada: -5 } as never } as never };
  const c = configAuto(sujo); assert.deepEqual(c.janela, { inicio: 8, fim: 19 }); assert.equal(c.gatilhos.primeiro.hora, '08:30'); assert.equal(c.gatilhos.primeiro.ativo, true); assert.equal(c.limites.porRodada, 20);
});
await teste('simulador: lista todas as checagens, na ordem, com o motivo de cada falha', () => {
  const e = ligada(); const l = lead(e, 'MARIA SILVA', '91988887777'); const r = checagens(e, l, CEDO, configAuto(e));
  assert.ok(r.aplicavel); const ids = r.checks.map((c) => c.id);
  assert.deepEqual(ids, ['lead', 'passo', 'optout', 'gatilho', 'vence', 'umPorDia', 'whatsapp', 'dia', 'pausa', 'hora', 'janela', 'valor', 'unidade', 'telefone', 'dados', 'travas']);
  const falhas = r.checks.filter((c) => !c.ok).map((c) => c.id); assert.deepEqual(falhas.sort(), ['hora', 'janela'].sort());
  const demo = lead(e, 'DEMO', '91988880000'); demo.demo = true; assert.equal(checagens(e, demo, MANHA, configAuto(e)).aplicavel, false);
});

console.log('Modo Simulação (laboratório de leads fictícios)');
const { criarLeadLab, rodarLab, resumoLab, removerLeadLab, limparLab, instanteDoRelogio, enviarLeadLab, liberarNumeroTeste, bloquearNumeroTeste, LIMITE_NUMEROS, LIMITE_LAB } = await import('../src/crm/ia-laboratorio.js');
const simulando = () => { const e = novo(); definirModoDisparoAuto(e, 'simulacao', 'Ana', MANHA); return e; };
await teste('modo simulação: aceito, vai para o histórico e a rodada real não toca em paciente real', async () => {
  pedidos.length = 0; const e = simulando(); const real = lead(e, 'MARIA SILVA', '91988887777');
  assert.equal(modoDisparoAuto(e), 'simulacao'); assert.match(configAuto(e).historico[0].resumo, /modo simulação/);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.equal(r.sombra, 0); assert.equal(r.avaliados, 0); assert.equal(pedidos.length, 0);
  assert.equal(real.eventos.filter((x) => x.tipo === 'nota' || x.tipo === 'contato').length, 0, 'o lead real não recebe nem nota');
});
await teste('laboratório: o lead de teste fica à parte (nunca em estado.leads) e a IA "envia" no horário certo', () => {
  const e = simulando(); const l = criarLeadLab(e, { nome: 'Paciente Teste', valor: 400, unidade: 'CLINEX GUAMÁ', diasAtras: 1 }, MANHA);
  assert.match(l.id, /^sim-/); assert.equal(e.leads.length, 0, 'não entra nos leads do CRM'); assert.equal(resumoLab(e, MANHA).leads.length, 1);
  const cedo = rodarLab(e, CEDO).resultados[0]; assert.equal(cedo.resultado, 'espera'); assert.match(cedo.motivo, /horário/);
  const r = rodarLab(e, MANHA).resultados[0]; assert.equal(r.resultado, 'enviaria'); assert.equal(r.msg, 1); assert.ok(r.texto && r.texto.includes('Paciente Teste'.split(' ')[0].toUpperCase()) || r.texto);
  const de = resumoLab(e, MANHA).leads[0]; assert.equal(de.mensagens.length, 1); assert.equal(de.mensagens[0].msg, 1);
  const dnv = rodarLab(e, MANHA).resultados[0]; assert.equal(dnv.resultado, 'nada', 'a mesma mensagem não sai duas vezes'); assert.match(dnv.motivo, /Próximo passo|Sem passo pendente/);
  assert.equal(pedidos.length, 0, 'nada vai para o WhatsApp');
});
await teste('laboratório: respeita gatilho desligado, janela e condições, como a IA de verdade', () => {
  const e = simulando(); criarLeadLab(e, { nome: 'Barato', valor: 100, diasAtras: 1 }, MANHA);
  cfgDe(e, { gatilhos: { primeiro: { valorMin: 200 } } }); const a = rodarLab(e, MANHA).resultados[0]; assert.equal(a.resultado, 'pulado'); assert.match(a.motivo, /fora do intervalo/);
  cfgDe(e, { gatilhos: { primeiro: { valorMin: null, ativo: false } } }); assert.match(rodarLab(e, MANHA).resultados[0].motivo, /desligado/);
});
await teste('laboratório: no-show, avançar o dia e limites de criação', () => {
  const e = simulando(); const n = criarLeadLab(e, { nome: 'Faltou', valor: 250, tipo: 'noshow' }, MANHA); assert.equal(n.noShow, true);
  const r = rodarLab(e, MANHA).resultados[0]; assert.equal(r.resultado, 'enviaria'); assert.equal(r.msg, 10);
  const o = simulando(); criarLeadLab(o, { nome: 'Dia a dia', valor: 300, diasAtras: 0 }, MANHA);
  const hojeLab = rodarLab(o, MANHA).resultados[0]; assert.equal(hojeLab.resultado, 'nada', 'orçamento de hoje: o 1º contato só vence amanhã'); assert.match(hojeLab.motivo, /vence em/);
  assert.equal(rodarLab(o, em(somaDias(HOJE, 1), '09:00')).resultados[0].resultado, 'enviaria', 'amanhã (D1) a IA envia');
  const erro = (x: Record<string, unknown>) => { try { criarLeadLab(o, x, MANHA); } catch (er) { return (er as Error).message; } return ''; };
  assert.match(erro({ nome: '' }), /nome/); assert.match(erro({ nome: 'X', valor: -5 }), /Valor/); assert.match(erro({ nome: 'X', diasAtras: 99 }), /0 a 30/);
  for (let i = 0; i < LIMITE_LAB; i++) { try { criarLeadLab(o, { nome: 'L' + i }, MANHA); } catch { /* limite */ } }
  assert.match(erro({ nome: 'Mais um' }), /comporta/);
  assert.equal(removerLeadLab(o, resumoLab(o, MANHA).leads[0].id), true); limparLab(o); assert.equal(resumoLab(o, MANHA).leads.length, 0);
});
await teste('laboratório com número: telefone inválido é recusado; enviar de verdade exige rodar a IA e um número de TESTE (DISPARO_LIBERADO não vale)', async () => {
  const e = simulando(); delete process.env.SIMULACAO_NUMEROS;
  assert.throws(() => criarLeadLab(e, { nome: 'X', telefone: '123' }, MANHA), /Telefone inválido/);
  const eu = criarLeadLab(e, { nome: 'Eu Mesmo', telefone: '(91) 98888-4545', valor: 300, diasAtras: 1 }, MANHA);
  const sem = criarLeadLab(e, { nome: 'Sem Numero', valor: 300, diasAtras: 1 }, MANHA);
  assert.equal(eu.telefone, '91988884545'); const r0 = resumoLab(e, MANHA).leads; assert.equal(r0[0].telefoneInformado, true); assert.equal(r0[1].telefoneInformado, false);
  assert.equal(r0[0].podeEnviar, false); assert.equal(r0[0].numeroLiberado, false);
  const envios = () => pedidos.filter((p) => /whatsapp\/send\/template/.test(p.caminho)).length;
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /Rode a IA antes/);
  rodarLab(e, MANHA); assert.equal(resumoLab(e, MANHA).leads[0].podeEnviar, true);
  pedidos.length = 0;
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), (er: any) => er.status === 403 && /só envio de verdade para números de teste/.test(er.message));
  assert.equal(envios(), 0, 'DISPARO_LIBERADO=true no ambiente, mas a simulação nunca manda para número fora da lista');
  process.env.SIMULACAO_NUMEROS = '91 98888-4545, 91999990000'; assert.equal(resumoLab(e, MANHA).leads[0].numeroLiberado, true);
  const r = await enviarLeadLab(e, eu.id, MANHA, 'Ana'); assert.ok(r.mensagemId); assert.equal(envios(), 1);
  const corpo = pedidos.find((p) => /whatsapp\/send\/template/.test(p.caminho))!.corpo; assert.match(JSON.stringify(corpo), /91988884545|5591988884545/);
  await assert.rejects(() => enviarLeadLab(e, sem.id, MANHA, 'Ana'), /não tem número/);
  await assert.rejects(() => enviarLeadLab(e, 'sim-nao-existe', MANHA, 'Ana'), /não encontrado/);
  delete process.env.SIMULACAO_NUMEROS;
});
await teste('laboratório: log do lead (simulação e envios), reenvio e a razão de cada recusa', async () => {
  const e = simulando(); process.env.SIMULACAO_NUMEROS = '91988884545';
  const eu = criarLeadLab(e, { nome: 'Eu Mesmo', telefone: '91988884545', valor: 300, diasAtras: 1 }, MANHA);
  const log = () => resumoLab(e, MANHA).leads[0].log;
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /Rode a IA antes/);
  assert.match(log()[0].titulo, /não saiu/); assert.equal(log()[0].ok, false); assert.match(log()[0].dica ?? '', /Rode|Passos/);
  rodarLab(e, CEDO); assert.match(log()[0].titulo, /aguardaria/); assert.match(log()[0].detalhe, /horário/);
  rodarLab(e, MANHA); assert.match(log()[0].titulo, /a IA enviaria/); assert.equal(log()[0].ok, true); assert.match(log()[0].detalhe, /Msg 1/);
  pedidos.length = 0;
  const envios = () => pedidos.filter((p) => /whatsapp\/send\/template/.test(p.caminho)).length;
  await enviarLeadLab(e, eu.id, MANHA, 'Ana'); assert.equal(envios(), 1); assert.match(log()[0].titulo, /Inovstar aceitou o envio \(1º\)/); assert.match(log()[0].detalhe, /id wamid/); assert.match(log()[0].dica ?? '', /não é acompanhada/);
  await enviarLeadLab(e, eu.id, MANHA, 'Ana'); assert.equal(envios(), 2, 'dá para enviar novamente (a trava de 24 h é para pacientes)'); assert.match(log()[0].titulo, /\(2º\)/); assert.equal(resumoLab(e, MANHA).leads[0].enviosOk, 2);
  recusar = true;
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /recusou/);
  assert.match(log()[0].detalhe, /O WhatsApp recusou o envio: recusado/); assert.match(log()[0].dica ?? '', /Inovstar recusou/); recusar = false;
  const antes = process.env.DISPARO_WHATSAPP; process.env.DISPARO_WHATSAPP = 'false';
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /desligado/); assert.match(log()[0].dica ?? '', /DISPARO_WHATSAPP=true/); process.env.DISPARO_WHATSAPP = antes;
  delete process.env.SIMULACAO_NUMEROS;
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /só envio de verdade/); assert.match(log()[0].dica ?? '', /Liberar este número/);
  const d = resumoLab(e, MANHA).leads[0].diagnostico; assert.deepEqual([d.whatsappLigado, d.token, d.numeroInformado, d.numeroLiberado], [true, true, true, false]);
  assert.ok(log().length <= 40);
});
await teste('laboratório: números de teste liberados pela tela (sem mexer no Vercel): liberar, enviar, remover, sem repetir e com limite', async () => {
  const e = simulando(); delete process.env.SIMULACAO_NUMEROS;
  assert.throws(() => liberarNumeroTeste(e, '123', 'Ana', MANHA), /inválido/);
  const eu = criarLeadLab(e, { nome: 'Eu', telefone: '91988884545', diasAtras: 1 }, MANHA, 'Ana'); rodarLab(e, MANHA);
  await assert.rejects(() => enviarLeadLab(e, eu.id, MANHA, 'Ana'), /Libere este número/);
  liberarNumeroTeste(e, '(91) 98888-4545', 'Ana', MANHA); assert.throws(() => liberarNumeroTeste(e, '91988884545', 'Ana', MANHA), /já está liberado/);
  const r = resumoLab(e, MANHA); assert.equal(r.leads[0].numeroLiberado, true); assert.ok(r.numeros.some((n) => n.origem === 'tela' && n.quem === 'Ana')); assert.equal(e.disparoAuto?.simulacao?.leads.length, 1, 'liberar número não apaga os leads de teste');
  assert.match(configAuto(e).historico[0].resumo, /Número de teste liberado: final 4545/);
  pedidos.length = 0; await enviarLeadLab(e, eu.id, MANHA, 'Ana'); assert.equal(pedidos.filter((p) => /whatsapp\/send\/template/.test(p.caminho)).length, 1);
  assert.equal(bloquearNumeroTeste(e, '91988884545', 'Ana', MANHA), true); assert.equal(resumoLab(e, MANHA).leads[0].numeroLiberado, false); assert.equal(bloquearNumeroTeste(e, '91999990000', 'Ana', MANHA), false);
  const l2 = criarLeadLab(e, { nome: 'Outro', telefone: '91977776666', liberar: true, diasAtras: 1 }, MANHA, 'Ana'); assert.equal(resumoLab(e, MANHA).leads.find((x) => x.id === l2.id)!.numeroLiberado, true);
  for (let i = 0; i < LIMITE_NUMEROS + 2; i++) { try { liberarNumeroTeste(e, `9198800${String(1000 + i)}`, 'Ana', MANHA); } catch (er) { assert.match((er as Error).message, /Você já liberou/); break; } }
  assert.ok(resumoLab(e, MANHA).numeros.filter((n) => n.origem === 'tela').length <= LIMITE_NUMEROS);
});
await teste('laboratório: o relógio simulado vem em horário de Belém', () => {
  assert.equal(instanteDoRelogio('2026-11-09T08:30').toISOString(), '2026-11-09T11:30:00.000Z');
  const agora = new Date('2026-01-01T00:00:00Z'); assert.equal(instanteDoRelogio('lixo', agora), agora);
});

void hojeDe;

// envio manual por modelo: um paciente Agendado (coluna sem mensagem do guia) também pode receber; convertido não
{
  const { checarEnvio } = await import('../src/crm/whatsapp.js');
  process.env.DISPARO_LIBERADO = 'true';
  const dia = '2026-11-20', agora = em(dia, '10:00');
  const ag = criarLead({ nome: 'Andrea', telefone: '91982797488', valor: 250, d0: '2026-11-10' }, em('2026-11-10', '09:00'));
  aplicar(ag, { tipo: 'agendou', data: '2026-11-18', hora: '13:20' } as never, em('2026-11-17', '09:00'));
  assert.equal(ag.status, 'agendado');
  const est = { leads: [ag] } as never as Estado;
  await teste('envio por modelo: paciente Agendado pode receber mensagem avulsa (sem passo do guia)', () => {
    assert.equal(checarEnvio(est, ag, 'primeiro_contato', agora), null);
  });
  await teste('envio por modelo: o mesmo telefone não recebe o mesmo modelo duas vezes no dia, mesmo em outro orçamento', () => {
    const outro = criarLead({ nome: 'Andrea', telefone: '91982797488', valor: 90, d0: '2026-11-10' }, em('2026-11-10', '09:00'));
    const jaFoi = criarLead({ nome: 'Andrea', telefone: '(91) 98279-7488', valor: 70, d0: '2026-11-10' }, em('2026-11-10', '09:00'));
    jaFoi.eventos.push({ id: 'x1', quando: em(dia, '09:00').toISOString(), tipo: 'contato', canal: 'whatsapp', texto: 'WhatsApp · modelo primeiro_contato (pt_BR)' });
    const e2 = { leads: [outro, jaFoi] } as never as Estado;
    assert.equal(checarEnvio(e2, outro, 'primeiro_contato', agora)?.codigo, 'duplicado');
    assert.equal(checarEnvio(e2, outro, 'nova_tentativa', agora), null, 'outro modelo pode');
  });
  await teste('envio por modelo: convertido continua bloqueado', () => {
    const conv = criarLead({ nome: 'Caio', telefone: '91982797489', valor: 100, d0: '2026-11-10' }, em('2026-11-10', '09:00'));
    conv.status = 'convertido_ativo';
    assert.equal(checarEnvio({ leads: [conv] } as never as Estado, conv, 'primeiro_contato', agora)?.codigo, 'estado');
  });
}

console.log('Base antiga');
const { montarConferidor } = await import('../src/crm/base-antiga.js');
const LIVRE = () => null;
const ligarBase = (e: Estado, extra: Record<string, unknown> = {}) => { definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); salvarConfigAuto(e, validarConfigAuto({ antigos: extra }, configAuto(e)), 'Ana', MANHA); };
const antigo = (e: Estado, nome: string, tel: string, dias: number, extra: Record<string, unknown> = {}) => lead(e, nome, tel, extra, somaDias(HOJE, -dias));
await teste('base antiga não tem botão: com a IA ligada já funciona (mesmo com um "desligada" antigo guardado); com a IA desligada, nada', async () => {
  pedidos.length = 0; const e = novo(); antigo(e, 'ANTIGO', '91988880001', 5);
  assert.deepEqual(configAuto(e).antigos, { porDia: 30, dias: 30, inicio: 9, fim: 16 });
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 0, 'IA desligada');
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  e.disparoAuto!.config = { ...configAuto(e), antigos: { ativo: false, porDia: 30, dias: 30, inicio: 9, fim: 16 } } as never;
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 1);
});
await teste('base antiga: novos primeiro, depois os antigos do mais recente ao mais velho, só até o limite de dias', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e, { porDia: 3 });
  antigo(e, 'VELHO DEMAIS', '91988880002', 31); antigo(e, 'DEZ', '91988880003', 10); antigo(e, 'TRES', '91988880004', 3); antigo(e, 'VINTE', '91988880005', 20); antigo(e, 'TRINTA', '91988880006', 30); lead(e, 'NOVO', '91988880007');
  const r = await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE });
  assert.equal(r.enviados, 4, '1 novo + 3 antigos (cota)');
  assert.deepEqual(envios().map((p) => p.corpo.template.components[0].parameters[0].text), ['Novo', 'Tres', 'Dez', 'Vinte']);
  const r2 = await rodarDisparoAuto(e, TARDE.getUTCHours() - 3 < 16 ? TARDE : em(HOJE, '15:00'), { conferirAntigo: LIVRE });
  assert.equal(r2.enviados, 0, 'cota do dia já usada');
});
await teste('base antiga: no máximo 5 por rodada', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e);
  for (let i = 0; i < 8; i++) antigo(e, 'PACIENTE ' + i, '9198877000' + i, 4);
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 5);
  assert.equal((await rodarDisparoAuto(e, em(HOJE, '09:10'), { conferirAntigo: LIVRE })).enviados, 3);
});
await teste('base antiga: sem conferência no Clinilink não envia; quem já resolveu é pulado', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e); antigo(e, 'ANA', '91988880010', 4); antigo(e, 'BIA', '91988880011', 5);
  const r = await rodarDisparoAuto(e, MANHA);
  assert.equal(r.enviados, 0); assert.ok(Object.keys(r.pulados).some((m) => /conferir no Clinilink/.test(m)));
  const r2 = await rodarDisparoAuto(e, MANHA, { conferirAntigo: (l) => (l.nome === 'ANA' ? 'Base antiga: o paciente já tem agendamento no Clinilink' : null) });
  assert.equal(r2.enviados, 1); assert.equal(envios()[0].corpo.template.components[0].parameters[0].text, 'Bia');
});
await teste('base antiga: só segunda a sexta e no horário escolhido', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e); antigo(e, 'ANA', '91988880012', 4);
  for (const q of [em(HOJE, '08:45'), em(HOJE, '16:00'), em('2026-11-14', '10:00')]) assert.equal((await rodarDisparoAuto(e, q, { conferirAntigo: LIVRE })).enviados, 0);
  assert.equal(envios().length, 0);
});
await teste('base antiga: quem já teve contato, respondeu ou está agendado em outro registro fica de fora', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e);
  const a = antigo(e, 'COM LIGACAO', '91988880013', 6); aplicar(a, { tipo: 'contato', canal: 'ligacao', naoFoiRecepcao: true, atendente: 'Carla' }, em(somaDias(HOJE, -4), '10:00'));
  const b = antigo(e, 'DOIS REGISTROS', '91988880014', 6); const c = antigo(e, 'DOIS REGISTROS', '91988880014', 9); aplicar(c, { tipo: 'agendou', data: somaDias(HOJE, 2), atendente: 'Carla' }, em(somaDias(HOJE, -4), '10:00'));
  assert.equal(b.status, 'aberto');
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 0);
});
await teste('base antiga: paciente que voltou depois de fechar outro orçamento recebe; com o outro em andamento, não', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e);
  const velho = antigo(e, 'VOLTOU', '91988880019', 40); aplicar(velho, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, atendente: 'Carla' }, em(somaDias(HOJE, -39), '10:00'));
  velho.status = 'convertido_ativo';
  antigo(e, 'VOLTOU', '91988880019', 6);
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 1, 'fechou antes: recebe');
  pedidos.length = 0; const e2 = novo(); ligarBase(e2);
  const ativo = antigo(e2, 'EM CONVERSA', '91988880020', 40); aplicar(ativo, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, atendente: 'Carla' }, em(somaDias(HOJE, -39), '10:00'));
  ativo.status = 'negociacao';
  antigo(e2, 'EM CONVERSA', '91988880020', 6);
  assert.equal((await rodarDisparoAuto(e2, MANHA, { conferirAntigo: LIVRE })).enviados, 0, 'outro em negociação: não recebe');
});
await teste('base antiga: depois da primeira mensagem a IA não manda mais nada; a cadência parada descarta sem mensagem', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e); const l = antigo(e, 'ANA', '91988880015', 12);
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 1);
  const { automatizar } = await import('../src/crm/motor.js');
  for (let d = 1; d <= 8; d++) {
    const dia = somaDias(HOJE, d); automatizar(l, em(dia, '09:00'));
    for (const h of ['09:00', '12:00', '17:00']) assert.equal((await rodarDisparoAuto(e, em(dia, h), { conferirAntigo: LIVRE })).enviados, 0, 'dia +' + d);
  }
  // 15/12/2026: sem ninguém decidir, a cadência parada leva para Sem retorno e depois descarta (motivo Sem retorno), sem nenhuma mensagem nova
  assert.equal(envios().length, 1); assert.equal(l.status, 'descarte'); assert.equal(l.descarte?.motivo, 'Sem retorno');
  assert.ok(l.eventos.some((x) => /Cadência parada/.test(x.texto)));
});
await teste('base antiga que respondeu e parou em Em negociação: 5 dias quieto vai para Sem retorno e recebe a mensagem 4', async () => {
  pedidos.length = 0; const e = novo(); ligarBase(e); const l = antigo(e, 'BIA', '91988880016', 12);
  assert.equal((await rodarDisparoAuto(e, MANHA, { conferirAntigo: LIVRE })).enviados, 1);
  aplicar(l, { tipo: 'resposta', texto: 'Obrigada' } as never, em(somaDias(HOJE, 1), '10:00'));
  assert.equal(l.status, 'negociacao');
  automatizar(l, em(somaDias(HOJE, 5), '09:00'));
  assert.equal(l.status, 'negociacao', '4 dias quieto: ainda não');
  const dia = somaDias(HOJE, 6); automatizar(l, em(dia, '09:00'));
  assert.equal(l.status, 'sem_retorno'); assert.ok(l.eventos.some((x) => /Negociação parada: 5 dias/.test(x.texto)));
  assert.equal((await rodarDisparoAuto(e, em(dia, '12:00'), { conferirAntigo: LIVRE })).enviados, 0, 'o encerramento sai às 16h');
  assert.equal((await rodarDisparoAuto(e, em(dia, '16:30'), { conferirAntigo: LIVRE })).enviados, 1, 'base antiga que respondeu recebe a mensagem 4');
  assert.equal(envios().at(-1)!.corpo.template.name, 'encerramento_d7');
  automatizar(l, em(somaDias(dia, 1), '09:00'));
  assert.equal(l.status, 'descarte'); assert.equal(l.descarte?.motivo, 'Sem retorno');
});
await teste('no-show que chegou um dia depois ainda recebe o convite; com 2 dias, remarcado ou sem conferência, não', async () => {
  const falta = (e: Estado, tel: string, dias: number) => { const l = lead(e, 'FALTOU', tel, {}, somaDias(HOJE, -dias)); l.fonte = 'noshow'; l.status = 'negociacao'; l.noShow = true; l.statusDesde = somaDias(HOJE, 1 - dias); l.faseId = `negociacao:${l.statusDesde}:1`; l.pulados = ['orcamento']; l.cardId = 'ns1';
    const fn = e.pipelines.funis.find((x) => x.dimensao === 'agendamento')!, snap = { id: 'ns1', paciente: 'FALTOU', contato: tel, subtitulo: '', valor: 300, itens: [], criadoEm: `${somaDias(HOJE, -dias)}T10:00:00-03:00` };
    e.pipelines.atribuicoes.push({ funilId: fn.id, cardId: 'ns1', stageId: [...fn.stages].sort((a, b) => a.order - b.order)[0].id, enteredAt: MANHA.toISOString(), manual: false, historico: [], originSnapshot: snap, ultimoSnapshot: snap, originStatus: 'faltou', caseStatus: 'aberto' }); return l; };
  const rodar = async (dias: number, conferir?: ReturnType<typeof montarConferidor>) => { pedidos.length = 0; const e = novo(); falta(e, '91988880021', dias); definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA); return (await rodarDisparoAuto(e, MANHA, { conferirAntigo: conferir })).enviados; };
  const marcado = (dias: number) => montarConferidor([], [{ telefone: '91988880021', quando: somaDias(HOJE, dias) + 'T10:00:00-03:00' }]);
  assert.equal(await rodar(2, montarConferidor([], [])), 1, 'um dia depois');
  assert.equal(await rodar(2, marcado(-2)), 1, 'o próprio agendamento que ele faltou não conta');
  assert.equal(await rodar(2, marcado(3)), 0, 'já remarcou');
  assert.equal(await rodar(2), 0, 'sem conferência');
  assert.equal(await rodar(3, montarConferidor([], [])), 0, 'dois dias depois');
});
await teste('consulta no dia do orçamento só barra se for de um serviço orçado', () => {
  const l = { id: 'x', fonte: 'clinilink', cardId: 'orc9', d0: HOJE, telefone: '91988880031' } as never;
  const dia = HOJE + 'T10:00:00-03:00';
  assert.equal(montarConferidor([{ id: 'orc9', itens: ['Ultrassom de abdome'] }], [{ telefone: '91988880031', quando: dia, servicos: ['Consulta clínica'] }])(l), null);
  assert.match(montarConferidor([{ id: 'orc9', itens: ['Ultrassom de abdome'] }], [{ telefone: '91988880031', quando: dia, servicos: ['ULTRASSOM DE ABDOME'] }])(l)!, /já tem agendamento/);
  assert.match(montarConferidor([{ id: 'orc9', itens: [] }], [{ telefone: '91988880031', quando: somaDias(HOJE, 2) + 'T10:00:00-03:00' }])(l)!, /já tem agendamento/);
});
await teste('acima de R$ 500 sem a ligação: segue para Sem retorno e a IA retoma a nova tentativa atrasada, uma por dia', async () => {
  pedidos.length = 0; const e = novo(); const d0 = somaDias(HOJE, -4);
  const l = lead(e, 'CARO', '91988880032', { valor: 900 }, d0);
  aplicar(l, { tipo: 'contato', canal: 'whatsapp', naoFoiRecepcao: true, passo: 'primeiro', msg: 1, auto: true, atendente: 'IA' } as never, em(somaDias(d0, 1), '08:35'));
  automatizar(l, MANHA);
  assert.equal(l.status, 'sem_retorno', 'a ligação não segura mais a cadência');
  definirModoDisparoAuto(e, 'ligado', 'Ana', MANHA);
  const t = em(HOJE, '12:00');
  assert.equal((await rodarDisparoAuto(e, t)).enviados, 0, 'sem conferência no Clinilink, não retoma');
  assert.equal((await rodarDisparoAuto(e, t, { conferirAntigo: montarConferidor([], []) })).enviados, 1);
  assert.equal(envios()[0].corpo.template.name, 'nova_tentativa_d3');
  assert.equal((await rodarDisparoAuto(e, em(HOJE, '16:30'), { conferirAntigo: montarConferidor([], []) })).enviados, 0, 'no máximo uma por dia');
});
await teste('base antiga: a tela só aceita valores dentro das regras', () => {
  const e = novo(); const erro = (a: Record<string, unknown>) => { try { validarConfigAuto({ antigos: a }, configAuto(e)); return ''; } catch (x) { return (x as Error).message; } };
  assert.match(erro({ porDia: 500 }), /1 a 200/); assert.match(erro({ dias: 90 }), /2 a 60/); assert.match(erro({ inicio: 7 }), /entre 8h e 19h/); assert.match(erro({ inicio: 12, fim: 11 }), /início antes do fim/);
});
await teste('conferência no Clinilink: orçamento fechado ou paciente com agendamento depois do orçamento não recebe', () => {
  const e = novo(); const l = antigo(e, 'ANA', '91988880016', 10); l.fonte = 'clinilink'; l.cardId = 'orc1';
  assert.equal(montarConferidor(['orc1'], [])(l), null);
  assert.match(montarConferidor(['outro'], [])(l)!, /não está mais em aberto/);
  assert.match(montarConferidor(['orc1'], [{ telefone: '(91) 98888-0016', quando: somaDias(HOJE, -2) + 'T10:00:00-03:00' }])(l)!, /já tem agendamento/);
  assert.equal(montarConferidor(['orc1'], [{ telefone: '91988880016', quando: somaDias(HOJE, -40) + 'T10:00:00-03:00' }])(l), null, 'agendamento anterior ao orçamento não conta');
});

const { precisaSincronizar } = await import('../src/crm/pipeline/ingestao.js');
await teste('antes da primeira rodada do dia o CRM sincroniza de novo com o Clinilink; depois não repete, salvo erro', () => {
  const as = (h: string) => new Date(`2026-11-30T${h}:00-03:00`), iso = (h: string) => as(h).toISOString();
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('03:00') }, as('08:00')), true, 'só a rotina das 03:00 rodou');
  assert.equal(precisaSincronizar({}, as('08:00')), true);
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('08:00') }, as('08:10')), false);
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('08:00') }, as('09:00')), true, 'de hora em hora durante o dia');
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('18:30') }, as('19:40')), false, 'depois das 19h para');
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('03:00') }, as('06:00')), false, 'antes das 7h não');
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('08:00'), erro: 'x' }, as('08:10')), false);
  assert.equal(precisaSincronizar({ ultimaExecucao: iso('08:00'), erro: 'x' }, as('08:30')), true, 'com erro tenta de novo em 30 min');
});

console.log(`\n${ok} testes passaram${process.exitCode ? ', COM FALHAS' : ''}.`);
servidor.close(); process.exit(process.exitCode ?? 0);
