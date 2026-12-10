  /* ------------------------------------------------------------------ cabeçalho, abas, pintura, eventos e montar */
  const VIEWS = { visao: viewVisao, gerenciador: viewGerenciador, palavras: viewPalavras, publicos: viewPublicos, criativos: viewCriativos, regras: viewRegras, crm: viewCRM, relatorios: viewRelatorios, conectores: viewConectores };
  const SUBTITULO = {
    visao: 'Meta Ads e Google Ads juntos, do clique ao pagamento',
    gerenciador: 'Campanhas, conjuntos e anúncios com edição direta',
    palavras: 'Palavras-chave, termos pesquisados e negativas do Google Ads',
    publicos: 'Quem vê, clica e agenda: idade, gênero, bairro, dispositivo e posicionamento',
    criativos: 'Desempenho de cada anúncio, cansaço e teste A/B',
    regras: 'O que fazer agora e regras que agem sozinhas',
    crm: 'Cada lead dos anúncios, do primeiro contato ao pagamento',
    relatorios: 'Comparação, atribuição, perdas e equipe',
    conectores: 'Contas do Meta Ads e do Google Ads ligadas ao painel',
  };
  function cabecalho() {
    const [de, ate] = periodo(), aba = ABAS.find((a) => a[0] === G.aba) || ABAS[0];
    const plats = [['todas', 'Todas'], ['meta', plat('meta', 14) + ' Meta'], ['google', plat('google', 14) + ' Google']];
    return '<div class="gt-top"><div><div class="gt-crumb">Gestão de Tráfego<span>/</span><b>' + aba[1] + '</b></div><div class="gt-tt"><h1>' + aba[1] + '</h1></div><p class="gt-sub">' + SUBTITULO[aba[0]] +
      (G.aba === 'conectores' ? '' : ' · ' + textoPer(de, ate) + (G.comparar ? ' contra ' + textoPer(...periodoAnt()) : '')) + '</p></div>' +
      (G.aba === 'conectores' ? '' : '<div class="gt-ctl">' + seg('Plataforma', plats, G.plat, 'plat') + sel('Período', PERIODOS, G.per, 'per') +
        '<button type="button" class="gt-btn sm' + (G.comparar ? ' on' : '') + '" aria-pressed="' + G.comparar + '"' + at('comparar') + '>' + ico('grafico', 15) + '<span>Comparar</span></button>' +
        btn('Nova campanha', 'criar', { c: 'pri', ico: 'mais' }) + '</div>') + '</div>';
  }
  const ROT_ABA = { gerenciador: 'Gerenciador', regras: 'Regras', crm: 'CRM de leads' };
  function abas() {
    const esperandoN = leadsEntre(hojeISO(), hojeISO(), esperando).length;
    return '<div class="gt-tabs" role="tablist" aria-label="Seções da Gestão de Tráfego">' + ABAS.map(([k, rot, ic]) => '<button type="button" role="tab" class="gt-tab" aria-selected="' + (G.aba === k) + '"' + at('aba', k) + '>' + ico(ic, 15) + (ROT_ABA[k] || rot) +
      (k === 'crm' && esperandoN ? ' <span class="gt-cnt" title="Leads de hoje esperando resposta">' + esperandoN + '</span>' : '') + '</button>').join('') + '</div>';
  }
  const faixaDemo = () => (G.aba === 'conectores' ? '' : '<div class="gt-demo" role="note"><b>Demonstração</b><span>Números simulados enquanto as contas não estão conectadas. As mudanças ficam só neste navegador e nada entra nos relatórios reais.</span><span class="gt-esp"></span>' + btn('Conectar contas', 'aba', { v: 'conectores', c: 'sm' }) + btn('Restaurar demonstração', 'restaurarPedir', { c: 'sm' }) + '</div>');

  /* foco: devolve o cursor ao mesmo campo depois de pintar (a tela é refeita a cada mudança) */
  const css = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));
  function seletorDe(el) {
    if (!el || !raiz.contains(el)) return null;
    const d = el.dataset;
    if (d.in) return '[data-in="' + css(d.in) + '"]';
    if (d.campo) return '[data-campo="' + css(d.campo) + '"][data-k="' + css(d.k) + '"]';
    if (d.ch) return '[data-ch="' + css(d.ch) + '"]' + (d.k ? '[data-k="' + css(d.k) + '"]' : '');
    if (d.gt) return '[data-gt="' + css(d.gt) + '"]' + (d.v != null ? '[data-v="' + css(d.v) + '"]' : '') + (d.id != null ? '[data-id="' + css(d.id) + '"]' : '');
    if (d.lead) return '[data-lead="' + css(d.lead) + '"]';
    return null;
  }
  let camadaAntes = '';
  function pintar() {
    if (!raiz.isConnected) return;
    const ativo = document.activeElement, s = seletorDe(ativo);
    let sel0 = null, sel1 = null;
    try { sel0 = ativo.selectionStart; sel1 = ativo.selectionEnd; } catch (e) { /* number/select */ }
    GRAF.forEach((c) => { try { c.destroy(); } catch (e) { /* já foi */ } });
    GRAF = []; AGENDA = []; seqGraf = 0;
    garantirDados();
    let corpo;
    try { corpo = (VIEWS[G.aba] || viewVisao)(); }
    catch (e) { console.error('[gestao-trafego]', e); corpo = vazio('Algo deu errado nesta aba', esc(e.message), btn('Restaurar demonstração', 'restaurarPedir', { c: 'pri' })); }
    let cam = '';
    try { cam = gavetaHtml() + modalHtml(); } catch (e) { console.error('[gestao-trafego]', e); G.gaveta = null; G.modal = null; }
    raiz.innerHTML = cabecalho() + faixaDemo() + abas() + '<div class="gt-corpo">' + corpo + '</div>' + cam;
    if (window.Chart) AGENDA.forEach((f) => { try { const c = f(); if (c) GRAF.push(c); } catch (e) { console.error('[gestao-trafego] gráfico', e); } });
    else raiz.querySelectorAll('.gt-cvw').forEach((w) => { w.innerHTML = '<p class="gt-dica">O gráfico não carregou. Recarregue a página.</p>'; });
    /* foco: campo que estava em uso; janela ou gaveta que acabou de abrir */
    const chave = (G.modal ? 'm' + G.modal.tipo + (G.modal.id || '') + (G.modal.passo || '') : '') + '|' + (G.gaveta ? 'g' + (G.gaveta.lead || G.gaveta.id) : '');
    const abriu = chave !== camadaAntes && (G.modal || G.gaveta);
    camadaAntes = chave;
    if (abriu) {
      const alvo = G.modal ? raiz.querySelector('.gt-modal [data-campo]') || raiz.querySelector('.gt-modal .gt-x') : raiz.querySelector('.gt-gav .gt-x');
      if (alvo) alvo.focus({ preventScroll: true });
    } else if (s) {
      const el = raiz.querySelector(s);
      if (el) { el.focus({ preventScroll: true }); try { if (sel0 != null) el.setSelectionRange(sel0, sel1); } catch (e) { /* tipo sem seleção */ } }
    }
    if (G.editOrc) { const e2 = raiz.querySelector('.gt-orcin'); if (e2 && document.activeElement !== e2) { e2.focus(); e2.select(); } }
    if (/^#trafego/.test(location.hash)) { const hh = '#trafego' + (G.aba === 'visao' ? '' : '/' + G.aba); if (location.hash !== hh) try { history.replaceState(null, '', hh); } catch (e) { /* segue */ } }
  }

  /* ---------------- ações gerais */
  ACOES.aba = (v) => { if (!VIEWS[v]) return; G.aba = v; G.gaveta = null; G.modal = null; G.editOrc = null; pintar(); const t = raiz.querySelector('.gt-tabs'); if (t && raiz.getBoundingClientRect().top < 0) raiz.scrollIntoView({ block: 'start' }); };
  ACOES.plat = (v) => { G.plat = v; gravarLS('gt-plat', v); G.sel = { campanhas: {}, conjuntos: {}, anuncios: {} }; G.crmCamp = ''; G.abCamp = null; pintar(); };
  ACOES.comparar = () => { G.comparar = !G.comparar; gravarLS('gt-comparar', G.comparar ? 'sim' : 'nao'); pintar(); };
  ACOES.restaurarPedir = () => { G.modal = { tipo: 'restaurar', d: {} }; pintar(); };
  MODAIS.restaurar = () => ({ tit: 'Restaurar a demonstração', sub: 'Volta tudo ao começo neste navegador', w: 460,
    corpo: '<p style="margin:0;font-size:13.5px">Apaga as campanhas criadas, as mudanças de status e orçamento, as negativas, as regras, as notas e as etapas mexidas no CRM de tráfego. Os conectores e os dados reais do painel não mudam.</p>',
    pe: cancelar() + btn('Restaurar', 'restaurarOk', { c: 'pri' }) });
  ACOES.restaurarOk = () => { restaurar(); G.modal = null; G.regraTeste = null; G.notaForm = null; G.tarefaForm = null; G.negForm = null; avisar('Demonstração restaurada.'); pintar(); };
  MUDANCAS.per = (v) => { G.per = v; gravarLS('gt-per', v); pintar(); };

  /* ---------------- eventos (uma vez, no nó raiz) */
  let tEntrada = 0, tNumero = 0;
  function guardarCampo(el) {
    const c = el.dataset.campo, k = el.dataset.k;
    const alvo = c === 'm' ? G.modal && G.modal.d : (G[c + 'Form'] = G[c + 'Form'] || {});
    if (alvo) alvo[k] = el.type === 'checkbox' ? el.checked : el.value;
  }
  function ligarEventos() {
    raiz.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-gt]');
      if (!el || !raiz.contains(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
      const dentro = ev.target.closest('input,select,textarea,label');
      if (dentro && dentro !== el && el.contains(dentro)) return;
      const fn = ACOES[el.dataset.gt];
      if (!fn) return;
      ev.preventDefault();
      try { fn(el.dataset.v, el.dataset.id, el, ev); } catch (e) { console.error('[gestao-trafego]', e); avisar('Não deu certo: ' + e.message); }
    });
    raiz.addEventListener('change', (ev) => {
      const el = ev.target;
      if (el.dataset.ch) { const fn = MUDANCAS[el.dataset.ch]; if (fn) try { fn(el.type === 'checkbox' ? el.checked : el.value, el.dataset.k, el); } catch (e) { console.error('[gestao-trafego]', e); avisar('Não deu certo: ' + e.message); } return; }
      if (el.dataset.campo) { guardarCampo(el); if (el.tagName === 'SELECT' || el.type === 'checkbox') pintar(); }
    });
    raiz.addEventListener('input', (ev) => {
      const el = ev.target;
      if (el.dataset.in) { const fn = ENTRADAS[el.dataset.in]; if (fn && fn(el.value)) { clearTimeout(tEntrada); tEntrada = setTimeout(pintar, 260); } return; }
      if (el.dataset.campo) { guardarCampo(el); if (el.type === 'number' && el.dataset.campo === 'm') { clearTimeout(tNumero); tNumero = setTimeout(pintar, 500); } }
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || !raiz.isConnected) return;
      if (G.modal) G.modal = null;
      else if (G.editOrc) G.editOrc = null;
      else if (G.gaveta) G.gaveta = null;
      else return;
      pintar();
    });
    raiz.addEventListener('keydown', (ev) => {
      const el = ev.target;
      if (ev.key === 'Enter' && el.classList.contains('gt-orcin')) { ev.preventDefault(); MUDANCAS.orc(el.value, el.dataset.k); return; }
      if ((ev.key === 'Enter' || ev.key === ' ') && el.dataset.gt && el.getAttribute('role') === 'button' && el.tagName !== 'BUTTON') { ev.preventDefault(); el.click(); }
    });
    /* arrastar cartões do CRM entre as colunas */
    raiz.addEventListener('dragstart', (ev) => {
      const c = ev.target.closest && ev.target.closest('[data-lead]');
      if (!c) return;
      ev.dataTransfer.setData('text/plain', c.dataset.lead);
      ev.dataTransfer.effectAllowed = 'move';
      c.classList.add('arr');
    });
    raiz.addEventListener('dragend', () => { raiz.querySelectorAll('.gt-lc.arr,.gt-col.alvo').forEach((x) => x.classList.remove('arr', 'alvo')); });
    raiz.addEventListener('dragover', (ev) => {
      const col = ev.target.closest && ev.target.closest('.gt-col[data-etapa]');
      if (!col) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'move';
      if (!col.classList.contains('alvo')) { raiz.querySelectorAll('.gt-col.alvo').forEach((x) => x.classList.remove('alvo')); col.classList.add('alvo'); }
    });
    raiz.addEventListener('dragleave', (ev) => { const col = ev.target.closest && ev.target.closest('.gt-col[data-etapa]'); if (col && !col.contains(ev.relatedTarget)) col.classList.remove('alvo'); });
    raiz.addEventListener('drop', (ev) => {
      const col = ev.target.closest && ev.target.closest('.gt-col[data-etapa]');
      if (!col) return;
      ev.preventDefault();
      const id = ev.dataTransfer.getData('text/plain');
      raiz.querySelectorAll('.gt-col.alvo').forEach((x) => x.classList.remove('alvo'));
      const L = leadPorId(id);
      if (L) pedirEtapa(L, col.dataset.etapa);
    });
  }

  /* ---------------- montar: a casca chama a cada pintura dela */
  let ligado = false;
  window.CLX_GT = {
    montar(el, opts) {
      opts = opts || {};
      if (typeof opts.toast === 'function') avisar = (m) => opts.toast(m);
      const aba = opts.aba || window.CLX_GT_ABA;
      if (aba && VIEWS[aba]) { G.aba = aba; window.CLX_GT_ABA = null; }
      if (raiz.parentNode !== el) { el.textContent = ''; el.appendChild(raiz); }
      if (!ligado) { ligarEventos(); ligado = true; }
      pintar();
    },
    aba: () => G.aba,
  };
})();
