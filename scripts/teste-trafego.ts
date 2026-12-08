/**
 * Automações de tráfego: regras do CFM e da Meta, decisões da IA e as travas de dinheiro. Rodar: npx tsx scripts/teste-trafego.ts
 * A Meta e o Supabase são simulados aqui dentro: este teste nunca chama nada de verdade.
 */
import assert from 'node:assert/strict';

for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'META_APP_SECRET', 'META_WHATSAPP_NUMERO', 'UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL']) delete process.env[k];
Object.assign(process.env, { SUPABASE_URL: 'http://banco.teste', SUPABASE_SERVICE_ROLE_KEY: 'x', META_ADS_TOKEN: 'token-de-teste', META_AD_ACCOUNT_ID: 'act_123', META_PAGE_ID: '456' });

// ---- mundo de mentira
const tabela = new Map<string, Record<string, unknown>>();
const naMeta: { caminho: string; corpo: Record<string, string> }[] = [];
let gastoMes = 0, falharEm = '';
globalThis.fetch = (async (u: string | URL, o: RequestInit = {}) => {
  const url = new URL(String(u)), json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
  if (url.host === 'banco.teste') {
    if (!url.pathname.endsWith('/aquisicao_campanhas')) return json([]);
    if (o.method === 'POST') { for (const l of JSON.parse(String(o.body)) as { id: string }[]) tabela.set(l.id, l); return new Response(null, { status: 201 }); }
    const f = url.searchParams.get('id') ?? '';
    return json([...tabela.values()].filter((l) => (f.startsWith('eq.') ? l.id === f.slice(3) : f.startsWith('like.') ? String(l.id).startsWith(f.slice(5).replace('*', '')) : true)));
  }
  if (url.host === 'graph.facebook.com') {
    assert.equal((o.headers as Record<string, string>).Authorization, 'Bearer token-de-teste');
    assert.ok(!url.search.includes('token-de-teste'), 'o token nunca vai no endereço');
    if (url.pathname.endsWith('/insights')) return json({ data: gastoMes ? [...tabela.values()].flatMap((l) => ((l.dados as { variacoes?: { metaAnuncioId?: string }[] }).variacoes ?? [])).filter((v) => v.metaAnuncioId).slice(0, 1).map((v) => ({ ad_id: v.metaAnuncioId, ad_name: 'x', campaign_id: 'c', spend: String(gastoMes) })) : [] });
    const caminho = url.pathname.split('/').slice(2).join('/');
    if (falharEm && caminho.endsWith(falharEm)) return json({ error: { message: 'erro simulado', code: 100 } }, 400);
    naMeta.push({ caminho, corpo: Object.fromEntries(new URLSearchParams(String(o.body ?? ''))) });
    return caminho.endsWith('/adimages') ? json({ images: { a: { hash: 'hash' + naMeta.length } } }) : json({ id: 'm' + naMeta.length });
  }
  throw new Error('rede bloqueada no teste: ' + url.host);
}) as typeof fetch;

const { conferirTexto, faltaIdentificacao, rodape } = await import('../src/trafego/conformidade.js');
const { avaliarDemanda, avaliarLinha, configPadrao, economia, juntar } = await import('../src/trafego/motor.js');
const { modeloPronto } = await import('../src/trafego/ia.js');
const S = await import('../src/trafego/servico.js');
const { listarCampanhas } = await import('../src/aquisicao/campanhas.js');
const { lerPlano, gravarPlano } = await import('../src/trafego/armazem.js');
type Linha = import('../src/trafego/tipos.js').Linha;

let ok = 0;
const teste = async (nome: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n        ${(e as Error).message}`); process.exitCode = 1; }
};
const bloqueia = (t: string, preco: number | null = null) => conferirTexto(t, 'x', preco).some((a) => a.nivel === 'bloqueia');

console.log('Regras de publicidade (CFM 2.336/2023 e Meta)');
await teste('reprova o que a resolução proíbe', () => {
  for (const t of ['Resultado garantido', 'Garanta a sua cura', 'Garantimos a melhora', 'A cura para o seu problema', 'Somos a melhor clínica de Belém', 'Referência em urologia', 'Tratamento milagroso', 'Não espere piorar', 'Consulta grátis', 'Ganhe um brinde', 'Veja o antes e depois', 'Você sofre com diabetes?', 'Você tem pressão alta?', 'Procedimento sem dor', 'A única em Belém'])
    assert.ok(bloqueia(t), `deveria reprovar: ${t}`);
});
await teste('aprova anúncio normal, inclusive os que a clínica já usa', () => {
  for (const t of ['Urologista por R$150', 'Marque sua consulta pelo WhatsApp', 'Procura dermatologista? Fale com a gente', 'Atendimento no Guamá e no Telégrafo', 'Você tem exames para fazer?', 'Ultrassom com hora marcada', 'Clique e garanta seu horário', 'Chame para garantir a sua vaga', 'Curativos e vacinas'])
    assert.ok(!bloqueia(t, 150), `não deveria reprovar: ${t} (${JSON.stringify(conferirTexto(t, 'x', 150))})`);
});
await teste('preço: só o que uma pessoa informou', () => {
  assert.ok(bloqueia('Consulta por R$ 99', 100)); assert.ok(bloqueia('Consulta por R$ 100')); assert.ok(!bloqueia('Consulta por R$ 100', 100)); assert.ok(!bloqueia('Exame por R$ 1.250,50', 1250.5));
});
await teste('o modelo pronto (sem IA) passa em todas as regras', () => {
  for (const preco of [null, 100, 1250.5]) { const m = modeloPronto({ servico: 'Dermatologista', preco, unidades: ['Guamá'], orcamentoDia: 30, dias: 7, idadeMin: 18, idadeMax: 65, genero: 'todos', raioKm: 15, diferenciais: '' }); assert.equal(m.variacoes.length, 4); for (const v of m.variacoes) assert.ok(!conferirTexto(`${v.titulo}\n${v.texto}\n${v.descricao}`, 'x', preco, ['Guamá']).some((a) => a.nivel === 'bloqueia'), v.titulo); }
});
await teste('unidade só a que foi marcada para o serviço', () => {
  const b = (t: string, u: string[]) => conferirTexto(t, 'x', null, u).some((a) => a.nivel === 'bloqueia');
  assert.ok(b('Atendimento no Telégrafo', ['Guamá'])); assert.ok(b('Em nossas duas unidades', ['Guamá'])); assert.ok(b('Escolha a unidade mais perto de você', ['Guamá']));
  assert.ok(!b('Atendimento no Guamá', ['Guamá'])); assert.ok(!b('Guamá e Telégrafo, escolha a unidade mais perto', ['Guamá', 'Telégrafo']));
});
await teste('identificação obrigatória da clínica e do diretor técnico (art. 5º)', () => {
  const c = configPadrao();
  assert.equal(faltaIdentificacao(c).length, 3);
  c.identificacao = { clinica: 'Clínica Clinex', registroCrm: 'CRM-PA 1', diretor: 'Dr. Fulano', crmDiretor: 'CRM-PA 2', rqeDiretor: '' };
  assert.deepEqual(faltaIdentificacao(c), []);
  assert.match(rodape(c), /Clínica Clinex · CRM-PA 1 \| Diretor técnico: Dr\. Fulano, médico, CRM-PA 2$/);
});

console.log('Decisões');
const cfg = { ...configPadrao(), metaAgendamento: 40, tetoDia: 200, tetoMes: 3000 };
const linha = (x: Partial<Linha>): Linha => ({ nome: 'Anúncio', pessoas: 30, agendaram: 5, pagaram: 2, receita: 200, gasto: null, impressoes: 5000, cliques: 100, frequencia: 1.5, ...x });
const tipos = (x: Partial<Linha>, media = 16, folga = 100) => avaliarLinha(linha(x), cfg, media, folga).map((p) => p.tipo);
const doPlano = { planoId: 'p', ativo: true, verbaDia: 50, diasDesdeVerba: 10 };
await teste('pausa o que gastou o dobro do aceito e não agendou ninguém', () => {
  assert.deepEqual(tipos({ ...doPlano, pessoas: 8, agendaram: 0, gasto: 80 }), ['pausar']);
  assert.deepEqual(tipos({ ...doPlano, pessoas: 8, agendaram: 0, gasto: 79 }), []);
});
await teste('reduz o caro e aumenta o barato, sem passar do teto', () => {
  assert.deepEqual(tipos({ ...doPlano, gasto: 400, agendaram: 5 }), ['reduzir']);
  const a = avaliarLinha(linha({ ...doPlano, gasto: 100, agendaram: 5 }), cfg, 16, 100)[0];
  assert.deepEqual(a.acao, { tipo: 'verba', planoId: 'p', de: 50, para: 60 });
  assert.deepEqual(avaliarLinha(linha({ ...doPlano, gasto: 100, agendaram: 5 }), cfg, 16, 4)[0].acao, { tipo: 'verba', planoId: 'p', de: 50, para: 54 });
  assert.deepEqual(tipos({ ...doPlano, gasto: 100, agendaram: 5 }, 16, 0), []); // sem folga no teto
});
await teste('espera 3 dias entre uma mudança de verba e outra', () => { assert.deepEqual(tipos({ ...doPlano, diasDesdeVerba: 2, gasto: 100, agendaram: 5 }), []); });
await teste('anúncio que não foi criado aqui só vira recomendação, nunca ação', () => {
  const p = avaliarLinha(linha({ ativo: true, gasto: 200, agendaram: 0, pessoas: 5 }), cfg, 16, 100)[0];
  assert.equal(p.tipo, 'pausar'); assert.equal(p.acao, undefined); assert.match(p.fazer, /Gerenciador da Meta/);
  assert.deepEqual(tipos({ ativo: false, gasto: 200, agendaram: 0, pessoas: 5 }), []); // já está pausado
});
await teste('sem a Meta, ainda acha o campeão e o gargalo de atendimento', () => {
  assert.deepEqual(tipos({ nome: 'Dermato', pessoas: 63, agendaram: 17 }, 14.5), ['destaque']);
  assert.deepEqual(tipos({ pessoas: 60, agendaram: 3 }), ['atendimento']);
  assert.deepEqual(tipos({ pessoas: 19, agendaram: 0 }), []); // amostra pequena: não opina
});
await teste('sugere campanha para o que as pessoas procuram e ninguém anuncia', () => {
  const p = avaliarDemanda([{ nome: 'consulta', n: 415 }, { nome: 'urologista', n: 122 }, { nome: 'cardiologista', n: 40 }, { nome: 'neurologia', n: 30 }, { nome: 'qual', n: 74 }], [{ nome: 'neurologia', n: 12 }], ['Urologista por R$150'], cfg);
  assert.deepEqual(p.map((x) => [x.tipo, x.alvo]), [['criar', 'Cardiologista'], ['alerta', 'neurologia']]);
});
await teste('quanto vale cada conversa, com o que já foi pago', () => { const e = economia({ pessoas: 360, agendaram: 60, pagaram: 16, receita: 2290 }); assert.equal(Math.round(e.porConversa! * 100), 636); assert.equal(economia({ pessoas: 0, agendaram: 0, pagaram: 0, receita: 0 }).porConversa, null); });
await teste('decisão não repete, a dispensada descansa 7 dias e a vencida some', () => {
  let n = 0; const id = () => 'd' + ++n, t = (d: number) => new Date(Date.UTC(2026, 11, d)), prop = avaliarLinha(linha({ pessoas: 60, agendaram: 3 }), cfg, 16, 0);
  let ds = juntar([], prop, t(1), id); assert.equal(ds.length, 1);
  ds = juntar(ds, prop, t(2), id); assert.equal(ds.length, 1); assert.equal(ds[0].id, 'd1');
  Object.assign(ds[0], { status: 'dispensada', fechadaEm: t(2).toISOString() });
  assert.equal(juntar(ds, prop, t(5), id).filter((d) => d.status === 'pendente').length, 0);
  assert.equal(juntar(ds, prop, t(12), id).filter((d) => d.status === 'pendente').length, 1);
  assert.equal(juntar(juntar([], prop, t(1), id), [], t(2), id).length, 0);
});

console.log('Do rascunho ao ar, com as travas');
const BRIEF = { servico: 'Dermatologista', preco: '100', unidades: ['Guamá'], orcamentoDia: 30, dias: 10 };
const recusa = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message) || assert.fail(`mensagem inesperada: ${e.message}`));
let id = '';
await teste('cria o rascunho e recusa briefing inválido', async () => {
  const p = await S.criarPlano(BRIEF, 'Teste'); id = p.id;
  assert.equal(p.status, 'rascunho'); assert.equal(naMeta.length, 0);
  await recusa(S.criarPlano({ ...BRIEF, orcamentoDia: 5 }, 'T'), /Verba por dia/); await recusa(S.criarPlano({ ...BRIEF, servico: '' }, 'T'), /anunciado/); await recusa(S.criarPlano({ ...BRIEF, dias: 400 }, 'T'), /Duração/); await recusa(S.criarPlano({ ...BRIEF, unidades: [] }, 'T'), /unidade/);
});
await teste('o rascunho não aparece como campanha do funil', async () => { assert.equal((await listarCampanhas(true)).length, 0); });
await teste('não aprova texto fora das regras', async () => {
  const p = (await lerPlano(id))!, original = p.variacoes[0].texto;
  await S.editarPlano(id, { variacoes: p.variacoes.map((v, i) => (i ? v : { ...v, texto: 'Resultado garantido!' })) }, 'T');
  await recusa(S.aprovarPlano(id, 'T'), /corrija/);
  await S.editarPlano(id, { variacoes: p.variacoes.map((v, i) => (i ? v : { ...v, texto: original })) }, 'T');
});
await teste('aprovar cria a campanha rastreada, pausada', async () => {
  const p = await S.aprovarPlano(id, 'T'), cs = await listarCampanhas(true);
  assert.equal(cs.length, 1); assert.equal(cs[0].status, 'pausada'); assert.equal(cs[0].codigo, p.codigo);
  await S.aprovarPlano(id, 'T'); assert.equal((await listarCampanhas(true)).length, 1);
});
await teste('não publica sem identificação, teto e imagens', async () => { await recusa(S.publicarPlano(id, 'T'), /clínica e diretor.*teto.*imagem/i); assert.equal(naMeta.length, 0); });
await teste('não deixa a IA trabalhar sozinha sem limites', async () => { await recusa(S.mudarConfig({ modo: 'autonomo' }, 'T'), /falta: teto por dia/); });
await teste('publica tudo pausado, sem público por saúde e com o rodapé do CFM', async () => {
  await S.mudarConfig({ tetoDia: '50', tetoMes: '1.000,00', metaAgendamento: '40', identificacao: { registroCrm: 'CRM-PA 1', diretor: 'Dr. Fulano', crmDiretor: 'CRM-PA 2' } }, 'T');
  for (const v of (await lerPlano(id))!.variacoes) await S.porImagem(id, v.id, 'A'.repeat(200), 'T');
  naMeta.length = 0;
  const p = await S.publicarPlano(id, 'T');
  assert.equal(p.status, 'publicado');
  const em = (c: string) => naMeta.filter((x) => x.caminho.endsWith(c)).map((x) => x.corpo);
  assert.deepEqual([em('campaigns').length, em('adsets').length, em('adcreatives').length, em('ads').length], [1, 1, 4, 4]);
  for (const c of [...em('campaigns'), ...em('adsets'), ...em('ads')]) assert.equal(c.status, 'PAUSED');
  const conj = em('adsets')[0], alvo = JSON.parse(conj.targeting);
  assert.equal(conj.daily_budget, '3000'); assert.ok(conj.end_time); assert.equal(conj.destination_type, 'WHATSAPP');
  assert.deepEqual(Object.keys(alvo).sort(), ['age_max', 'age_min', 'geo_locations', 'targeting_automation']);
  const l = JSON.parse(em('adcreatives')[0].object_story_spec).link_data;
  assert.match(l.message, /Diretor técnico: Dr\. Fulano/);
  assert.ok(JSON.parse(l.page_welcome_message).text_format.message.autofill_message.content.includes(`(ref: ${p.codigo})`));
});
await teste('se a Meta falhar no meio, tentar de novo continua sem duplicar', async () => {
  const q = await S.criarPlano({ ...BRIEF, servico: 'Urologista' }, 'T'); await S.aprovarPlano(q.id, 'T');
  for (const v of (await lerPlano(q.id))!.variacoes) await S.porImagem(q.id, v.id, 'A'.repeat(200), 'T');
  naMeta.length = 0; falharEm = '/ads';
  await recusa(S.publicarPlano(q.id, 'T'), /A Meta recusou/);
  falharEm = ''; await S.publicarPlano(q.id, 'T');
  assert.equal(naMeta.filter((x) => x.caminho.endsWith('campaigns')).length, 1); assert.equal(naMeta.filter((x) => x.caminho.endsWith('adsets')).length, 1); assert.equal(naMeta.filter((x) => x.caminho.endsWith('adcreatives')).length, 4);
});
await teste('depois de publicada, os textos não mudam mais', async () => { await recusa(S.editarPlano(id, { nome: 'Outro' }, 'T'), /já foi publicada/); });
await teste('ativa dentro do teto e a campanha entra por último', async () => {
  naMeta.length = 0; const p = await S.ativarPlano(id, 'T');
  assert.equal(p.status, 'ativo'); assert.equal(naMeta.at(-1)!.caminho, p.meta!.campanhaId); assert.equal(naMeta.at(-1)!.corpo.status, 'ACTIVE');
  assert.equal((await listarCampanhas(true)).find((c) => c.id === p.campanhaId)!.status, 'ativa');
});
await teste('não ativa o que passa do teto por dia nem do teto do mês', async () => {
  const outro = [...tabela.values()].map((l) => l.dados as { id: string; briefing?: { servico: string } }).find((d) => d.briefing?.servico === 'Urologista')!;
  naMeta.length = 0;
  await recusa(S.ativarPlano(outro.id, 'T'), /teto por dia/);
  await S.mudarConfig({ tetoDia: '500' }, 'T'); gastoMes = 1000;
  await recusa(S.ativarPlano(outro.id, 'T'), /teto do mês/); gastoMes = 0;
  assert.equal(naMeta.length, 0);
});
await teste('não arquiva campanha no ar; pausar para o gasto', async () => {
  await recusa(S.arquivarPlano(id, 'T'), /Pause/);
  naMeta.length = 0; const p = await S.pausarPlano(id, 'T');
  assert.equal(p.status, 'pausado'); assert.deepEqual(naMeta.map((x) => [x.caminho, x.corpo.status]), [[p.meta!.campanhaId, 'PAUSED']]);
  await S.pausarPlano(id, 'T'); assert.equal(naMeta.length, 1);
});
await teste('desligar um limite tira a IA do modo sozinha', async () => {
  assert.equal((await S.mudarConfig({ modo: 'autonomo' }, 'T')).modo, 'autonomo');
  assert.equal((await S.mudarConfig({ tetoMes: '' }, 'T')).modo, 'aprovacao');
});
await teste('teto do mês e fim do prazo pausam em qualquer modo, até com a IA desligada', async () => {
  await S.mudarConfig({ tetoMes: '1000', modo: 'desligado' }, 'T'); await S.ativarPlano(id, 'T');
  gastoMes = 1200; naMeta.length = 0;
  assert.match((await S.rodada('teste')).pulou!, /desligada/);
  assert.equal((await lerPlano(id))!.status, 'pausado'); gastoMes = 0;
  const p = (await lerPlano(id))!; p.status = 'ativo'; p.ativadoEm = new Date(Date.now() - 11 * 86_400_000).toISOString(); await gravarPlano(p);
  await S.rodada('teste'); assert.equal((await lerPlano(id))!.status, 'pausado');
});

console.log(`\n${ok} cenários ok`);
process.exit(process.exitCode ?? 0);
