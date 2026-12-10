  /* ------------------------------------------------------------------ aba Regras e recomendações */
  /* recomendações calculadas dos últimos 30 dias; "dispensar" esconde por 7 dias */
  function recomendacoes() {
    const h = hojeISO(), de = somaDias(h, -29);
    const camps = campsVis().filter((c) => !encerrada(c));
    const tc = camps.map((c) => ({ c, t: somar(c.ads, de, h) }));
    const tot = somar(adsDe(camps), de, h);
    const out = [];
    const add = (r) => { const d = O.dispensadas[r.id]; if (!d || Date.now() - d > 7 * DIA) out.push(r); };
    /* 1. Google limitado pelo orçamento e com custo bom */
    for (const x of tc) {
      const po = perdaOrc(x.c);
      if (po != null && po > 0.1 && chave(x.c) && x.t.ag && (!tot.cpa || x.t.cpa <= tot.cpa * 1.15)) {
        const novo = Math.ceil((x.c.dem * x.c.orc0) / 5) * 5, ganho = x.t.ag * (novo / orcDe(x.c) - 1) * 0.8;
        add({ id: 'orc-' + x.c.id, tom: 'ok', ic: 'foguete', tit: 'Aumentar o orçamento de ' + x.c.nome, txt: 'Perde ' + pc(po * 100) + ' das buscas por falta de orçamento e o custo por agendamento (' + rs(x.t.cpa) + ') está dentro da média. Passar de ' + rs(orcDe(x.c)) + ' para ' + rs(novo) + ' por dia.', imp: 'cerca de +' + n0(ganho) + ' agendamentos por mês', acoes: [['Aplicar ' + rs(novo) + '/dia', 'recOrc', x.c.id + '|' + novo]] });
      }
    }
    /* 2. buscas irrelevantes gastando */
    if (G.plat !== 'meta') {
      const lixo = termosDe(metricasPalavras(de, h)).filter((x) => x.tm.lixo && !x.neg && x.g > 0);
      const gl = soma(lixo, (x) => x.g);
      if (gl > 15) add({ id: 'neg-' + h.slice(0, 7), tom: 'warn', ic: 'filtro', tit: 'Negativar ' + plural(lixo.length, 'busca irrelevante', 'buscas irrelevantes'), txt: 'Termos como "' + esc(lixo.slice(0, 3).map((x) => x.tm.texto).join('", "')) + '" gastaram ' + rs(gl) + ' em 30 dias sem trazer consulta particular.', imp: 'economia de cerca de ' + rs0(gl) + ' por mês', acoes: [['Negativar todas', 'negTodas'], ['Ver termos', 'irTermos']] });
    }
    /* 3. anúncio reprovado */
    for (const ad of adsDe(camps)) if (chave(ad) && reprovadoEm(ad, Date.now())) add({ id: 'rep-' + ad.id, tom: 'err', ic: 'alerta', tit: 'Anúncio reprovado: ' + ad.nome, txt: ad.rep, imp: 'o conjunto entrega com um anúncio a menos', acoes: [['Corrigir', 'corrigir', ad.id]] });
    /* 4. custo por agendamento muito acima da média */
    for (const x of tc) {
      if (!chave(x.c) || x.t.g < 300 || !tot.cpa || x.c.obj === 'alcance' || x.c.obj === 'video') continue; // reconhecimento e vídeo não existem para agendar
      const cpa = valorOrd(x.t, 'cpa');
      if (cpa > tot.cpa * 1.6) add({ id: 'cpa-' + x.c.id, tom: 'err', ic: 'dinheiro', tit: 'Custo por agendamento alto em ' + x.c.nome, txt: (ok(x.t.cpa) ? rs(x.t.cpa) : 'Nenhum agendamento') + ' contra ' + rs(tot.cpa) + ' da média da conta, com ' + rs(x.t.g) + ' investidos em 30 dias.', imp: 'libera cerca de ' + rs0(orcDe(x.c) * 0.3 * 30) + ' por mês', acoes: [['Reduzir 30%', 'recOrc', x.c.id + '|' + Math.max(5, Math.round(orcDe(x.c) * 0.7))], ['Pausar', 'ligar', null, x.c.id]] });
    }
    /* 5. retorno alto: escalar (Meta, aos poucos) */
    for (const x of tc) {
      if (!chave(x.c) || x.c.p !== 'meta' || x.t.g < 300 || !tot.roas || !(x.t.roas > tot.roas * 1.4) || x.t.ag < 5) continue;
      const novo = Math.round(orcDe(x.c) * 1.2);
      add({ id: 'esc-' + x.c.id, tom: 'ok', ic: 'foguete', tit: 'Escalar ' + x.c.nome, txt: 'ROAS de ' + xr(x.t.roas) + ' contra ' + xr(tot.roas) + ' da conta. Subir 20% (até ' + rs(novo) + ' por dia) mantém o aprendizado estável.', imp: 'cerca de +' + n0(x.t.ag * 0.15) + ' agendamentos por mês', acoes: [['Subir 20%', 'recOrc', x.c.id + '|' + novo]] });
    }
    /* 6. criativo cansado */
    for (const ad of adsDe(camps)) {
      if (!chave(ad) || ad.p !== 'meta') continue;
      const cs = cansaco(ad);
      if (cs && cs.queda > 0.25) add({ id: 'fad-' + ad.id, tom: 'warn', ic: 'criativos', tit: 'Criativo cansado: ' + ad.nome, txt: 'O CTR caiu ' + pc(cs.queda * 100) + ' na última semana' + (cs.freq ? ' (frequência ' + F2f(cs.freq) + ')' : '') + '. Suba uma variação nova no mesmo conjunto.', imp: 'recupera o custo por lead', acoes: [['Ver o anúncio', 'abrir', 'resumo', ad.id]] });
    }
    /* 7. índice de qualidade baixo */
    const qsb = KWS.filter((k) => (G.plat === 'todas' || G.plat === 'google') && chave(k) && !encerrada(k) && k.qs <= 4);
    if (qsb.length) add({ id: 'qs-' + qsb.map((k) => k.id).join(','), tom: 'warn', ic: 'palavras', tit: plural(qsb.length, 'palavra-chave com índice de qualidade baixo', 'palavras-chave com índice de qualidade baixo'), txt: qsb.slice(0, 4).map((k) => k.nome).join(', ') + '. Título com a palavra, página do site sobre o assunto e um grupo próprio baixam o CPC.', imp: 'CPC mais baixo e mais impressões', acoes: [['Ver palavras', 'irPalavras']] });
    /* 8. aprendizado limitado */
    for (const c of camps) {
      if (c.p !== 'meta' || !chave(c)) continue;
      const lim = c.conj.filter((cj) => chave(cj) && (aprendizado(cj) || {}).t === 'Aprendizado limitado');
      if (lim.length >= 2) add({ id: 'apr-' + c.id, tom: 'info', ic: 'publicos', tit: 'Juntar conjuntos de ' + c.nome, txt: plural(lim.length, 'conjunto está', 'conjuntos estão') + ' com aprendizado limitado (poucos resultados por semana). Juntar públicos parecidos num conjunto só dá mais dados para o Meta otimizar.', imp: 'entrega mais estável', acoes: [['Ver conjuntos', 'descer', null, c.id]] });
    }
    /* 9. resposta lenta */
    const ls = leadsEntre(de, h, (L) => L.origem === 'WhatsApp' && !L.ia);
    const lentos = ls.filter((L) => L.prim > 60).length;
    if (ls.length >= 20 && lentos / ls.length > 0.15) {
      const r = (f) => por100(ls.filter((L) => f(L) && L.vaiAg).length, ls.filter(f).length);
      add({ id: 'resp-' + h.slice(0, 7), tom: 'warn', ic: 'relogio', tit: 'Leads esperando mais de 1 hora pela primeira resposta', txt: pc(por100(lentos, ls.length)) + ' dos leads do WhatsApp atendidos pela equipe. Quem é respondido em até 15 minutos agenda ' + pc(r((L) => L.prim <= 15)) + '; depois de 1 hora, ' + pc(r((L) => L.prim > 60)) + '.', imp: 'mais agendamentos sem gastar mais', acoes: [['Abrir o CRM', 'aba', 'crm']] });
    }
    /* 10. teto do mês */
    const [m0, m1] = janela('mes');
    const tm = somar(adsDe(campsVis()), m0, m1);
    const totalMes = difDias(m0, somaDias(somaDias(m0, 32).slice(0, 8) + '01', -1)) + 1, dias = difDias(m0, m1) + fracHoje();
    const proj = dias > 0 ? (tm.g / dias) * totalMes : 0;
    if (proj > O.teto * 1.03) add({ id: 'teto-' + m0, tom: 'warn', ic: 'alerta', tit: 'O ritmo passa do teto do mês', txt: 'Projeção de ' + rs0(proj) + ' para um teto de ' + rs0(O.teto) + '.', imp: 'evita estourar ' + rs0(proj - O.teto), acoes: [['Editar teto', 'teto']] });
    const peso = { err: 0, warn: 1, ok: 2, info: 3 };
    return out.sort((p, q) => peso[p.tom] - peso[q.tom]);
  }
  function recHtml(r) {
    return '<div class="gt-rec"><span class="ic ' + r.tom + '">' + ico(r.ic, 18) + '</span><div><b>' + esc(r.tit) + '</b><p>' + esc(r.txt) + '</p>' + (r.imp ? '<span class="gt-imp">' + esc(r.imp) + '</span>' : '') + '</div><div class="ac">' +
      r.acoes.map((a, i) => btn(a[0], a[1], { v: a[2], id: a[3] || (a[1] === 'corrigir' ? a[2] : null), c: 'sm' + (i === 0 ? ' pri' : '') })).join('') + btn('', 'dispensar', { v: r.id, c: 'sm ghost', ico: 'fechar', aria: 'Dispensar recomendação', tit: 'Dispensar por 7 dias' }) + '</div></div>';
  }
  ACOES.recOrc = (v) => { const [id, val] = String(v).split('|'); const c = POR[id]; if (c) mudarOrc(c, Number(val), 'Você (recomendação)'); };
  ACOES.dispensar = (v) => { O.dispensadas[v] = Date.now(); gravar(); avisar('Recomendação dispensada por 7 dias.'); pintar(); };
  ACOES.irTermos = () => { G.aba = 'palavras'; G.palAba = 'termos'; pintar(); };
  ACOES.irPalavras = () => { G.aba = 'palavras'; G.palAba = 'palavras'; G.ordPal = { col: 'qs', dir: 1 }; pintar(); };

  /* ---------------- regras automáticas */
  const REGRAS0 = () => [
    { id: 'r1', nome: 'Pausar anúncio que não agenda', alvo: 'anuncios', met: 'cpa', op: '>', val: 120, jan: 7, min: 150, acao: 'pausar', on: true },
    { id: 'r2', nome: 'Avisar quando o custo por lead subir', alvo: 'campanhas', met: 'cpl', op: '>', val: 28, jan: 3, min: 60, acao: 'avisar', on: true },
    { id: 'r3', nome: 'Subir orçamento de campanha com retorno alto', alvo: 'campanhas', met: 'roas', op: '>', val: 4, jan: 7, min: 250, acao: 'subir', on: false },
    { id: 'r4', nome: 'Pausar anúncio com frequência alta', alvo: 'anuncios', met: 'freq', op: '>', val: 3.5, jan: 7, min: 50, acao: 'pausar', on: false },
  ];
  const regras = () => { if (!O.regras) O.regras = REGRAS0(); return O.regras; };
  const ALVOS = [['campanhas', 'campanhas'], ['conjuntos', 'conjuntos e grupos'], ['anuncios', 'anúncios']];
  const MET_REGRA = [['cpa', 'custo por agendamento'], ['cpl', 'custo por lead'], ['roas', 'ROAS'], ['ctr', 'CTR'], ['freq', 'frequência'], ['g', 'valor usado'], ['tx', 'taxa de agendamento']];
  const ACAO_REGRA = [['pausar', 'pausar'], ['avisar', 'só avisar'], ['subir', 'subir o orçamento em 20%'], ['descer', 'baixar o orçamento em 20%']];
  const fmtRegra = (met, v) => (M[met] ? M[met].f(Number(v)) : v);
  const frase = (r) => 'Se ' + (MET_REGRA.find((x) => x[0] === r.met) || [0, r.met])[1] + ' ' + (r.op === '>' ? 'passar de' : 'ficar abaixo de') + ' ' + fmtRegra(r.met, r.val) + ' nos últimos ' + r.jan + ' dias (com pelo menos ' + rs0(r.min) + ' investidos), ' + (ACAO_REGRA.find((x) => x[0] === r.acao) || [0, r.acao])[1] + ' ' + (r.acao === 'subir' || r.acao === 'descer' ? 'da campanha' : 'os ' + (ALVOS.find((x) => x[0] === r.alvo) || [0, r.alvo])[1]) + '.';
  function avaliarRegra(r) {
    const h = hojeISO(), de = somaDias(h, -(Number(r.jan) - 1));
    const camps = campsVis().filter((c) => !encerrada(c));
    const itens = r.alvo === 'campanhas' ? camps : r.alvo === 'conjuntos' ? camps.flatMap((c) => c.conj) : adsDe(camps);
    return itens.filter((x) => chave(x)).map((x) => ({ x, t: somar(adsDe([x]), de, h) })).filter((y) => {
      if (y.t.g < Number(r.min || 0)) return false;
      const v = valorOrd(y.t, r.met);
      if (v == null) return false;
      return r.op === '>' ? v > Number(r.val) : v < Number(r.val);
    });
  }
  function executarRegra(r) {
    const achados = avaliarRegra(r), por = 'Regra: ' + r.nome;
    let n = 0;
    for (const y of achados) {
      const c = campDe(y.x);
      if (r.acao === 'pausar') { (O.status[y.x.id] = O.status[y.x.id] || []).push({ em: Date.now(), v: false }); registrar(y.x, 'Status', 'Ativo', 'Pausado', por); }
      else if (r.acao === 'subir' || r.acao === 'descer') { if (y.x.tipo !== 'campanha' && achados.some((z) => z.x === c)) continue; mudarOrc(c, Math.max(5, Math.round(orcDe(c) * (r.acao === 'subir' ? 1.2 : 0.8))), por, true); }
      O.regrasLog.unshift({ em: Date.now(), regra: r.nome, item: y.x.nome, acao: (ACAO_REGRA.find((x) => x[0] === r.acao) || [0, r.acao])[1], valor: fmtRegra(r.met, valorOrd(y.t, r.met)) });
      n++;
    }
    O.regrasLog = O.regrasLog.slice(0, 200);
    r.ultima = Date.now();
    gravar();
    if (r.acao !== 'avisar' && n) garantirDados(true);
    return n;
  }
  function viewRegras() {
    const recs = recomendacoes();
    let h = '<div class="gt-g gt-g21"><section class="gt-card"><div class="gt-ch"><div><h3>Recomendações</h3><p>Calculadas com os últimos 30 dias · ' + plural(recs.length, 'aberta', 'abertas') + '</p></div>' + (Object.keys(O.dispensadas).length ? btn('Mostrar dispensadas', 'reabrirRecs', { c: 'sm ghost' }) : '') + '</div>' +
      (recs.length ? recs.map(recHtml).join('') : vazio('Tudo em dia', 'Nenhuma recomendação aberta agora.')) + '</section>';
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Execuções das regras</h3><p>As últimas 20</p></div></div>' + (O.regrasLog.length ? '<ul class="gt-tl">' + O.regrasLog.slice(0, 20).map((l) => '<li class="' + (l.acao === 'pausar' ? 'err' : 'ok') + '"><i>' + ico('robo', 13) + '</i><div><b>' + esc(l.item) + '</b><small>' + esc(l.acao) + ' · ' + esc(l.valor) + ' · ' + quando(l.em) + '<br>' + esc(l.regra) + '</small></div></li>').join('') + '</ul>' : vazio('Nenhuma execução ainda', 'Use "Testar agora" para ver o que cada regra pegaria.')) + '</section></div>';
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Regras automáticas</h3><p>Conferem os números e agem sozinhas. Na demonstração rodam quando você clica em Executar.</p></div>' + btn('Nova regra', 'regraNova', { c: 'pri', ico: 'mais' }) + '</div>';
    for (const r of regras()) {
      const teste = G.regraTeste && G.regraTeste.id === r.id ? G.regraTeste.res : null;
      h += '<div class="gt-rec"><button type="button" class="gt-tg" aria-pressed="' + !!r.on + '"' + at('regraOn', r.id) + ' aria-label="' + (r.on ? 'Desligar ' : 'Ligar ') + esc(r.nome) + '"></button><div><b>' + esc(r.nome) + '</b><p>' + esc(frase(r)) + (r.ultima ? ' Última execução: ' + quando(r.ultima) + '.' : '') + '</p>' +
        (teste ? '<div class="gt-res" style="margin-top:8px">' + (teste.length ? '<b>Pegaria ' + plural(teste.length, 'item', 'itens') + ' agora:</b><br>' + teste.slice(0, 8).map((y) => esc(y.x.nome) + ' (' + fmtRegra(r.met, valorOrd(y.t, r.met)) + ')').join('<br>') + (teste.length > 8 ? '<br>e mais ' + (teste.length - 8) : '') : 'Nenhum item cumpre a condição agora.') + '</div>' : '') +
        '</div><div class="ac">' + btn('Testar agora', 'regraTestar', { v: r.id, c: 'sm' }) + btn('Executar', 'regraExec', { v: r.id, c: 'sm', dis: !r.on }) + btn('', 'regraEditar', { v: r.id, c: 'sm ghost', ico: 'editar', aria: 'Editar regra' }) + btn('', 'regraDel', { v: r.id, c: 'sm ghost', ico: 'lixo', aria: 'Excluir regra' }) + '</div></div>';
    }
    return h + '</section>';
  }
  MODAIS.regra = (m) => {
    const d = m.d;
    return { tit: m.id ? 'Editar regra' : 'Nova regra', sub: 'Defina a condição e o que fazer', w: 640,
      corpo: campo('Nome', entrada('nome', d.nome, { ml: 80, ph: 'ex.: Pausar anúncio caro' })) +
        '<div class="gt-f3">' + campo('Aplicar em', escolha('alvo', ALVOS, d.alvo)) + campo('Métrica', escolha('met', MET_REGRA, d.met)) + campo('Condição', escolha('op', [['>', 'passar de'], ['<', 'ficar abaixo de']], d.op)) + '</div>' +
        '<div class="gt-f3">' + campo('Valor', entrada('val', d.val, { tipo: 'number', step: 0.1, min: 0 })) + campo('Janela (dias)', entrada('jan', d.jan, { tipo: 'number', min: 1, max: 30 })) + campo('Investimento mínimo (R$)', entrada('min', d.min, { tipo: 'number', min: 0, step: 10 })) + '</div>' +
        campo('Ação', escolha('acao', ACAO_REGRA, d.acao)) + '<p class="gt-dica">Valores em reais para custos; em % para CTR e taxa; em "x" para ROAS.</p>',
      pe: cancelar() + btn('Salvar regra', 'regraSalvar', { c: 'pri' }) };
  };
  ACOES.reabrirRecs = () => { O.dispensadas = {}; gravar(); pintar(); };
  ACOES.regraOn = (v) => { const r = regras().find((x) => x.id === v); if (r) { r.on = !r.on; gravar(); avisar((r.on ? 'Regra ligada: ' : 'Regra desligada: ') + r.nome); pintar(); } };
  ACOES.regraTestar = (v) => { const r = regras().find((x) => x.id === v); if (r) { G.regraTeste = { id: v, res: avaliarRegra(r) }; pintar(); } };
  ACOES.regraExec = (v) => { const r = regras().find((x) => x.id === v); if (!r) return; const n = executarRegra(r); G.regraTeste = null; avisar(n ? r.nome + ': ' + plural(n, 'item', 'itens') : 'Nenhum item cumpre a condição agora.'); pintar(); };
  ACOES.regraDel = (v) => { O.regras = regras().filter((x) => x.id !== v); gravar(); avisar('Regra excluída.'); pintar(); };
  ACOES.regraNova = () => { G.modal = { tipo: 'regra', d: { nome: '', alvo: 'anuncios', met: 'cpa', op: '>', val: 100, jan: 7, min: 100, acao: 'pausar' } }; pintar(); };
  ACOES.regraEditar = (v) => { const r = regras().find((x) => x.id === v); if (r) { G.modal = { tipo: 'regra', id: v, d: Object.assign({}, r) }; pintar(); } };
  ACOES.regraSalvar = () => {
    const m = G.modal, d = m.d;
    if (String(d.nome || '').trim().length < 3) return avisar('Dê um nome para a regra.');
    if (!(Number(d.jan) >= 1 && Number(d.jan) <= 30)) return avisar('A janela vai de 1 a 30 dias.');
    if (!(Number(d.val) >= 0)) return avisar('Informe o valor da condição.');
    const r = { id: m.id || 'r' + Date.now().toString(36), nome: String(d.nome).trim(), alvo: d.alvo, met: d.met, op: d.op, val: Number(d.val), jan: Number(d.jan), min: Number(d.min) || 0, acao: d.acao, on: m.id ? !!d.on : true };
    O.regras = m.id ? regras().map((x) => (x.id === m.id ? Object.assign({}, x, r) : x)) : regras().concat([r]);
    G.modal = null; gravar(); avisar('Regra salva.'); pintar();
  };
