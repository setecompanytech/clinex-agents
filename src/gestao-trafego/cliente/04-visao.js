  /* ------------------------------------------------------------------ aba Visão geral */
  function kpi(rot, k, t, a, vals, cor, dica) {
    const m = M[k];
    return '<div class="gt-kpi"><span class="l"><span>' + rot + '</span>' + (dica ? '<span title="' + esc(dica) + '">' + ico('info', 13) + '</span>' : '') + '</span>' +
      '<span class="v">' + m.f(t[k]) + '</span>' +
      '<span class="s"><span>' + (G.comparar && a ? 'antes: ' + m.f(a[k]) : '&nbsp;') + '</span>' + delta(t[k], a && a[k], m.b, m.pp) + '</span>' +
      (vals ? spark(vals, cor) : '') + '</div>';
  }
  /* funil em escala logarítmica: impressões e pagantes cabem na mesma tela */
  function funil(t) {
    const et = [['Impressões', t.im], ['Cliques', t.cl], ['Leads', t.cv], ['Qualificados', t.ql], ['Agendados', t.ag], ['Compareceram', t.cp], ['Pagaram', t.pg]];
    const max = Math.log10((et[0][1] || 0) + 1) || 1;
    return '<div class="gt-fun">' + et.map((x, i) => {
      const w = limitar((Math.log10((x[1] || 0) + 1) / max) * 100, 2, 100);
      const tx = i ? por100(x[1], et[i - 1][1]) : null;
      return '<div class="gt-fr"><span>' + x[0] + '</span><div class="tr"><i style="width:' + F1.format(w).replace(',', '.') + '%"></i><em>' + curto(x[1]) + '</em></div><b>' + (i ? pc(tx) + ' da etapa' : '&nbsp;') + '</b></div>';
    }).join('') + '</div><p class="gt-dica">Barras em escala logarítmica. A porcentagem é quanto passou da etapa anterior.</p>';
  }
  function ritmoMes() {
    const [d0, d1] = janela('mes');
    const t = somar(adsDe(campsVis()), d0, d1);
    const dias = difDias(d0, d1) + fracHoje();
    const total = difDias(d0, somaDias(somaDias(d0, 32).slice(0, 8) + '01', -1)) + 1; // dias do mês
    const proj = dias > 0 ? (t.g / dias) * total : 0;
    const teto = O.teto || 1;
    const passa = proj > teto * 1.02;
    return '<section class="gt-card"><div class="gt-ch"><div><h3>Ritmo do mês</h3><p>Teto mensal de ' + rs0(teto) + (G.plat !== 'todas' ? ' · só ' + NOME_PLAT[G.plat] : '') + '</p></div>' + btn('Editar teto', 'teto', { c: 'sm', ico: 'editar' }) + '</div>' +
      '<div class="gt-mini"><div><span>Gasto até hoje</span><b>' + rs0(t.g) + '</b></div><div><span>Projeção do mês</span><b class="' + (passa ? 'gt-ruim' : '') + '">' + rs0(proj) + '</b></div></div>' +
      '<div class="gt-ritmo" role="img" aria-label="Gasto do mês contra o teto"><i class="p" style="width:' + F1.format(limitar((proj / teto) * 100, 0, 100)).replace(',', '.') + '%"></i><i style="width:' + F1.format(limitar((t.g / teto) * 100, 0, 100)).replace(',', '.') + '%"></i><em style="left:' + F1.format(limitar((dias / total) * 100, 0, 100)).replace(',', '.') + '%" title="Hoje"></em></div>' +
      legenda([['Gasto', 'var(--meta)'], ['Projeção', 'var(--meta)', true], ['Hoje', 'var(--ink)']]) +
      (passa ? '<div class="gt-alerta" style="margin-top:10px">' + ico('alerta', 16) + '<p><b>No ritmo atual o mês fecha ' + rs0(proj - teto) + ' acima do teto.</b>Reduza o orçamento das campanhas com custo por agendamento mais alto ou suba o teto.</p></div>' : '<p class="gt-dica">No ritmo atual o mês fecha ' + rs0(Math.max(0, teto - proj)) + ' abaixo do teto.</p>') + '</section>';
  }
  /* mapa de calor: leads por dia da semana e hora */
  function mapaCalor(leads) {
    const m = DSEM.map(() => new Array(24).fill(0));
    for (const L of leads) { const d = new Date(L.t - 3 * HR); m[d.getUTCDay()][d.getUTCHours()]++; }
    const max = Math.max(1, Math.max.apply(null, m.map((l) => Math.max.apply(null, l))));
    let h = '<div class="gt-heat" role="img" aria-label="Leads por dia da semana e hora"><span></span>' + Array.from({ length: 24 }, (_, i) => '<span>' + (i % 3 === 0 ? i + 'h' : '') + '</span>').join('');
    [1, 2, 3, 4, 5, 6, 0].forEach((d) => {
      h += '<span>' + DSEM[d] + '</span>' + m[d].map((v, hh) => '<i style="opacity:' + F2.format(v ? 0.12 + (v / max) * 0.88 : 0.05).replace(',', '.') + '" title="' + DSEM[d] + ' ' + hh + 'h: ' + plural(v, 'lead', 'leads') + '"></i>').join('');
    });
    return h + '</div>';
  }
  function viewVisao() {
    const [de, ate] = periodo(), [pa, pb] = periodoAnt();
    const camps = campsVis(), ads = adsDe(camps);
    const t = somar(ads, de, ate), a = somar(ads, pa, pb);
    const s = serie(ads, de, ate);
    const col = (k) => s.map((x) => x[k]);
    let h = '<div class="gt-kpis">' +
      kpi('Investimento', 'g', t, a, col('g'), 'var(--acc)') +
      kpi('Leads', 'cv', t, a, col('cv'), 'var(--rec)', 'Conversas no WhatsApp, cadastros e ligações que vieram dos anúncios') +
      kpi('Custo por lead', 'cpl', t, a, col('cpl'), 'var(--mut)') +
      kpi('Agendamentos', 'ag', t, a, col('ag'), 'var(--ok)') + '</div><div class="gt-kpis">' +
      kpi('Custo por agendamento', 'cpa', t, a, col('cpa'), 'var(--mut)') +
      kpi('Pagantes', 'pg', t, a, col('pg'), 'var(--ok)', 'Leads que foram atendidos e pagaram na clínica') +
      kpi('Receita', 'rc', t, a, col('rc'), 'var(--ok)', 'Receita paga dos leads que vieram dos anúncios no período') +
      kpi('ROAS', 'roas', t, a, col('roas'), 'var(--rec)', 'Receita dividida pelo investimento') + '</div>';
    const mets = [['g', 'Investimento'], ['cv', 'Leads'], ['ag', 'Agendamentos'], ['cpa', 'Custo por agend.'], ['rc', 'Receita']];
    const k = mets.some((x) => x[0] === G.metrica) ? G.metrica : 'g';
    const sa = G.comparar ? serie(ads, pa, pb) : null;
    const rot = s.map((x) => dm(x.dia));
    h += '<div class="gt-g gt-g21"><section class="gt-card"><div class="gt-ch"><div><h3>' + M[k].r + ' por dia</h3><p>' + textoPer(de, ate) + '</p></div>' + seg('Métrica do gráfico', mets, k, 'metrica') + '</div>' +
      noGrafico(250, (cv) => grafSerie(cv, rot, [{ rot: 'Período atual', dados: s.map((x) => x[k]), cor: corVar('--acc'), fundo: corVar('--acc', 0.08) }].concat(sa ? [{ rot: 'Período anterior', dados: sa.map((x) => x[k]), cor: corVar('--mut', 0.75), tracejado: true }] : []), M[k].f), M[k].r + ' por dia') +
      legenda([['Período atual', 'var(--acc)']].concat(sa ? [['Período anterior (' + textoPer(pa, pb) + ')', 'var(--mut)', true]] : [])) + '</section>';
    /* por plataforma */
    const ps = (G.plat === 'todas' ? ['meta', 'google'] : [G.plat]).map((p) => ({ p, t: somar(adsDe(camps.filter((c) => c.p === p)), de, ate) }));
    const gMax = Math.max(1, ...ps.map((x) => x.t.g));
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Por plataforma</h3><p>Quanto cada uma investiu e devolveu</p></div></div><div style="display:grid;gap:14px">' + ps.map((x) =>
      '<div><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' + plat(x.p, 20) + '<b>' + NOME_PLAT[x.p] + '</b><span class="gt-esp"></span>' + pill(xr(x.t.roas) + ' ROAS', x.t.roas >= 3 ? 'ok' : x.t.roas >= 1.5 ? 'warn' : 'err') + '</div>' +
      hb('Investimento', x.t.g, gMax, rs0(x.t.g), corPlat(x.p)) +
      '<div class="gt-mini" style="margin-top:8px"><div><span>Leads</span><b>' + n0(x.t.cv) + '</b></div><div><span>Agendamentos</span><b>' + n0(x.t.ag) + '</b></div><div><span>Custo por agend.</span><b>' + rs(x.t.cpa) + '</b></div><div><span>Receita</span><b>' + rs0(x.t.rc) + '</b></div></div></div>').join('') + '</div></section></div>';
    /* funil + ritmo */
    h += '<div class="gt-g gt-g21"><section class="gt-card"><div class="gt-ch"><div><h3>Do anúncio ao pagamento</h3><p>' + textoPer(de, ate) + ' · todas as campanhas' + (G.plat !== 'todas' ? ' do ' + NOME_PLAT[G.plat] : '') + '</p></div></div>' + funil(t) + '</section>' + ritmoMes() + '</div>';
    /* melhores campanhas + recomendações */
    const linhas = camps.map((c) => ({ c, t: somar(c.ads, de, ate) })).filter((x) => x.t.g > 0 || chave(x.c)).sort((x, y) => y.t.g - x.t.g).slice(0, 7);
    const recs = recomendacoes().slice(0, 4);
    h += '<div class="gt-g gt-g21"><section class="gt-card"><div class="gt-ch"><div><h3>Campanhas que mais investiram</h3><p>Clique no nome para ver os detalhes</p></div>' + btn('Abrir o gerenciador', 'aba', { v: 'gerenciador', c: 'sm', ico: 'seta' }) + '</div>' +
      '<div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Campanha</th><th class="e">Veiculação</th><th>Valor usado</th><th>Leads</th><th>Agend.</th><th>Custo/agend.</th><th>ROAS</th></tr></thead><tbody>' +
      linhas.map((x) => '<tr><td class="e nm"><div class="gt-nm">' + plat(x.c.p) + '<div><button type="button" class="gt-nmb"' + at('abrir', null, x.c.id) + '>' + esc(x.c.nome) + '</button><small>' + esc(OBJ[x.c.obj].rot) + '</small></div></div></td><td class="e">' + veicHtml(veiculacao(x.c)) + '</td><td>' + rs(x.t.g) + '</td><td>' + n0(x.t.cv) + '</td><td>' + n0(x.t.ag) + '</td><td>' + rs(x.t.cpa) + '</td><td>' + xr(x.t.roas) + '</td></tr>').join('') +
      '</tbody></table></div></section>' +
      '<section class="gt-card"><div class="gt-ch"><div><h3>O que fazer agora</h3><p>' + plural(recomendacoes().length, 'recomendação aberta', 'recomendações abertas') + '</p></div>' + btn('Ver todas', 'aba', { v: 'regras', c: 'sm' }) + '</div>' +
      (recs.length ? recs.map(recHtml).join('') : vazio('Nada urgente', 'As campanhas estão dentro das metas.')) + '</section></div>';
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Quando os leads chegam</h3><p>Leads por dia da semana e hora (Belém) · ' + textoPer(de, ate) + '. Use para escalar a equipe e programar os anúncios.</p></div></div>' + mapaCalor(leadsEntre(de, ate)) + '</section>';
    return h;
  }
  ACOES.metrica = (v) => { G.metrica = v; pintar(); };
  ACOES.teto = () => { G.modal = { tipo: 'teto', d: { v: O.teto } }; pintar(); };
