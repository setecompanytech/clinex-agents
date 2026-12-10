  /* ------------------------------------------------------------------ aba Gerenciador de anúncios (campanhas > conjuntos > anúncios) */
  const COLS = {
    desempenho: ['g', 'cv', 'cpl', 'ag', 'cpa', 'tx', 'rc', 'roas'],
    entrega: ['g', 'al', 'im', 'freq', 'cpm', 'cl', 'ctr', 'cpc'],
    funil: ['cv', 'ql', 'qlp', 'ag', 'cp', 'comp', 'pg', 'cpp'],
    receita: ['g', 'pg', 'rc', 'ticket', 'roas', 'lucro', 'pj', 'roasp'],
  };
  const NOMES_COLS = [['desempenho', 'Colunas: desempenho'], ['entrega', 'Colunas: entrega'], ['funil', 'Colunas: funil até o pagamento'], ['receita', 'Colunas: receita e retorno']];
  const NIVEIS = [['campanhas', 'Campanhas', 'campanha', 'campanhas'], ['conjuntos', 'Conjuntos e grupos', 'conjunto', 'conjuntos'], ['anuncios', 'Anúncios', 'anúncio', 'anúncios']];
  const selIds = (n) => Object.keys(G.sel[n]).filter((id) => G.sel[n][id] && POR[id]);
  const campDe = (x) => (x.tipo === 'campanha' ? x : x.camp);
  const encerrada = (x) => { const c = campDe(x); return !!(c && c.fimMs && Date.now() >= c.fimMs); };
  const semanaDe = (iso) => somaDias(iso, -((dsem(iso) + 6) % 7));
  const vazioT = () => ({ g: 0, im: 0, cl: 0, lk: 0, cv: 0, ql: 0, ag: 0, ap: 0, cp: 0, pg: 0, rc: 0, pj: 0, al: null, imAl: 0 });
  const corItem = (x) => { const lista = x.tipo === 'campanha' ? CAMPS : x.tipo === 'conjunto' ? CONJS : ADS; return PALETA[Math.max(0, lista.indexOf(x)) % PALETA.length]; };

  function itensNivel(n) {
    const camps = campsVis();
    const sc = selIds('campanhas'), sj = selIds('conjuntos');
    let l;
    if (n === 'campanhas') l = camps.slice();
    else {
      const cs = sc.length ? camps.filter((c) => sc.includes(c.id)) : camps;
      const js = cs.flatMap((c) => c.conj);
      l = n === 'conjuntos' ? js : (sj.length && js.some((j) => sj.includes(j.id)) ? js.filter((j) => sj.includes(j.id)) : js).flatMap((j) => j.ads);
    }
    if (G.status === 'ativos') l = l.filter((x) => chave(x) && veiculacao(x).tom !== 'mut');
    else if (G.status === 'pausados') l = l.filter((x) => !chave(x) || veiculacao(x).tom === 'mut');
    else if (G.status === 'problemas') l = l.filter((x) => { const v = veiculacao(x).tom; return v === 'warn' || v === 'err'; });
    const b = semAcento(G.busca.trim());
    if (b) l = l.filter((x) => semAcento(x.nome + ' ' + (x.camp ? x.camp.nome : '') + ' ' + (x.conj ? x.conj.nome : '')).includes(b));
    return l;
  }
  function subNome(x) {
    if (x.tipo === 'campanha') return OBJ[x.obj].rot + ' · ' + x.lance;
    if (x.tipo === 'conjunto') {
      const quemVe = x.p === 'google' ? (x.kws.length ? plural(x.kws.length, 'palavra-chave', 'palavras-chave') : 'Grupo de recursos') : x.idades[0] + '-' + x.idades[1] + ' anos · ' + (x.gen === 'M' ? 'homens' : x.gen === 'F' ? 'mulheres' : 'todos os gêneros');
      return quemVe + ' · ' + x.camp.nome;
    }
    return (FORMATO[x.f] || x.f) + ' · ' + x.conj.nome;
  }
  function orcCel(x) {
    if (x.tipo !== 'campanha') return '<td><span class="gt-z" title="O orçamento fica na campanha">' + (x.tipo === 'conjunto' ? 'na campanha' : '–') + '</span></td>';
    if (G.editOrc === x.id) return '<td><input class="gt-in gt-orcin" type="number" min="1" step="1" value="' + Math.round(orcDe(x)) + '" data-ch="orc" data-k="' + esc(x.id) + '" aria-label="Orçamento diário de ' + esc(x.nome) + '"></td>';
    return '<td><button type="button" class="gt-orc"' + at('editOrc', null, x.id) + ' title="Editar orçamento diário"' + (encerrada(x) ? ' disabled' : '') + '>' + rs(orcDe(x)) + '<small>por dia</small></button></td>';
  }
  function subLinhas(x, de, ate, cols) {
    const grupos = [];
    for (const d of serie(adsDe([x]), de, ate)) {
      const k = semanaDe(d.dia);
      let g = grupos[grupos.length - 1];
      if (!g || g.k !== k) { g = { k, de: d.dia, ate: d.dia, t: vazioT() }; grupos.push(g); }
      g.ate = d.dia;
      for (const m of MET) g.t[m] += d[m];
    }
    return grupos.reverse().map((g) => { derivar(g.t); return '<tr class="sub"><td class="ck fx"></td><td class="e nm fx2">Semana ' + textoPer(g.de, g.ate) + '</td><td class="e"></td><td></td>' + cols.map((k) => metCel(g.t, k)).join('') + '</tr>'; }).join('');
  }

  function viewGerenciador() {
    const [de, ate] = periodo(), [pa, pb] = periodoAnt();
    const n = G.nivel;
    const lista = itensNivel(n);
    const cols = COLS[G.colunas] || COLS.desempenho;
    const linhas = lista.map((x) => { const ads = adsDe([x]); return { x, t: somar(ads, de, ate), a: G.comparar ? somar(ads, pa, pb) : null }; });
    const o = G.ord;
    linhas.sort((p, q) => {
      if (o.col === 'nome') return o.dir * p.x.nome.localeCompare(q.x.nome, 'pt-BR');
      if (o.col === 'orc') return o.dir * ((p.x.tipo === 'campanha' ? orcDe(p.x) : 0) - (q.x.tipo === 'campanha' ? orcDe(q.x) : 0));
      const va = valorOrd(p.t, o.col), vb = valorOrd(q.t, o.col);
      if (va === vb) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return va > vb ? o.dir : -o.dir;
    });
    const nSel = selIds(n).length;
    let h = '<div class="gt-niveis" role="tablist" aria-label="Nível">' + NIVEIS.map((nv) => {
      const k = nv[0], qtd = k === n ? lista.length : itensNivel(k).length, s = selIds(k).length;
      return '<button type="button" role="tab" class="gt-niv" aria-selected="' + (k === n) + '"' + at('nivel', k) + '>' + ico(k === 'campanhas' ? 'colunas' : k === 'conjuntos' ? 'publicos' : 'criativos', 18) + '<span>' + nv[1] + '<small>' + (s ? plural(s, 'selecionado', 'selecionados') + ' · ' : '') + plural(qtd, nv[2], nv[3]) + '</small></span></button>';
    }).join('') + '</div>';
    h += '<div class="gt-bar">' + btn('Criar campanha', 'criar', { c: 'pri', ico: 'mais' }) +
      '<label class="gt-busca">' + ico('busca', 15) + '<input type="search" placeholder="Buscar por nome" value="' + esc(G.busca) + '" data-in="busca" aria-label="Buscar no gerenciador"></label>' +
      sel('Status', [['todas', 'Todos os status'], ['ativos', 'Só veiculando'], ['pausados', 'Pausados e encerrados'], ['problemas', 'Com problema']], G.status, 'status') +
      sel('Colunas', NOMES_COLS, G.colunas, 'colunas') +
      sel('Detalhamento', [['nenhum', 'Sem detalhamento'], ['semana', 'Detalhar por semana']], G.detalhe, 'detalhe') +
      '<span class="gt-esp"></span>' + btn('Gráfico', 'grafico', { c: G.grafico ? 'on' : '', ico: 'grafico' }) + btn('Exportar CSV', 'csvGer', { ico: 'baixar' }) + '</div>';
    if (nSel) {
      const prox = n === 'campanhas' ? ['conjuntos', 'Ver conjuntos'] : n === 'conjuntos' ? ['anuncios', 'Ver anúncios'] : null;
      h += '<div class="gt-massa" role="region" aria-label="Ações em massa"><span>' + plural(nSel, 'item selecionado', 'itens selecionados') + '</span>' + btn('Ativar', 'massa', { v: 'on', c: 'sm', ico: 'play' }) + btn('Pausar', 'massa', { v: 'off', c: 'sm', ico: 'pausar' }) +
        (n === 'campanhas' ? btn('Orçamento +20%', 'massa', { v: 'mais', c: 'sm' }) + btn('Orçamento -20%', 'massa', { v: 'menos', c: 'sm' }) + btn('Duplicar', 'massa', { v: 'dup', c: 'sm', ico: 'duplicar' }) : '') +
        (prox ? btn(prox[1], 'nivel', { v: prox[0], c: 'sm', ico: 'seta' }) : '') + '<span class="gt-esp"></span>' + btn('Limpar seleção', 'massa', { v: 'limpar', c: 'sm ghost' }) + '</div>';
    }
    if (G.grafico && linhas.length) {
      const km = ['g', 'cv', 'ag', 'cpa', 'rc'].includes(G.metricaGraf) ? G.metricaGraf : 'g';
      const alvo = (nSel ? linhas.filter((l) => G.sel[n][l.x.id]) : linhas.slice().sort((p, q) => q.t.g - p.t.g)).slice(0, 6);
      const dias = serie([], de, ate).map((d) => dm(d.dia));
      h += '<section class="gt-card" style="margin-bottom:12px"><div class="gt-ch"><div><h3>' + M[km].r + ' por dia</h3><p>' + (nSel ? 'Itens selecionados' : 'Os 6 que mais investiram') + ' · ' + textoPer(de, ate) + '</p></div>' + seg('Métrica', [['g', 'Valor usado'], ['cv', 'Leads'], ['ag', 'Agendamentos'], ['cpa', 'Custo por agend.'], ['rc', 'Receita']], km, 'metricaGraf') + '</div>' +
        noGrafico(230, (cv) => grafSerie(cv, dias, alvo.map((l) => ({ rot: l.x.nome, dados: serie(adsDe([l.x]), de, ate).map((d) => d[km]), cor: corItem(l.x) })), M[km].f), M[km].r + ' por dia dos itens') +
        legenda(alvo.map((l) => [l.x.nome, corItem(l.x)])) + '</section>';
    }
    if (!linhas.length) return h + '<section class="gt-card">' + vazio('Nada encontrado', 'Nenhum item com esses filtros. Mude o status, a busca ou a plataforma.', btn('Limpar filtros', 'limparFiltros', { c: 'sm' })) + '</section>';
    const th = (k, rot, cls) => '<th class="' + (cls || '') + '"' + (G.ord.col === k ? ' aria-sort="' + (G.ord.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><button type="button" class="gt-ord' + (G.ord.col === k ? ' on' : '') + '"' + at('ord', k) + '>' + rot + (G.ord.col === k ? (G.ord.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
    const todos = lista.length > 0 && lista.every((x) => G.sel[n][x.id]);
    h += '<div class="gt-tw"><table class="gt-t"><thead><tr><th class="ck fx"><input type="checkbox" data-ch="selTodos"' + (todos ? ' checked' : '') + ' aria-label="Selecionar todos"></th>' + th('nome', 'Nome', 'e nm fx2') + '<th class="e">Veiculação</th>' + th('orc', 'Orçamento') + cols.map((k) => th(k, M[k].r)).join('') + '</tr></thead><tbody>';
    for (const l of linhas) {
      const x = l.x, marcado = !!G.sel[n][x.id];
      h += '<tr class="' + (marcado ? 'sel' : '') + '"><td class="ck fx"><input type="checkbox" data-ch="sel" data-k="' + esc(x.id) + '"' + (marcado ? ' checked' : '') + ' aria-label="Selecionar ' + esc(x.nome) + '"></td>' +
        '<td class="e nm fx2"><div class="gt-nm"><button type="button" class="gt-tg" aria-pressed="' + chave(x) + '"' + at('ligar', null, x.id) + ' aria-label="' + (chave(x) ? 'Pausar ' : 'Ativar ') + esc(x.nome) + '"' + (encerrada(x) ? ' disabled title="Campanha encerrada"' : '') + '></button>' + plat(x.p) +
        '<div style="flex:1"><button type="button" class="gt-nmb"' + at('abrir', null, x.id) + '>' + esc(x.nome) + '</button><small>' + esc(subNome(x)) + '</small></div>' +
        (n !== 'anuncios' ? btn('', 'descer', { id: x.id, c: 'sm ghost', ico: 'seta', tit: n === 'campanhas' ? 'Ver os conjuntos desta campanha' : 'Ver os anúncios deste conjunto', aria: (n === 'campanhas' ? 'Ver conjuntos de ' : 'Ver anúncios de ') + x.nome }) : '') + '</div></td>' +
        '<td class="e">' + veicHtml(veiculacao(x)) + '</td>' + orcCel(x) + cols.map((k) => metCel(l.t, k, l.a)).join('') + '</tr>';
      if (G.detalhe === 'semana') h += subLinhas(x, de, ate, cols);
    }
    const tt = somar(adsDe(lista), de, ate);
    const orcAtivo = n === 'campanhas' ? soma(lista.filter((c) => chave(c) && !encerrada(c)), (c) => orcDe(c)) : null;
    h += '<tr class="tot"><td class="ck fx"></td><td class="e nm fx2">Total · ' + plural(lista.length, NIVEIS.find((x) => x[0] === n)[2], NIVEIS.find((x) => x[0] === n)[3]) + '</td><td class="e"></td><td>' + (orcAtivo != null ? rs(orcAtivo) + '<br><small class="gt-z">por dia, ativas</small>' : '') + '</td>' + cols.map((k) => metCel(tt, k)).join('') + '</tr>';
    h += '</tbody></table></div><p class="gt-dica">Clique no nome para abrir os detalhes. O botão ao lado do nome liga e desliga; a mudança vale a partir de agora (o passado não muda). Orçamento: clique no valor para editar.</p>';
    return h;
  }

  /* ---------------- mudanças (status, orçamento, cópia) */
  function mudarStatus(itens, v, por) {
    const agora = Date.now();
    let n = 0;
    for (const x of itens) {
      if (!x || chave(x) === v || encerrada(x)) continue;
      const mapa = x.tipo === 'palavra' ? O.kwStatus : O.status;
      (mapa[x.id] = mapa[x.id] || []).push({ em: agora, v });
      registrar(x, 'Status', v ? 'Pausado' : 'Ativo', v ? 'Ativo' : 'Pausado', por);
      n++;
    }
    if (!n) { avisar('Nada para mudar.'); return 0; }
    garantirDados(true);
    avisar(n === 1 ? (v ? 'Ativado: ' : 'Pausado: ') + itens.find(Boolean).nome : plural(n, 'item', 'itens') + (v ? ' ativados' : ' pausados'));
    pintar();
    return n;
  }
  function mudarOrc(c, v, por, quieto) {
    const de0 = orcDe(c);
    v = Math.round(v * 100) / 100;
    if (!(v > 0) || Math.abs(v - de0) < 0.01) { if (!quieto) pintar(); return; }
    (O.orc[c.id] = O.orc[c.id] || []).push({ em: Date.now(), v, de: de0 });
    registrar(c, 'Orçamento diário', rs(de0), rs(v), por);
    if (quieto) return;
    garantirDados(true);
    avisar('Orçamento de ' + c.nome + ': ' + rs(v) + ' por dia' + (c.p === 'meta' && Math.abs(v - de0) / de0 > 0.2 ? ' (acima de 20%: o aprendizado recomeça)' : ''));
    pintar();
  }
  function duplicar(c, quieto) {
    const e = JSON.parse(JSON.stringify(c.e));
    e.id = 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    e.nome = c.nome + ' · cópia';
    e.em = Date.now();
    e.orc = orcDe(c);
    e.lance = c.lance;
    delete e.ini; delete e.pausa; delete e.fim; delete e.orcAntes;
    (e.cri || []).forEach((cr) => { delete cr.ini; });
    O.novas.push(e);
    registrar({ id: e.id, nome: e.nome, tipo: 'campanha' }, 'Criação', '', 'Cópia de ' + c.nome);
    if (!quieto) { garantirDados(true); avisar('Campanha duplicada. Os anúncios entram em análise.'); pintar(); }
    return e.id;
  }

  ACOES.nivel = (v) => { G.nivel = v; G.editOrc = null; if (G.aba !== 'gerenciador') G.aba = 'gerenciador'; pintar(); };
  ACOES.ord = (v) => { G.ord = G.ord.col === v ? { col: v, dir: -G.ord.dir } : { col: v, dir: v === 'nome' ? 1 : -1 }; pintar(); };
  ACOES.ligar = (v, id) => { const x = POR[id]; if (x) mudarStatus([x], !chave(x)); };
  ACOES.descer = (v, id) => {
    const x = POR[id];
    if (!x) return;
    G.gaveta = null;
    if (x.tipo === 'campanha') { G.sel.campanhas = {}; G.sel.campanhas[id] = true; G.sel.conjuntos = {}; G.nivel = 'conjuntos'; }
    else if (x.tipo === 'conjunto') { G.sel.campanhas = {}; G.sel.campanhas[x.camp.id] = true; G.sel.conjuntos = {}; G.sel.conjuntos[id] = true; G.nivel = 'anuncios'; }
    G.aba = 'gerenciador';
    pintar();
  };
  ACOES.editOrc = (v, id) => { G.editOrc = id; pintar(); };
  ACOES.grafico = () => { G.grafico = !G.grafico; gravarLS('gt-graf', G.grafico ? 'sim' : 'nao'); pintar(); };
  ACOES.metricaGraf = (v) => { G.metricaGraf = v; pintar(); };
  ACOES.limparFiltros = () => { G.busca = ''; G.status = 'todas'; G.plat = 'todas'; gravarLS('gt-plat', 'todas'); G.sel = { campanhas: {}, conjuntos: {}, anuncios: {} }; pintar(); };
  ACOES.massa = (v) => {
    const n = G.nivel, itens = selIds(n).map((id) => POR[id]);
    if (v === 'limpar') { G.sel[n] = {}; return pintar(); }
    if (v === 'on' || v === 'off') return mudarStatus(itens, v === 'on');
    const camps = itens.filter((x) => x.tipo === 'campanha' && !encerrada(x));
    if (!camps.length) return avisar('Selecione campanhas em andamento.');
    if (v === 'mais' || v === 'menos') {
      camps.forEach((c) => mudarOrc(c, Math.max(1, Math.round(orcDe(c) * (v === 'mais' ? 1.2 : 0.8))), null, true));
      garantirDados(true); avisar('Orçamento ' + (v === 'mais' ? '+20%' : '-20%') + ' em ' + plural(camps.length, 'campanha', 'campanhas')); return pintar();
    }
    if (v === 'dup') { camps.forEach((c) => duplicar(c, true)); G.sel[n] = {}; garantirDados(true); avisar(plural(camps.length, 'campanha duplicada', 'campanhas duplicadas')); return pintar(); }
  };
  ACOES.csvGer = () => {
    const [de, ate] = periodo(), cols = COLS[G.colunas] || COLS.desempenho;
    const linhas = [['Nível', 'Plataforma', 'Nome', 'Campanha', 'Veiculação', 'Orçamento diário'].concat(cols.map((k) => M[k].r))];
    for (const x of itensNivel(G.nivel)) {
      const t = somar(adsDe([x]), de, ate);
      linhas.push([x.tipo, NOME_PLAT[x.p], x.nome, campDe(x).nome, veiculacao(x).t, x.tipo === 'campanha' ? csvNum(orcDe(x)) : ''].concat(cols.map((k) => csvNum(t[k]))));
    }
    baixarCSV('gestao-trafego-' + G.nivel + '-' + de + '-a-' + ate + '-DEMONSTRACAO.csv', linhas);
    avisar('CSV baixado (dados de demonstração).');
  };
  MUDANCAS.sel = (val, k, el) => { G.sel[G.nivel][k] = el.checked; pintar(); };
  MUDANCAS.selTodos = (val, k, el) => { G.sel[G.nivel] = {}; if (el.checked) itensNivel(G.nivel).forEach((x) => { G.sel[G.nivel][x.id] = true; }); pintar(); };
  MUDANCAS.orc = (val, k) => { const c = POR[k]; G.editOrc = null; const v = Number(val); if (c && v > 0) mudarOrc(c, v); else pintar(); };
  MUDANCAS.status = (v) => { G.status = v; pintar(); };
  MUDANCAS.colunas = (v) => { G.colunas = v; gravarLS('gt-colunas', v); pintar(); };
  MUDANCAS.detalhe = (v) => { G.detalhe = v; pintar(); };
  ENTRADAS.busca = (v) => { G.busca = v; return true; };
