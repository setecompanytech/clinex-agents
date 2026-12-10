  /* ------------------------------------------------------------------ aba Relatórios */
  const MET_REL = ['g', 'im', 'cl', 'ctr', 'cv', 'cpl', 'ag', 'tx', 'cpa', 'cp', 'pg', 'rc', 'roas', 'lucro'];
  const agendou = (L) => L.etapa === 'agendado' || L.etapa === 'compareceu' || L.etapa === 'pagou' || L.motivo === 'Faltou';
  const MODELOS = [['ultimo', 'Último clique'], ['primeiro', 'Primeiro contato'], ['linear', 'Linear']];
  /* crédito de cada lead por campanha conforme o modelo (toques = campanhas vistas antes, a última é a do clique) */
  function atribuicao(ls, modelo) {
    const R = new Map();
    const add = (cid, f, L) => { const r = R.get(cid) || { cv: 0, ag: 0, rc: 0 }; r.cv += f; if (agendou(L)) r.ag += f; if (L.etapa === 'pagou') r.rc += f * L.valor; R.set(cid, r); };
    for (const L of ls) {
      const t = L.toques.length ? L.toques : [L.c.id];
      if (modelo === 'primeiro') add(t[0], 1, L);
      else if (modelo === 'linear') t.forEach((cid) => add(cid, 1 / t.length, L));
      else add(t[t.length - 1], 1, L);
    }
    return R;
  }
  function tabelaComparacao(de, ate) {
    const [ad, aa] = anterior(de, ate);
    const grupos = (G.plat === 'todas' ? ['meta', 'google'] : [G.plat]).map((p) => [NOME_PLAT[p], CAMPS.filter((c) => c.p === p)]);
    if (G.plat === 'todas') grupos.push(['Total', CAMPS]);
    return '<div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Métrica</th>' + grupos.map((g) => '<th>' + g[0] + '</th>').join('') + '</tr></thead><tbody>' +
      MET_REL.map((k) => '<tr><td class="e">' + M[k].r + '</td>' + grupos.map((g) => { const t = somar(adsDe(g[1]), de, ate), a = somar(adsDe(g[1]), ad, aa); return '<td>' + M[k].f(t[k]) + '<br>' + (delta(t[k], a[k], M[k].b, M[k].pp) || '<span class="gt-z">' + M[k].f(a[k]) + '</span>') + '</td>'; }).join('') + '</tr>').join('') +
      '</tbody></table></div>';
  }
  function resumoTexto(de, ate) {
    const camps = campsVis(), t = somar(adsDe(camps), de, ate), [ad, aa] = anterior(de, ate), a = somar(adsDe(camps), ad, aa);
    const var0 = (k) => (ok(t[k]) && ok(a[k]) && a[k] ? ' (' + (t[k] >= a[k] ? '+' : '') + F0.format(((t[k] - a[k]) / a[k]) * 100) + '% contra o período anterior)' : '');
    const top = camps.map((c) => ({ c, t: somar(c.ads, de, ate) })).filter((x) => x.t.ag > 0).sort((p, q) => valorOrd(p.t, 'cpa') - valorOrd(q.t, 'cpa'));
    const pior = camps.map((c) => ({ c, t: somar(c.ads, de, ate) })).filter((x) => x.t.g > 200).sort((p, q) => valorOrd(q.t, 'cpa') - valorOrd(p.t, 'cpa'))[0];
    const recs = recomendacoes().slice(0, 3);
    const L = [
      'Tráfego pago · ' + textoPer(de, ate) + (G.plat === 'todas' ? '' : ' · ' + NOME_PLAT[G.plat]),
      '',
      'Investimento: ' + rs(t.g) + var0('g'),
      'Leads: ' + n0(t.cv) + var0('cv') + ' · custo por lead ' + rs(t.cpl),
      'Agendamentos: ' + n0(t.ag) + var0('ag') + ' · custo por agendamento ' + rs(t.cpa),
      'Compareceram: ' + n0(t.cp) + ' · pagantes: ' + n0(t.pg),
      'Receita: ' + rs(t.rc) + ' · ROAS ' + xr(t.roas),
    ];
    if (top[0]) L.push('', 'Melhor campanha: ' + top[0].c.nome + ' (' + n0(top[0].t.ag) + ' agendamentos a ' + rs(top[0].t.cpa) + ')');
    if (pior && pior !== top[0]) L.push('Atenção: ' + pior.c.nome + ' (' + (ok(pior.t.cpa) ? rs(pior.t.cpa) + ' por agendamento' : 'sem agendamento com ' + rs(pior.t.g) + ' investidos') + ')');
    if (recs.length) L.push('', 'Próximos passos:', ...recs.map((r) => '- ' + r.tit));
    L.push('', '(Dados de demonstração)');
    return L.join(NL);
  }
  function viewRelatorios() {
    const [de, ate] = periodo();
    const ls = leadsEntre(de, ate);
    let h = '<div class="gt-bar">' + btn('CSV por campanha', 'csvCamps', { c: 'sm', ico: 'baixar' }) + btn('CSV por dia', 'csvDias', { c: 'sm', ico: 'baixar' }) + '<span class="gt-esp"></span><span class="gt-z" style="font-size:12.5px">' + textoPer(de, ate) + ' contra ' + textoPer(...anterior(de, ate)) + '</span></div>';
    /* 1. comparação de períodos */
    h += '<div class="gt-g gt-g21"><section class="gt-card"><div class="gt-ch"><div><h3>Comparação com o período anterior</h3><p>Mesmo número de dias, logo antes</p></div></div>' + tabelaComparacao(de, ate) + '</section>';
    /* 2. resumo para mandar */
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Resumo para enviar</h3><p>Pronto para colar no WhatsApp ou no e-mail</p></div>' + btn('Copiar', 'copiarResumo', { c: 'sm', ico: 'copiar' }) + '</div><pre class="gt-pre">' + esc(resumoTexto(de, ate)) + '</pre></section></div>';
    /* 3. investimento x receita por semana (mesma unidade, um eixo) */
    const camps = campsVis(), s = serie(adsDe(camps), de, ate), sem = [];
    s.forEach((x, i) => { if (i % 7 === 0) sem.push({ rot: dm(x.dia), g: 0, rc: 0 }); const w = sem[sem.length - 1]; w.g += x.g; w.rc += x.rc; });
    h += '<div class="gt-g gt-g2"><section class="gt-card"><div class="gt-ch"><div><h3>Investimento e receita por semana</h3><p>Semanas a partir de ' + dmy(de) + '</p></div>' + legenda([['Investimento', corVar('--mut', 0.7)], ['Receita', corVar('--ok')]]) + '</div>' +
      (sem.length ? noGrafico(240, (cv) => grafSerie(cv, sem.map((w) => w.rot), [{ rot: 'Investimento', dados: sem.map((w) => w.g), cor: corVar('--mut', 0.7) }, { rot: 'Receita', dados: sem.map((w) => w.rc), cor: corVar('--ok') }], rs, 'bar'), 'Investimento e receita por semana') : vazio('Sem dados', '')) + '</section>';
    /* 4. dia da semana */
    const pd = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, g: 0, cv: 0, ag: 0 }));
    s.forEach((x) => { const w = pd[dsem(x.dia)]; w.g += x.g; w.cv += x.cv; w.ag += x.ag; });
    const maxCv = Math.max(1, ...pd.map((x) => x.cv));
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Leads por dia da semana</h3><p>Com o custo por agendamento de cada dia</p></div></div><div style="display:grid;gap:8px">' +
      [1, 2, 3, 4, 5, 6, 0].map((d) => { const w = pd[d]; return hb(DSEM[d], w.cv, maxCv, n0(w.cv) + ' leads', 'var(--rec)', w.ag ? rs(w.g / w.ag) + '/agend.' : 'sem agend.'); }).join('') + '</div></section></div>';
    /* 5. atribuição */
    const R = atribuicao(ls, G.modelo), U = G.modelo === 'ultimo' ? null : atribuicao(ls, 'ultimo');
    const linhas = camps.map((c) => ({ c, r: R.get(c.id) || { cv: 0, ag: 0, rc: 0 }, u: U ? U.get(c.id) || { cv: 0, ag: 0, rc: 0 } : null, g: somar(c.ads, de, ate).g })).filter((x) => x.g > 0 || x.r.cv > 0).sort((p, q) => q.r.ag - p.r.ag);
    const multi = ls.filter((L) => L.toques.length > 1).length;
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Atribuição por campanha</h3><p>' + plural(multi, 'lead viu', 'leads viram') + ' mais de uma campanha antes de chamar (' + pc(por100(multi, ls.length)) + '). O modelo decide quem leva o crédito.</p></div>' + seg('Modelo de atribuição', MODELOS, G.modelo, 'modelo') + '</div>' +
      '<div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Campanha</th><th>Investimento</th><th>Leads</th><th>Agendamentos</th>' + (U ? '<th>Diferença no último clique</th>' : '') + '<th>Custo por agend.</th><th>Receita</th><th>ROAS</th></tr></thead><tbody>' +
      linhas.map((x) => { const dif = x.u ? x.r.ag - x.u.ag : 0; return '<tr><td class="e">' + plat(x.c.p, 13) + ' ' + esc(x.c.nome) + '</td><td>' + rs(x.g) + '</td><td>' + n1(x.r.cv) + '</td><td>' + n1(x.r.ag) + '</td>' + (U ? '<td>' + (Math.abs(dif) < 0.05 ? '<span class="gt-z">=</span>' : '<span class="' + (dif > 0 ? 'gt-bom' : 'gt-ruim') + '">' + (dif > 0 ? '+' : '') + n1(dif) + '</span>') + '</td>' : '') + '<td>' + rs(div(x.g, x.r.ag)) + '</td><td>' + rs(x.r.rc) + '</td><td>' + xr(div(x.r.rc, x.g)) + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="gt-dica">Campanhas de alcance e vídeo costumam ganhar crédito no primeiro contato e perder no último clique: elas abrem a conversa que a pesquisa fecha.</p></section>';
    /* 6. perdas */
    const perdidos = ls.filter((L) => L.etapa === 'perdido');
    const pm = {};
    perdidos.forEach((L) => { pm[L.motivo || 'Outro'] = (pm[L.motivo || 'Outro'] || 0) + 1; });
    const motivos = Object.entries(pm).sort((a, b) => b[1] - a[1]), maxM = motivos.length ? motivos[0][1] : 1;
    h += '<div class="gt-g gt-g2"><section class="gt-card"><div class="gt-ch"><div><h3>Por que os leads se perderam</h3><p>' + plural(perdidos.length, 'lead perdido', 'leads perdidos') + ' no período</p></div></div>' +
      (motivos.length ? '<div style="display:grid;gap:8px">' + motivos.map(([m, n]) => hb(m, n, maxM, n0(n), 'var(--acc)', pc(por100(n, perdidos.length)))).join('') + '</div>' : vazio('Nenhuma perda', '')) + '</section>';
    /* 7. equipe */
    const eq = EQUIPE.map((e) => e.nome).concat([IA_NOME]).map((nome) => {
      const meus = ls.filter((L) => (nome === IA_NOME ? L.ia : !L.ia && L.resp === nome));
      const prims = meus.map((L) => L.prim).sort((a, b) => a - b);
      return { nome, n: meus.length, ag: meus.filter(agendou).length, med: prims.length ? prims[Math.floor(prims.length / 2)] : null };
    }).filter((x) => x.n);
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Atendimento por responsável</h3><p>Quem atendeu os leads dos anúncios</p></div></div><div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Responsável</th><th>Leads</th><th>Agendou</th><th>Taxa</th><th>1ª resposta (mediana)</th></tr></thead><tbody>' +
      eq.map((x) => '<tr><td class="e"><span class="gt-av" style="background:' + corResp(x.nome) + ';width:20px;height:20px;font-size:9px;margin-right:6px">' + (x.nome === IA_NOME ? 'IA' : iniciais(x.nome)) + '</span>' + esc(x.nome) + '</td><td>' + n0(x.n) + '</td><td>' + n0(x.ag) + '</td><td>' + pc(por100(x.ag, x.n)) + '</td><td>' + tempoMin(x.med) + '</td></tr>').join('') + '</tbody></table></div></section></div>';
    return h;
  }
  ACOES.modelo = (v) => { G.modelo = v; pintar(); };
  ACOES.copiarResumo = () => {
    const [de, ate] = periodo(), txt = resumoTexto(de, ate);
    const fim = () => avisar('Resumo copiado.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(fim, () => avisar('Não consegui copiar. Selecione o texto e copie com Ctrl+C.'));
    else avisar('Selecione o texto e copie com Ctrl+C.');
  };
  ACOES.csvCamps = () => {
    const [de, ate] = periodo(), ks = ['g', 'im', 'cl', 'ctr', 'cpc', 'cv', 'cpl', 'ql', 'ag', 'cpa', 'cp', 'pg', 'rc', 'roas'];
    baixarCSV('campanhas-' + de + '-a-' + ate + '.csv', [['Plataforma', 'Campanha', 'Status'].concat(ks.map((k) => M[k].r))].concat(campsVis().map((c) => { const t = somar(c.ads, de, ate); return [NOME_PLAT[c.p], c.nome, veiculacao(c).t].concat(ks.map((k) => csvNum(t[k]))); })));
    avisar('CSV baixado (dados de demonstração).');
  };
  ACOES.csvDias = () => {
    const [de, ate] = periodo(), ks = ['g', 'im', 'cl', 'cv', 'ag', 'cp', 'pg', 'rc'];
    baixarCSV('diario-' + de + '-a-' + ate + '.csv', [['Dia'].concat(ks.map((k) => M[k].r))].concat(serie(adsDe(campsVis()), de, ate).map((x) => [dmy(x.dia)].concat(ks.map((k) => csvNum(x[k]))))));
    avisar('CSV baixado (dados de demonstração).');
  };

  /* ------------------------------------------------------------------ aba Conectores (a única que fala com o servidor) */
  const PER_IMPORT = [['7', 'Últimos 7 dias'], ['14', 'Últimos 14 dias'], ['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['passado', 'Mês passado']];
  function carregarConectores(forcar) {
    if (G.conLendo || (G.con && !forcar)) return;
    G.conLendo = true; G.conErro = '';
    api('GET', 'conectores.json').then((j) => { G.con = j; }).catch((e) => { G.conErro = e.message; }).finally(() => { G.conLendo = false; if (G.aba === 'conectores') pintar(); });
  }
  function cartaoConector(q) {
    const c = G.con[q], admin = G.con.admin, teste = G.conTeste[q], imp = G.conImport[q], ocupado = G.ocupado.startsWith(q + ':');
    const falta = c.variaveis.filter((v) => !v.ok && !v.opcional).length;
    let h = '<section class="gt-card"><div class="gt-con-h">' + plat(q, 42) + '<div><h3>' + NOME_PLAT[q] + '</h3><p class="gt-z" style="margin:2px 0 0;font-size:12.5px">' + (q === 'google' && c.versao ? 'Google Ads API ' + esc(c.versao) : 'Marketing API (Graph)') + '</p></div><span class="gt-esp"></span>' +
      (c.conectado ? pill(ico('okk', 12) + ' Configurado', 'ok') : pill(ico('alerta', 12) + ' Falta ' + plural(falta, 'variável', 'variáveis'), 'warn')) + '</div>';
    h += '<ul class="gt-var-l">' + c.variaveis.map((v) => '<li><span class="' + (v.ok ? 's' : v.opcional ? 'o' : 'n') + '">' + ico(v.ok ? 'okk' : v.opcional ? 'info' : 'fechar', 14) + '</span><div><code>' + esc(v.nome) + '</code>' + (v.opcional ? ' <span class="gt-z" style="font-size:11.5px">opcional</span>' : '') + '<small>' + esc(v.oque) + '</small></div></li>').join('') + '</ul>';
    if (!c.conectado) h += '<p class="gt-dica">As variáveis entram nas configurações do projeto na Vercel (Environment Variables) e valem depois do próximo deploy. O valor nunca aparece aqui.</p>';
    h += '<div class="gt-bar" style="margin:14px 0 0">' + btn(ocupado && G.ocupado.endsWith('testar') ? 'Testando...' : 'Testar conexão', 'conTestar', { v: q, c: 'sm', ico: 'teste', dis: !c.conectado || !admin || ocupado }) + '</div>';
    if (teste) h += teste.erro ? '<div class="gt-alerta err" style="margin-top:10px">' + ico('alerta', 16) + '<p><b>Não conectou</b>' + esc(teste.erro) + '</p></div>'
      : '<div class="gt-alerta ok" style="margin-top:10px">' + ico('okk', 16) + '<p><b>Conectado: ' + esc(teste.conta) + '</b>Conta ' + esc(teste.situacao) + ' · moeda ' + esc(teste.moeda) + (teste.fuso ? ' · fuso ' + esc(teste.fuso) : '') + '</p></div>';
    h += '<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:14px"><b style="font-size:13.5px">Trazer o gasto para o Funil de aquisição</b><p class="gt-dica" style="margin:4px 0 10px">Grava o valor investido por ' + (q === 'meta' ? 'anúncio' : 'campanha') + ' na tabela Performance dos anúncios do Funil (dado real). Trazer o mesmo período de novo substitui o valor.</p>' +
      '<div class="gt-bar" style="margin:0">' + sel('Período', PER_IMPORT, G.conPer, 'conPer') + btn(ocupado && G.ocupado.endsWith('importar') ? 'Trazendo...' : 'Trazer gasto', 'conImportar', { v: q, c: 'sm pri', ico: 'baixar', dis: !c.conectado || !admin || ocupado || !G.con.banco }) + '</div>';
    if (imp) h += imp.erro ? '<div class="gt-alerta err" style="margin-top:10px">' + ico('alerta', 16) + '<p><b>Não trouxe</b>' + esc(imp.erro) + '</p></div>'
      : '<div class="gt-alerta ' + (imp.anuncios ? 'ok' : 'info') + '" style="margin-top:10px">' + ico(imp.anuncios ? 'okk' : 'info', 16) + '<p><b>' + (imp.anuncios ? rs(imp.total) + ' em ' + plural(imp.anuncios, q === 'meta' ? 'anúncio' : 'campanha', q === 'meta' ? 'anúncios' : 'campanhas') : esc(imp.aviso || 'Nada para trazer')) + '</b>' + textoPer(imp.de, imp.ate) + ' · já está no Funil de aquisição</p></div>' +
        (imp.itens && imp.itens.length ? '<div class="gt-tw" style="max-height:260px;margin-top:10px"><table class="gt-t"><thead><tr><th class="e">' + (q === 'meta' ? 'Anúncio' : 'Campanha') + '</th><th>Investido</th></tr></thead><tbody>' + imp.itens.map((x) => '<tr><td class="e">' + esc(x.titulo) + '</td><td>' + rs(x.valor) + '</td></tr>').join('') + '</tbody></table></div>' : '');
    return h + '</div></section>';
  }
  function viewConectores() {
    if (!G.con) {
      carregarConectores();
      if (G.conErro) return vazio('Não consegui ler os conectores', esc(G.conErro), btn('Tentar de novo', 'conRecarregar', { c: 'pri' }));
      return vazio('Lendo os conectores...', 'Conferindo o que está configurado no servidor.');
    }
    let h = '<div class="gt-alerta info" style="margin-bottom:14px">' + ico('info', 16) + '<p><b>O que já é real</b>Esta aba lê a configuração do servidor, testa as contas e traz o gasto para o Funil de aquisição. As outras abas seguem em demonstração até as contas estarem conectadas.</p></div>';
    if (!G.con.admin) h += '<div class="gt-alerta" style="margin-bottom:14px">' + ico('alerta', 16) + '<p><b>Só administrador</b>Testar e trazer o gasto ficam liberados para o perfil de administrador.</p></div>';
    if (!G.con.banco) h += '<div class="gt-alerta err" style="margin-bottom:14px">' + ico('alerta', 16) + '<p><b>Banco não configurado</b>Sem o banco o gasto não tem onde ser gravado.</p></div>';
    h += '<div class="gt-g gt-g2">' + cartaoConector('meta') + cartaoConector('google') + '</div>';
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Como conectar</h3><p>Uma vez por conta</p></div>' + btn('Ler de novo', 'conRecarregar', { c: 'sm ghost', ico: 'seta' }) + '</div><div class="gt-g gt-g2" style="margin:0">' +
      '<div><b style="font-size:13.5px">' + plat('meta', 15) + ' Meta Ads</b><ol class="gt-ol" style="margin-top:8px"><li>No Gerenciador de Negócios, crie um usuário do sistema e dê a ele acesso à conta de anúncios.</li><li>Gere um token desse usuário com a permissão <b>ads_read</b> e guarde em META_ADS_TOKEN.</li><li>Copie o número da conta de anúncios (act_...) para META_AD_ACCOUNT_ID.</li><li>Faça o deploy e clique em Testar conexão.</li></ol></div>' +
      '<div><b style="font-size:13.5px">' + plat('google', 15) + ' Google Ads</b><ol class="gt-ol" style="margin-top:8px"><li>Na conta de administrador (MCC), peça o token de desenvolvedor com acesso básico.</li><li>No Google Cloud, crie um cliente OAuth e gere o refresh token com o escopo do Google Ads.</li><li>Preencha as variáveis acima (o número da conta vai sem traços).</li><li>Faça o deploy e clique em Testar conexão.</li></ol></div></div></section>';
    return h;
  }
  async function chamarConector(q, oque, corpo) {
    G.ocupado = q + ':' + oque; pintar();
    try { return await api('POST', 'conectores/' + q + '/' + oque, corpo); }
    finally { G.ocupado = ''; }
  }
  ACOES.conRecarregar = () => { G.con = null; G.conErro = ''; carregarConectores(true); pintar(); };
  ACOES.conTestar = (q) => {
    if (G.ocupado) return;
    chamarConector(q, 'testar').then((r) => { G.conTeste[q] = r; avisar(NOME_PLAT[q] + ': conectado.'); }).catch((e) => { G.conTeste[q] = { erro: e.message }; }).finally(() => pintar());
  };
  ACOES.conImportar = (q) => { if (!G.ocupado) { G.modal = { tipo: 'importar', id: q, d: {} }; pintar(); } };
  MODAIS.importar = (m) => {
    const [de, ate] = janela(G.conPer);
    return { tit: 'Trazer o gasto do ' + NOME_PLAT[m.id], sub: textoPer(de, ate), w: 500,
      corpo: '<div class="gt-alerta">' + ico('alerta', 16) + '<p><b>Isso grava dado real</b>O investimento de ' + textoPer(de, ate) + ' entra no Funil de aquisição e passa a contar no custo por lead e no retorno das campanhas. Se esse período já foi trazido, o valor é substituído.</p></div>',
      pe: cancelar() + btn('Trazer gasto', 'conImportarOk', { c: 'pri' }) };
  };
  ACOES.conImportarOk = () => {
    const q = G.modal.id, [de, ate] = janela(G.conPer);
    G.modal = null;
    chamarConector(q, 'importar', { de, ate }).then((r) => { G.conImport[q] = r; avisar(r.anuncios ? rs(r.total) + ' trazidos para o Funil.' : r.aviso || 'Nada para trazer.'); }).catch((e) => { G.conImport[q] = { erro: e.message }; }).finally(() => pintar());
  };
  MUDANCAS.conPer = (v) => { G.conPer = v; pintar(); };
