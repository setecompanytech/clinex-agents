  /* ------------------------------------------------------------------ métricas, cores e gráficos */
  /* b: 1 = subir é bom, -1 = descer é bom, 0 = neutro. pp: variação em pontos percentuais */
  const F2f = (v) => (ok(v) ? F2.format(v) : '–');
  const M = {
    g: { r: 'Valor usado', f: rs, b: 0 },
    im: { r: 'Impressões', f: n0, b: 1 },
    al: { r: 'Alcance', f: n0, b: 1 },
    freq: { r: 'Frequência', f: F2f, b: 0 },
    cpm: { r: 'CPM', f: rs, b: -1 },
    cl: { r: 'Cliques', f: n0, b: 1 },
    lk: { r: 'Cliques no link', f: n0, b: 1 },
    ctr: { r: 'CTR', f: pc, b: 1, pp: true },
    cpc: { r: 'CPC', f: rs, b: -1 },
    cv: { r: 'Leads', f: n0, b: 1 },
    cpl: { r: 'Custo por lead', f: rs, b: -1 },
    ql: { r: 'Qualificados', f: n0, b: 1 },
    qlp: { r: '% qualificados', f: pc, b: 1, pp: true },
    cpq: { r: 'Custo por qualificado', f: rs, b: -1 },
    ag: { r: 'Agendamentos', f: n0, b: 1 },
    tx: { r: 'Taxa de agendamento', f: pc, b: 1, pp: true },
    cpa: { r: 'Custo por agendamento', f: rs, b: -1 },
    cp: { r: 'Compareceram', f: n0, b: 1 },
    comp: { r: 'Comparecimento', f: pc, b: 1, pp: true },
    pg: { r: 'Pagantes', f: n0, b: 1 },
    cpp: { r: 'Custo por pagante', f: rs, b: -1 },
    rc: { r: 'Receita', f: rs, b: 1 },
    ticket: { r: 'Ticket médio', f: rs, b: 1 },
    roas: { r: 'ROAS', f: xr, b: 1 },
    lucro: { r: 'Receita menos gasto', f: rs, b: 1 },
    pj: { r: 'Receita prevista', f: rs, b: 1 },
    roasp: { r: 'ROAS previsto', f: xr, b: 1 },
  };
  /* custo com divisor zero: gastou e não teve resultado = pior caso (ordena e avalia como infinito) */
  const CUSTOS = { cpl: 'cv', cpa: 'ag', cpp: 'pg', cpq: 'ql', cpc: 'cl', cpm: 'im' };
  const valorOrd = (t, k) => { const v = t[k]; if (ok(v)) return v; if (CUSTOS[k] && t.g > 0) return Infinity; return null; };

  /* cores: lidas das variáveis da casca (claro/escuro) por uma sonda escondida */
  let sonda = null;
  function corVar(nome, alfa) {
    if (!sonda) { sonda = document.createElement('i'); sonda.style.display = 'none'; }
    if (!sonda.isConnected) raiz.appendChild(sonda);
    sonda.style.color = '';
    sonda.style.color = 'var(' + nome + ')';
    const c = getComputedStyle(sonda).color || '#888888';
    return alfa == null ? c : comAlfa(c, alfa);
  }
  function comAlfa(c, a) {
    const m = String(c).match(/[0-9.]+/g) || [];
    if (/^color\(srgb/.test(c) && m.length >= 3) return 'rgba(' + m.slice(0, 3).map((x) => Math.round(Number(x) * 255)).join(',') + ',' + a + ')';
    if (m.length >= 3) return 'rgba(' + m.slice(0, 3).join(',') + ',' + a + ')';
    return c;
  }
  /* categórica (Okabe-Ito, segura para daltonismo), em ordem fixa: a cor segue o item, não a posição */
  const PALETA = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00'];
  const corPlat = (p) => (p === 'meta' ? 'var(--meta)' : 'var(--google)');

  function opcoesBase(fmtY, empilhado) {
    const mut = corVar('--mut'), grade = corVar('--mut', 0.14);
    return {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: corVar('--ink', 0.92), titleColor: corVar('--panel'), bodyColor: corVar('--panel'), padding: 10, cornerRadius: 10, boxPadding: 4,
          callbacks: { label: (ctx) => ' ' + ctx.dataset.label + ': ' + fmtY(ctx.parsed.y) } },
      },
      scales: {
        x: { stacked: !!empilhado, grid: { display: false }, border: { display: false }, ticks: { color: mut, maxTicksLimit: 10, maxRotation: 0, autoSkip: true } },
        y: { stacked: !!empilhado, beginAtZero: true, grid: { color: grade }, border: { display: false }, ticks: { color: mut, maxTicksLimit: 6, callback: (v) => (fmtY === rs ? 'R$ ' + curto(v) : fmtY === pc ? n0(v) + '%' : fmtY === xr ? F1.format(v) + 'x' : curto(v)) } },
      },
    };
  }
  /* séries: [{rot, dados, cor, fundo, tracejado, tipo}] num eixo só (nunca dois eixos) */
  function grafSerie(canvas, rotulos, series, fmtY, tipo, empilhado) {
    const t0 = tipo || 'line';
    return new window.Chart(canvas, {
      type: t0,
      data: { labels: rotulos, datasets: series.map((s) => ({
        type: s.tipo || t0, label: s.rot, data: s.dados, borderColor: s.cor, backgroundColor: s.fundo || s.cor,
        borderWidth: (s.tipo || t0) === 'bar' ? 0 : 2, borderDash: s.tracejado ? [5, 4] : undefined, pointRadius: 0, pointHoverRadius: 5,
        pointHoverBackgroundColor: s.cor, tension: 0.32, fill: !!s.fundo && (s.tipo || t0) === 'line', borderRadius: (s.tipo || t0) === 'bar' ? 4 : 0, maxBarThickness: 26,
      })) },
      options: opcoesBase(fmtY, empilhado),
    });
  }
  /* minigráfico de tendência (SVG, sem Chart.js) */
  function spark(vals, cor) {
    const v = vals.map((x) => (ok(x) ? x : 0));
    if (v.length < 2) return '';
    const max = Math.max.apply(null, v) || 1;
    const pts = v.map((x, i) => F2.format((i / (v.length - 1)) * 100).replace(',', '.') + ',' + F2.format(26 - (x / max) * 24).replace(',', '.')).join(' ');
    return '<svg class="gt-spk" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" style="fill:none;stroke:' + (cor || 'var(--acc)') + ';stroke-width:1.8;stroke-linejoin:round" vector-effect="non-scaling-stroke"/></svg>';
  }
  /* barra horizontal: rótulo, trilho e valor */
  const hb = (rot, val, max, txt, cor, extra) => '<div class="gt-hb"><span title="' + esc(rot) + '">' + esc(rot) + '</span><div class="tr"><i style="width:' + F1.format(limitar(max ? (val / max) * 100 : 0, 0, 100)).replace(',', '.') + '%;background:' + (cor || 'var(--rec)') + '"></i></div><b>' + txt + (extra ? '<small>' + extra + '</small>' : '') + '</b></div>';
  const legenda = (itens) => '<div class="gt-leg">' + itens.map((x) => '<span><i style="background:' + x[1] + (x[2] ? ';opacity:.55' : '') + '"></i>' + esc(x[0]) + '</span>').join('') + '</div>';
  const periodo = () => janela(G.per);
  const periodoAnt = () => { const p = periodo(); return anterior(p[0], p[1]); };
  /* faixa de cor de uma nota 0-100 */
  const tomScore = (s) => (s >= 70 ? 'var(--ok)' : s >= 45 ? 'var(--warn)' : 'var(--acc)');
  const veicHtml = (v) => '<span class="gt-veic ' + v.tom + '"><i></i><span>' + esc(v.t) + (v.sub ? '<small>' + esc(v.sub) + '</small>' : '') + '</span></span>';
  const metCel = (t, k, a) => '<td>' + (ok(t[k]) ? M[k].f(t[k]) : '<span class="gt-z">–</span>') + (a ? '<br>' + delta(t[k], a[k], M[k].b, M[k].pp) : '') + '</td>';
  function baixarCSV(nome, linhas) {
    const txt = BOM + linhas.map((l) => l.map((c) => { const s = String(c == null ? '' : c); return /[";]/.test(s) || s.includes(NL) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join(NL);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const csvNum = (v) => (ok(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : '');
