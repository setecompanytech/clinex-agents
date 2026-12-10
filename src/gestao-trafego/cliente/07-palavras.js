  /* ------------------------------------------------------------------ abas Palavras-chave, Públicos e Criativos */
  const CORRESP = { e: 'Exata', f: 'De frase', a: 'Ampla' };
  const LIXO = ['sus', 'curso', 'gratuito', 'gratis', 'vaga', 'vagas', 'trabalhe', 'unimed', 'conosco'];
  const tomQS = (q) => (q >= 7 ? 'background:var(--okb);color:var(--ok)' : q >= 5 ? 'background:var(--warnb);color:var(--warn)' : 'background:var(--acc2);color:var(--acc)');
  /* fração dos dias do período em que a palavra esteve ativa */
  function fracAtiva(k, de, ate) {
    const n = difDias(de, ate) + 1;
    let on = 0;
    for (let i = 0; i < n; i++) { const t = inicioDia(somaDias(de, i)) + 12 * HR; if (t >= k.iniMs && chaveEm(k, t)) on++; }
    return n ? on / n : 0;
  }
  /* o Google entrega custo e cliques por palavra; aqui sai do grupo, repartido pelo peso de busca de cada palavra (conversões são exatas) */
  function metricasPalavras(de, ate) {
    const a = inicioDia(de), b = inicioDia(ate) + DIA;
    const leads = garantirDados().leads.filter((L) => L.kw && L.t >= a && L.t < b);
    const porKw = new Map();
    for (const L of leads) { const x = porKw.get(L.kw) || []; x.push(L); porKw.set(L.kw, x); }
    const out = [];
    for (const c of CAMPS) {
      if (c.p !== 'google' || (G.plat !== 'todas' && G.plat !== 'google')) continue;
      for (const cj of c.conj) {
        if (!cj.kws.length) continue;
        const tg = somar(cj.ads, de, ate);
        const pes = cj.kws.map((k) => k.vol * k.ctrF * fracAtiva(k, de, ate));
        const tot = soma(pes) || 1;
        cj.kws.forEach((k, i) => {
          const sh = pes[i] / tot, ls = porKw.get(k) || [];
          const t = vazioT();
          t.g = tg.g * sh; t.im = tg.im * sh * (k.corresp === 'a' ? 1.25 : 1); t.cl = tg.cl * sh; t.lk = t.cl;
          t.cv = ls.length; t.ql = ls.filter((L) => L.ql).length; t.ag = ls.filter((L) => L.vaiAg || L.etapa === 'agendado' || L.etapa === 'compareceu' || L.etapa === 'pagou').length;
          t.pg = ls.filter((L) => L.etapa === 'pagou').length; t.rc = soma(ls.filter((L) => L.etapa === 'pagou'), (L) => L.valor);
          out.push({ k, t: derivar(t), leads: ls });
        });
      }
    }
    return out;
  }
  function palavraNegativa(tm) {
    const ws = semAcento(tm.texto).split(/\s+/);
    const lixo = ws.find((w) => LIXO.includes(w));
    return lixo ? { texto: lixo === 'trabalhe' || lixo === 'conosco' ? 'trabalhe conosco' : lixo === 'vagas' ? 'vaga' : lixo, corresp: lixo === 'trabalhe' || lixo === 'conosco' ? 'f' : 'a' } : { texto: tm.texto, corresp: 'e' };
  }
  function termosDe(mp) {
    const out = [];
    const agora = Date.now();
    for (const x of mp) {
      const tp = soma(x.k.termos, (tm) => tm.peso) || 1;
      for (const tm of x.k.termos) {
        const sh = tm.peso / tp, ls = x.leads.filter((L) => L.termo === tm);
        const neg = bloqueado(tm, agora);
        out.push({ tm, kw: x.k, g: neg ? 0 : x.t.g * sh, cl: neg ? 0 : x.t.cl * sh, cv: ls.length, ag: ls.filter((L) => L.vaiAg).length, neg });
      }
    }
    return out.sort((p, q) => q.g - p.g);
  }
  function negativar(itens, por) {
    let n = 0;
    for (const tm of itens) {
      const ng = palavraNegativa(tm);
      if (O.negativas.some((x) => !x.ate && (x.camp === tm.kw.camp.id || x.camp === 'conta') && semAcento(x.texto) === semAcento(ng.texto))) continue;
      O.negativas.push({ id: 'ng' + Date.now().toString(36) + n, texto: ng.texto, corresp: ng.corresp, camp: tm.kw.camp.id, em: Date.now(), por: por || 'Você' });
      n++;
    }
    if (n) { gravar(); garantirDados(true); }
    return n;
  }
  function viewPalavras() {
    if (G.plat === 'meta') return '<section class="gt-card">' + vazio('Palavras-chave são do Google Ads', 'No filtro de plataforma, escolha Todas ou Google Ads.', btn('Mostrar o Google Ads', 'plat', { v: 'google', c: 'sm' })) + '</section>';
    const [de, ate] = periodo();
    const mp = metricasPalavras(de, ate);
    const sub = G.palAba;
    let h = '<div class="gt-bar">' + seg('Ver', [['palavras', 'Palavras-chave'], ['termos', 'Termos de pesquisa'], ['negativas', 'Palavras negativas']], sub, 'palAba') + '<span class="gt-esp"></span>' + (sub === 'palavras' ? '<label class="gt-busca">' + ico('busca', 15) + '<input type="search" placeholder="Filtrar palavras" value="' + esc(G.palBusca || '') + '" data-in="palBusca" aria-label="Filtrar palavras"></label>' : '') + '</div>';
    if (sub === 'palavras') {
      const b = semAcento((G.palBusca || '').trim());
      const lista = mp.filter((x) => !b || semAcento(x.k.texto + ' ' + x.k.camp.nome).includes(b));
      const o = G.ordPal;
      lista.sort((p, q) => { const va = o.col === 'qs' ? p.k.qs : valorOrd(p.t, o.col), vb = o.col === 'qs' ? q.k.qs : valorOrd(q.t, o.col); if (va === vb) return 0; if (va == null) return 1; if (vb == null) return -1; return va > vb ? o.dir : -o.dir; });
      const th = (k, r) => '<th><button type="button" class="gt-ord' + (o.col === k ? ' on' : '') + '"' + at('ordPal', k) + '>' + r + (o.col === k ? (o.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
      const baixos = mp.filter((x) => x.k.qs <= 4 && chave(x.k)).length;
      h += (baixos ? '<div class="gt-alerta" style="margin-bottom:12px">' + ico('alerta', 16) + '<p><b>' + plural(baixos, 'palavra ativa com índice de qualidade baixo', 'palavras ativas com índice de qualidade baixo') + ' (4 ou menos)</b>Você paga mais por clique e aparece menos. Leve a palavra para um grupo próprio, com título que a repita e uma página do site sobre o assunto.</p></div>' : '') +
        '<div class="gt-tw"><table class="gt-t"><thead><tr><th class="e nm">Palavra-chave</th><th class="e">Correspondência</th><th class="e">Campanha e grupo</th>' + th('qs', 'Índice de qualidade') + th('cl', 'Cliques') + th('ctr', 'CTR') + th('cpc', 'CPC') + th('g', 'Custo') + th('cv', 'Leads') + th('ag', 'Agend.') + th('cpa', 'Custo/agend.') + '</tr></thead><tbody>' +
        lista.map((x) => '<tr><td class="e nm"><div class="gt-nm"><button type="button" class="gt-tg" aria-pressed="' + chave(x.k) + '"' + at('ligarKw', null, x.k.id) + ' aria-label="' + (chave(x.k) ? 'Pausar ' : 'Ativar ') + esc(x.k.nome) + '"' + (encerrada(x.k) ? ' disabled' : '') + '></button><span class="gt-kw">' + esc(x.k.nome) + '</span></div></td><td class="e">' + CORRESP[x.k.corresp] + '</td><td class="e"><small>' + esc(x.k.camp.nome) + '<br><span class="gt-z">' + esc(x.k.conj.nome) + '</span></small></td><td><span class="gt-qs" style="' + tomQS(x.k.qs) + '">' + x.k.qs + '/10</span></td>' + ['cl', 'ctr', 'cpc', 'g', 'cv', 'ag', 'cpa'].map((k) => metCel(x.t, k)).join('') + '</tr>').join('') +
        '</tbody></table></div><p class="gt-dica">Custo, cliques e impressões por palavra são repartidos do grupo pelo volume de busca de cada uma; leads e agendamentos são contados lead a lead.</p>';
      return h;
    }
    if (sub === 'termos') {
      const ts = termosDe(mp);
      const lixo = ts.filter((x) => x.tm.lixo && !x.neg && x.g > 0);
      const gl = soma(lixo, (x) => x.g);
      h += (lixo.length ? '<div class="gt-alerta" style="margin-bottom:12px">' + ico('alerta', 16) + '<p><b>' + rs(gl) + ' gastos com ' + plural(lixo.length, 'busca que não traz paciente', 'buscas que não trazem paciente') + '</b>Quem procura curso, vaga, SUS ou convênio não agenda consulta particular. Negativar corta esse gasto daqui para frente.</p>' + btn('Negativar todas', 'negTodas', { c: 'sm pri' }) + '</div>' : '<div class="gt-alerta ok" style="margin-bottom:12px">' + ico('okk', 16) + '<p><b>Nenhum termo irrelevante gastando</b>As negativas estão cobrindo as buscas sem intenção de consulta.</p></div>') +
        '<div class="gt-tw"><table class="gt-t"><thead><tr><th class="e nm">Termo pesquisado</th><th class="e">Acionou a palavra</th><th>Cliques</th><th>Custo</th><th>Leads</th><th>Agend.</th><th class="e">Situação</th><th class="e">Ação</th></tr></thead><tbody>' +
        ts.slice(0, 80).map((x) => '<tr><td class="e nm"><span class="gt-kw">' + esc(x.tm.texto) + '</span></td><td class="e"><small><span class="gt-kw">' + esc(x.kw.nome) + '</span><br><span class="gt-z">' + esc(x.kw.camp.nome) + '</span></small></td><td>' + n0(x.cl) + '</td><td>' + rs(x.g) + '</td><td>' + n0(x.cv) + '</td><td>' + n0(x.ag) + '</td><td class="e">' +
          (x.neg ? pill('Negativado', 'mut', 'Bloqueado por "' + x.neg.texto + '"') : x.tm.lixo ? pill('Sem intenção de consulta', 'err') : x.ag ? pill('Traz agendamento', 'ok') : pill('Em observação', 'info')) + '</td><td class="e">' + (x.neg ? '' : btn('Negativar', 'negTermo', { id: x.tm.id + '|' + x.kw.id, c: 'sm' })) + '</td></tr>').join('') +
        '</tbody></table></div><p class="gt-dica">Os 80 termos de maior custo no período.</p>';
      return h;
    }
    const vivas = O.negativas.filter((n) => !n.ate);
    const camps = CAMPS.filter((c) => c.p === 'google' && c.obj === 'pesquisa');
    const nf = G.negForm || (G.negForm = { texto: '', corresp: 'f', camp: 'conta' });
    h += '<div class="gt-g gt-g12"><section class="gt-card"><div class="gt-ch"><div><h3>Adicionar negativa</h3><p>A busca que contém a negativa não mostra o anúncio.</p></div></div><div class="gt-form">' +
      campo('Palavra ou frase', entrada('texto', nf.texto, { c: 'neg', ph: 'ex.: gratuito', ml: 80 })) +
      '<div class="gt-f2">' + campo('Correspondência', escolha('corresp', [['a', 'Ampla'], ['f', 'De frase'], ['e', 'Exata']], nf.corresp, 'neg')) + campo('Vale para', escolha('camp', [['conta', 'Toda a conta']].concat(camps.map((c) => [c.id, c.nome])), nf.camp, 'neg')) + '</div>' +
      btn('Adicionar negativa', 'negAdd', { c: 'pri', ico: 'mais' }) + '</div></section>' +
      '<section class="gt-card"><div class="gt-ch"><div><h3>Negativas ativas</h3><p>' + plural(vivas.length, 'negativa', 'negativas') + '. Remover vale daqui para frente.</p></div></div>' +
      (vivas.length ? [{ id: 'conta', nome: 'Toda a conta' }].concat(camps).map((c) => { const ns = vivas.filter((n) => n.camp === c.id); return ns.length ? '<div style="margin-bottom:12px"><b style="font-size:13px">' + esc(c.nome) + '</b><div class="gt-chips" style="margin-top:6px">' + ns.map((n) => '<span class="gt-chip"><span class="gt-kw">' + esc(fmtPalavra(n.texto, n.corresp)) + '</span><button type="button"' + at('negDel', null, n.id) + ' aria-label="Remover negativa ' + esc(n.texto) + '">' + ico('fechar', 13) + '</button></span>').join('') + '</div></div>' : ''; }).join('') : vazio('Nenhuma negativa', 'Veja os termos de pesquisa e negative o que não traz paciente.')) + '</section></div>';
    return h;
  }
  ACOES.palAba = (v) => { G.palAba = v; pintar(); };
  ACOES.ordPal = (v) => { G.ordPal = G.ordPal.col === v ? { col: v, dir: -G.ordPal.dir } : { col: v, dir: -1 }; pintar(); };
  ACOES.ligarKw = (v, id) => { const k = POR[id]; if (k) mudarStatus([k], !chave(k)); };
  ACOES.negTermo = (v, id) => {
    const [tid, kid] = String(id).split('|'), k = POR[kid], tm = k && k.termos.find((x) => x.id === tid);
    if (!tm) return;
    const ng = palavraNegativa(tm);
    if (negativar([tm])) { registrar(k.camp, 'Palavra negativa', '', fmtPalavra(ng.texto, ng.corresp)); avisar('Negativa "' + ng.texto + '" adicionada em ' + k.camp.nome + '.'); } else avisar('Esse termo já está coberto por uma negativa.');
    pintar();
  };
  ACOES.negTodas = () => {
    const [de, ate] = periodo();
    const lixo = termosDe(metricasPalavras(de, ate)).filter((x) => x.tm.lixo && !x.neg && x.g > 0).map((x) => x.tm);
    const n = negativar(lixo);
    avisar(n ? plural(n, 'negativa adicionada', 'negativas adicionadas') : 'Nada novo para negativar.');
    pintar();
  };
  ACOES.negAdd = () => {
    const nf = G.negForm, texto = String(nf.texto || '').trim().toLowerCase();
    if (texto.length < 2) return avisar('Escreva a palavra ou frase negativa.');
    if (O.negativas.some((x) => !x.ate && x.camp === nf.camp && semAcento(x.texto) === semAcento(texto))) return avisar('Essa negativa já existe.');
    O.negativas.push({ id: 'ng' + Date.now().toString(36), texto, corresp: nf.corresp, camp: nf.camp, em: Date.now(), por: 'Você' });
    if (POR[nf.camp]) registrar(POR[nf.camp], 'Palavra negativa', '', fmtPalavra(texto, nf.corresp));
    G.negForm = { texto: '', corresp: nf.corresp, camp: nf.camp };
    gravar(); garantirDados(true); avisar('Negativa adicionada.'); pintar();
  };
  ACOES.negDel = (v, id) => { const n = O.negativas.find((x) => x.id === id); if (!n) return; n.ate = Date.now(); gravar(); garantirDados(true); avisar('Negativa removida (vale daqui para frente).'); pintar(); };
  ENTRADAS.palBusca = (v) => { G.palBusca = v; return true; };

  /* ---------------- públicos */
  function quebra(leads, chaveF, rotulos) {
    const m = new Map();
    for (const L of leads) { const k = chaveF(L); const x = m.get(k) || { k, n: 0, a: 0, p: 0, rc: 0 }; x.n++; if (L.vaiAg) x.a++; if (L.etapa === 'pagou') { x.p++; x.rc += L.valor; } m.set(k, x); }
    return [...m.values()].map((x) => Object.assign(x, { r: rotulos ? rotulos(x.k) : x.k, tx: por100(x.a, x.n) }));
  }
  function cartaoQuebra(tit, sub, linhas, cor) {
    const mx = Math.max(1, ...linhas.map((x) => x.n));
    return '<section class="gt-card"><div class="gt-ch"><div><h3>' + tit + '</h3><p>' + sub + '</p></div></div>' + (linhas.length ? linhas.map((x) => hb(x.r, x.n, mx, n0(x.n), cor || 'var(--rec)', pc(x.tx) + ' agend.')).join('') : vazio('Sem leads no período', '')) + '</section>';
  }
  function viewPublicos() {
    const [de, ate] = periodo();
    const leads = leadsEntre(de, ate);
    const media = por100(leads.filter((L) => L.vaiAg).length, leads.length);
    const fx = quebra(leads, (L) => L.faixa, (k) => FAIXAS[k][0] + ' anos').sort((p, q) => FAIXAS[p.k][1] - FAIXAS[q.k][1]);
    const gen = quebra(leads, (L) => L.gen, (k) => (k === 'F' ? 'Mulheres' : 'Homens'));
    const bai = quebra(leads, (L) => L.bairro, (k) => BAIRROS[k][0]).sort((p, q) => q.n - p.n).slice(0, 12);
    const pos = quebra(leads, (L) => L.posic).sort((p, q) => q.n - p.n);
    const dis = quebra(leads, (L) => L.disp).sort((p, q) => q.n - p.n);
    const ori = quebra(leads, (L) => L.origem).sort((p, q) => q.n - p.n);
    const melhorB = bai.filter((x) => x.n >= 8).sort((p, q) => q.tx - p.tx)[0];
    let h = '<div class="gt-alerta info" style="margin-bottom:16px">' + ico('info', 16) + '<p><b>' + plural(leads.length, 'lead', 'leads') + ' no período · ' + pc(media) + ' agendaram</b>' + (melhorB ? 'O bairro que mais agenda (com volume) é ' + esc(melhorB.r) + ' (' + pc(melhorB.tx) + '). ' : '') + 'Use estes números para ajustar idade, local e posicionamentos dos conjuntos.</p></div>';
    h += '<div class="gt-g gt-g2">' + cartaoQuebra('Faixa etária', 'Leads e taxa de agendamento', fx) + '<div style="display:grid;gap:16px">' + cartaoQuebra('Gênero', 'Leads e taxa de agendamento', gen) + cartaoQuebra('Como chegaram', 'WhatsApp, ligação ou formulário', ori, 'var(--ok)') + '</div></div>';
    h += '<div class="gt-g gt-g3">' + cartaoQuebra('Bairros que mais trazem leads', 'Os 12 maiores', bai, 'var(--meta)') + cartaoQuebra('Posicionamentos', 'Onde o anúncio foi visto', pos, 'var(--google)') + cartaoQuebra('Dispositivos', 'De onde chamaram', dis) + '</div>';
    const conjs = campsVis().filter((c) => c.p === 'meta').flatMap((c) => c.conj);
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Públicos dos conjuntos (Meta Ads)</h3><p>Tamanho, frequência e custo de cada segmentação no período</p></div></div>' +
      (conjs.length ? '<div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e nm">Público</th><th class="e">Campanha</th><th>Tamanho</th><th>Alcance</th><th>Frequência</th><th>Custo por lead</th><th>Custo/agend.</th><th class="e"></th></tr></thead><tbody>' +
        conjs.map((cj) => { const t = somar(cj.ads, de, ate); return '<tr><td class="e nm"><button type="button" class="gt-nmb"' + at('abrir', 'publico', cj.id) + '>' + esc(cj.nome) + '</button></td><td class="e"><small>' + esc(cj.camp.nome) + '</small></td><td>' + curto(cj.A) + '</td><td>' + n0(t.al) + '</td><td class="' + (t.freq > 3.5 ? 'gt-ruim' : '') + '">' + F2f(t.freq) + '</td><td>' + rs(t.cpl) + '</td><td>' + rs(t.cpa) + '</td><td class="e">' + btn('Criar semelhante', 'semelhante', { id: cj.id, c: 'sm' }) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : vazio('Sem conjuntos do Meta Ads', 'Mude o filtro de plataforma.')) +
      (O.publicos.length ? '<div style="margin-top:12px"><b style="font-size:13px">Públicos salvos na demonstração</b><div class="gt-chips" style="margin-top:6px">' + O.publicos.map((p, i) => '<span class="gt-chip">' + esc(p.nome) + ' · ' + curto(p.tamanho) + '<button type="button"' + at('publicoDel', i) + ' aria-label="Excluir ' + esc(p.nome) + '">' + ico('fechar', 13) + '</button></span>').join('') + '</div></div>' : '') + '</section>';
    return h;
  }
  ACOES.semelhante = (v, id) => {
    const cj = POR[id];
    if (!cj) return;
    const nome = 'Semelhante 1% · ' + cj.nome.split(' · ')[0];
    if (O.publicos.some((p) => p.nome === nome)) return avisar('Esse público semelhante já existe.');
    O.publicos.push({ nome, tamanho: 120000 + (semente(id) % 60000), base: cj.nome, em: Date.now() });
    gravar(); avisar('Público semelhante criado: ' + nome + '. Use num conjunto novo.'); pintar();
  };
  ACOES.publicoDel = (v) => { O.publicos.splice(Number(v), 1); gravar(); pintar(); };

  /* ---------------- criativos */
  /* cansaço: CTR dos últimos 7 dias contra os 21 anteriores */
  function cansaco(ad) {
    const h = hojeISO();
    const r = somar([ad], somaDias(h, -6), h), a = somar([ad], somaDias(h, -27), somaDias(h, -7));
    if (!(r.im > 300 && a.im > 300) || !ok(r.ctr) || !ok(a.ctr)) return null;
    return { queda: Math.max(0, 1 - r.ctr / a.ctr), freq: r.freq };
  }
  /* teste A/B: os dois anúncios com mais leads na campanha, taxa de agendamento comparada (teste de duas proporções) */
  function testeAB(c, de, ate) {
    const ls = c.ads.map((ad) => ({ ad, t: somar([ad], de, ate) })).filter((x) => x.t.cv >= 5).sort((p, q) => q.t.cv - p.t.cv).slice(0, 2);
    if (ls.length < 2) return null;
    const [A, B] = ls, p1 = A.t.ag / A.t.cv, p2 = B.t.ag / B.t.cv, p = (A.t.ag + B.t.ag) / (A.t.cv + B.t.cv);
    const se = Math.sqrt(p * (1 - p) * (1 / A.t.cv + 1 / B.t.cv));
    const z = se ? Math.abs(p1 - p2) / se : 0;
    const conf = 1 - Math.exp(-0.717 * z - 0.416 * z * z); // aproximação da normal (bilateral)
    return { A, B, venc: p1 >= p2 ? A : B, conf: limitar(conf, 0, 0.999) };
  }
  function viewCriativos() {
    const [de, ate] = periodo();
    const ads = adsDe(campsVis());
    const linhas = ads.map((ad) => ({ ad, t: somar([ad], de, ate), cs: cansaco(ad) })).filter((x) => x.t.im > 0 || chave(x.ad));
    const o = G.ordCri;
    const val = (x) => (o === 'ctr' ? x.t.ctr : o === 'cpa' ? -(valorOrd(x.t, 'cpa') || 0) : o === 'cpl' ? -(valorOrd(x.t, 'cpl') || 0) : o === 'cansaco' ? (x.cs ? x.cs.queda : -1) : x.t.ag);
    linhas.sort((p, q) => (val(q) || 0) - (val(p) || 0));
    const comAB = campsVis().filter((c) => c.ads.length >= 2);
    const abId = comAB.some((c) => c.id === G.abCamp) ? G.abCamp : comAB[0] && comAB[0].id;
    let h = '';
    if (abId) {
      const r = testeAB(POR[abId], de, ate);
      h += '<section class="gt-card" style="margin-bottom:16px"><div class="gt-ch"><div><h3>Teste A/B de criativos</h3><p>Os dois anúncios com mais leads da campanha, comparados pela taxa de agendamento</p></div>' + sel('Campanha do teste', comAB.map((c) => [c.id, c.nome]), abId, 'abCamp') + '</div>' +
        (r ? '<div class="gt-ab">' + [r.A, r.B].map((x) => '<div class="' + (x === r.venc ? 'ven' : '') + '"><b>' + esc(x.ad.nome) + '</b><strong>' + pc(x.t.tx) + '</strong><small>' + n0(x.t.ag) + ' agendamentos de ' + n0(x.t.cv) + ' leads · ' + rs(x.t.cpa) + ' por agendamento</small></div>').join('') + '</div>' +
          '<div class="gt-conf" role="img" aria-label="Confiança do resultado"><i style="width:' + F1.format(r.conf * 100).replace(',', '.') + '%"></i></div><p class="gt-dica">' + (r.conf >= 0.95 ? 'Resultado confiável (' + pc(r.conf * 100) + '): ' + esc(r.venc.ad.nome) + ' agenda mais. Dá para concentrar a verba nele.' : 'Confiança de ' + pc(r.conf * 100) + ': ainda não dá para cravar o vencedor. Espere juntar mais leads (o ideal é 95%).') + '</p>'
          : vazio('Poucos leads para comparar', 'O teste precisa de pelo menos 5 leads em cada um dos dois anúncios no período.')) + '</section>';
    }
    h += '<div class="gt-bar"><b style="font-size:14px">' + plural(linhas.length, 'criativo', 'criativos') + '</b><span class="gt-esp"></span>' + seg('Ordenar', [['ag', 'Mais agendamentos'], ['cpa', 'Menor custo/agend.'], ['ctr', 'Maior CTR'], ['cansaco', 'Mais cansados']], o, 'ordCri') + '</div>';
    if (!linhas.length) return h + '<section class="gt-card">' + vazio('Nenhum criativo', 'Mude o filtro de plataforma ou o período.') + '</section>';
    h += '<div class="gt-cris">' + linhas.map((x) => {
      const ad = x.ad, v = veiculacao(ad), q = x.cs ? x.cs.queda : 0;
      const arte = ad.f === 'pesquisa' ? '<div class="gt-arte" style="background:linear-gradient(135deg,#1a73e8,#174ea6)"><b>' + esc(ad.tits.slice(0, 2).join(' | ')) + '</b></div>' : '<div class="gt-arte" style="' + gradiente(ad.cor) + '">' + (ehVideo(ad.f) ? '<i class="play"></i>' : '') + '<b>' + esc(ad.arte || ad.tit) + '</b></div>';
      return '<button type="button" class="gt-cri"' + at('abrir', 'previa', ad.id) + '>' + arte + '<div class="gt-cri-b"><div style="display:flex;gap:6px;align-items:center">' + plat(ad.p, 15) + pill(esc(FORMATO[ad.f] || ad.f), 'mut') + '<span class="gt-esp"></span>' + pill(esc(v.t), v.tom) + '</div><b>' + esc(ad.nome) + '</b>' +
        '<div class="gt-cri-m"><span><strong>' + pc(x.t.ctr) + '</strong>CTR</span><span><strong>' + n0(x.t.ag) + '</strong>agend.</span><span><strong>' + rs(x.t.cpa) + '</strong>custo/agend.</span></div>' +
        (x.cs ? '<div><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--mut)"><span>Cansaço</span><span>' + (q > 0.05 ? 'CTR caiu ' + pc(q * 100) : 'estável') + (x.cs.freq ? ' · freq. ' + F2f(x.cs.freq) : '') + '</span></div><div class="gt-fad"><i style="width:' + F1.format(limitar(q * 200, 4, 100)).replace(',', '.') + '%;background:' + (q > 0.3 ? 'var(--acc)' : q > 0.15 ? 'var(--warn)' : 'var(--ok)') + '"></i></div></div>' : '') +
        '</div></button>';
    }).join('') + '</div>';
    return h;
  }
  ACOES.ordCri = (v) => { G.ordCri = v; pintar(); };
  MUDANCAS.abCamp = (v) => { G.abCamp = v; pintar(); };
