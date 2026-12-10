/* Gestão de Tráfego (navegador) · menu próprio da V2 (#trafego). Pedido de 09/12/2026: conectores do Meta Ads e do Google Ads, um
   gerenciador de anúncios completo e um CRM de tráfego.
   Enquanto as contas não estão conectadas, o gerenciador, as palavras-chave, os públicos, os criativos, as regras, o CRM e os
   relatórios são DEMONSTRAÇÃO: os números saem de um gerador com semente fixa (02-sim.js), as mudanças ficam só neste navegador
   (localStorage) e nada vai para o servidor nem para os relatórios reais. Só a aba Conectores fala com o servidor.
   A casca chama CLX_GT.montar(espaço, {toast}); a tela vive num nó só, recolocado a cada pintura da casca.
   Arquivos (juntados em ordem por scripts/gerar-gestao-trafego.mjs): 00 base · 01 css · 02 dados · 03 gráficos · 04 visão geral ·
   05 gerenciador · 06 gaveta, criação e prévias · 07 palavras, públicos e criativos · 08 recomendações e regras · 09 CRM ·
   10 relatórios e conectores · 99 eventos e montar.
   Nada de \u nas strings (o editor converte): caracteres especiais vêm de String.fromCharCode. */
(() => {
  if (window.CLX_GT) return;
  const API = '/painel/gestao-trafego/';
  const LS = 'clx-gt-v1';
  const NL = String.fromCharCode(10);
  const BOM = String.fromCharCode(0xfeff);
  const MARCAS = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');
  const semAcento = (t) => String(t == null ? '' : t).normalize('NFD').replace(MARCAS, '').toLowerCase();
  const raiz = document.createElement('div');
  raiz.className = 'gt';
  let avisar = () => {};

  /* ------------------------------------------------------------------ números e textos */
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const F0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const F1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const F2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ok = (v) => v != null && isFinite(v);
  const n0 = (v) => (ok(v) ? F0.format(v) : '–');
  const n1 = (v) => (ok(v) ? F1.format(v) : '–');
  const rs = (v) => (ok(v) ? (v < 0 ? '-' : '') + 'R$ ' + (Math.abs(v) >= 1000 ? F0.format(Math.abs(v)) : F2.format(Math.abs(v))) : '–');
  const rs0 = (v) => (ok(v) ? (v < 0 ? '-' : '') + 'R$ ' + F0.format(Math.abs(v)) : '–');
  const pc = (v) => (ok(v) ? F1.format(v) + '%' : '–');
  const xr = (v) => (ok(v) ? F1.format(v) + 'x' : '–');
  const curto = (v) => (!ok(v) ? '–' : Math.abs(v) >= 1e6 ? F1.format(v / 1e6) + ' mi' : Math.abs(v) >= 1e4 ? F1.format(v / 1e3) + ' mil' : F0.format(v));
  const div = (a, b) => (b ? a / b : null);
  const por100 = (a, b) => (b ? (a / b) * 100 : null);
  const soma = (arr, f) => arr.reduce((t, x) => t + (f ? f(x) : x), 0);
  const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
  const plural = (n, s, p) => n0(n) + ' ' + (n === 1 ? s : p);
  const iniciais = (nome) => String(nome || '?').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  /* ------------------------------------------------------------------ datas (fuso de Belém) */
  const FMT_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' });
  const FMT_HM = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const hojeISO = () => FMT_DIA.format(new Date());
  const diaDe = (ms) => FMT_DIA.format(new Date(ms));
  const horaDe = (ms) => FMT_HM.format(new Date(ms));
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const difDias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const dmy = (iso) => dm(iso) + '/' + iso.slice(0, 4);
  const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dsem = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
  const inicioDia = (iso) => Date.parse(iso + 'T00:00:00-03:00');
  const fracHoje = () => { const [h, m] = horaDe(Date.now()).split(':').map(Number); return Math.max(0.03, (h * 60 + m) / 1440); };
  const quando = (ms) => { const d = diaDe(ms); const h = hojeISO(); return (d === h ? 'hoje' : d === somaDias(h, -1) ? 'ontem' : dm(d)) + ' às ' + horaDe(ms); };
  function ha(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'agora';
    if (m < 60) return 'há ' + m + ' min';
    const hh = Math.round(m / 60);
    if (hh < 24) return 'há ' + hh + ' h';
    const d = Math.round(hh / 24);
    return 'há ' + d + (d === 1 ? ' dia' : ' dias');
  }
  const PERIODOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', 'Últimos 7 dias'], ['14', 'Últimos 14 dias'], ['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['passado', 'Mês passado'], ['90', 'Últimos 90 dias']];
  function janela(per) {
    const h = hojeISO();
    if (per === 'hoje') return [h, h];
    if (per === 'ontem') { const o = somaDias(h, -1); return [o, o]; }
    if (per === 'mes') return [h.slice(0, 8) + '01', h];
    if (per === 'passado') { const fim = somaDias(h.slice(0, 8) + '01', -1); return [fim.slice(0, 8) + '01', fim]; }
    const n = Number(per) || 30;
    return [somaDias(h, -(n - 1)), h];
  }
  const anterior = (de, ate) => { const n = difDias(de, ate) + 1; return [somaDias(de, -n), somaDias(de, -1)]; };
  const textoPer = (de, ate) => (de === ate ? dmy(de) : dm(de) + ' a ' + dmy(ate));

  /* ------------------------------------------------------------------ ícones */
  const ICO = {
    visao: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
    gerenciador: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
    palavras: 'M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM15 15l6 6',
    publicos: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7.5M18 15c2.3.6 4 2.6 4 6',
    criativos: 'M4 5h16v14H4zM8 14l3-3 3 3 2-2 4 4M9 9h.01',
    regras: 'M13 3L5 14h6l-1 7 8-11h-6z',
    crm: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
    relatorios: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7M9 9h3',
    conectores: 'M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5',
    mais: 'M12 5v14M5 12h14', busca: 'M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM15 15l6 6', baixar: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    copiar: 'M9 9h11v11H9zM5 15H4V4h11v1', editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', pausar: 'M8 5v14M16 5v14', play: 'M7 5l12 7-12 7z',
    duplicar: 'M8 8h12v12H8zM4 16V4h12', fechar: 'M6 6l12 12M18 6L6 18', seta: 'M5 12h14M13 6l6 6-6 6', voltar: 'M19 12H5M11 6l-6 6 6 6',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', alerta: 'M12 4l9 16H3zM12 10v4M12 17h.01', okk: 'M5 12l5 5 9-11',
    estrela: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', foguete: 'M5 15c-1 1-1.5 4-1.5 4s3-.5 4-1.5M9 15l-3-3c2-6 7-9 13-9 0 6-3 11-9 13zM15 9h.01',
    relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', tel: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
    chat: 'M4 5h16v11H9l-5 4z', calendario: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4', dinheiro: 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4',
    olho: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
    sino: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4', grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2', colunas: 'M4 4h5v16H4zM10 4h4v16h-4zM15 4h5v16h-5z',
    filtro: 'M4 5h16l-6 8v6l-4-2v-4z', lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', alvo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
    teste: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3', robo: 'M5 9h14v10H5zM12 9V5M9 14h.01M15 14h.01M3 13v3M21 13v3',
    whats: 'M4 20l1.4-4A8 8 0 1 1 9 19.5zM9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 1a5 5 0 0 1-3-3l1-1-1-2z', sair: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  };
  const ico = (k, s) => '<svg class="gt-ic" width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (ICO[k] || ICO.info) + '"/></svg>';
  const LOGO = {
    meta: '<svg class="gt-logo" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0866FF"/><path d="M5.2 14.6c0-3.6 1.6-6.4 3.5-6.4 2.5 0 3.4 3.8 5.3 6.6.9 1.3 1.7 1.9 2.5 1.9 1.3 0 1.9-1.3 1.9-3 0-2.9-1.4-5.4-3.3-5.4-1.5 0-2.6 1.4-3.5 3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
    google: '<svg class="gt-logo" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#fff" stroke="#e3e3ea"/><path fill="#4285F4" d="M19.6 12.2c0-.6-.1-1.1-.2-1.6H12v3h4.3a3.7 3.7 0 0 1-1.6 2.4v2h2.6c1.5-1.4 2.3-3.4 2.3-5.8z"/><path fill="#34A853" d="M12 20c2.2 0 4-.7 5.3-1.9l-2.6-2c-.7.5-1.6.8-2.7.8-2.1 0-3.9-1.4-4.5-3.3H4.8v2.1A8 8 0 0 0 12 20z"/><path fill="#FBBC05" d="M7.5 13.6a4.8 4.8 0 0 1 0-3.2V8.3H4.8a8 8 0 0 0 0 7.4z"/><path fill="#EA4335" d="M12 7.2c1.2 0 2.2.4 3 1.2l2.3-2.3A8 8 0 0 0 4.8 8.3l2.7 2.1c.6-1.9 2.4-3.2 4.5-3.2z"/></svg>',
  };
  const NOME_PLAT = { meta: 'Meta Ads', google: 'Google Ads' };

  /* ------------------------------------------------------------------ estado da tela */
  const ABAS = [['visao', 'Visão geral', 'visao'], ['gerenciador', 'Gerenciador de anúncios', 'gerenciador'], ['palavras', 'Palavras-chave', 'palavras'], ['publicos', 'Públicos', 'publicos'], ['criativos', 'Criativos', 'criativos'], ['regras', 'Regras e recomendações', 'regras'], ['crm', 'CRM de tráfego', 'crm'], ['relatorios', 'Relatórios', 'relatorios'], ['conectores', 'Conectores', 'conectores']];
  const lerLS = (k, padrao) => { try { const v = localStorage.getItem(k); return v == null ? padrao : v; } catch (e) { return padrao; } };
  const gravarLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem espaço: segue */ } };
  const G = {
    aba: 'visao', per: lerLS('gt-per', '30'), comparar: lerLS('gt-comparar', 'sim') === 'sim', plat: lerLS('gt-plat', 'todas'),
    nivel: 'campanhas', sel: { campanhas: {}, conjuntos: {}, anuncios: {} }, status: 'todas', colunas: lerLS('gt-colunas', 'desempenho'), detalhe: 'nenhum',
    busca: '', ord: { col: 'g', dir: -1 }, grafico: lerLS('gt-graf', 'nao') === 'sim', metricaGraf: 'g', editOrc: null,
    metrica: 'g', gaveta: null, modal: null, palAba: 'palavras', ordPal: { col: 'g', dir: -1 }, ordCri: 'ag',
    crmVer: lerLS('gt-crm-ver', 'kanban'), crmBusca: '', crmCamp: '', crmResp: '', crmMais: {}, modelo: 'ultimo', ordLead: { col: 't', dir: -1 },
    relMet: 'g', con: null, conErro: '', conLendo: false, conTeste: {}, conImport: {}, conPer: '30', ocupado: '',
  };

  /* ------------------------------------------------------------------ mudanças da demonstração (só neste navegador) */
  const O0 = () => ({ v: 1, status: {}, orc: {}, novas: [], edits: {}, hist: [], negativas: [], kwStatus: {}, regras: null, regrasLog: [], dispensadas: {}, leads: {}, tarefas: [], publicos: [], teto: 18000, colsCustom: null });
  let O = O0();
  try { const x = JSON.parse(lerLS(LS, 'null')); if (x && x.v === 1) O = Object.assign(O0(), x); } catch (e) { /* começa do zero */ }
  let gravarT = 0;
  function gravar() {
    clearTimeout(gravarT);
    gravarT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(O)); } catch (e) { avisar('Não consegui guardar a mudança neste navegador (memória cheia).'); } }, 120);
  }
  function registrar(item, campo, de, para, por) {
    O.hist.unshift({ em: Date.now(), item: item.id, nome: item.nome, tipo: item.tipo, campo, de, para, por: por || 'Você' });
    O.hist = O.hist.slice(0, 400);
    gravar();
  }
  function restaurar() { O = O0(); try { localStorage.removeItem(LS); } catch (e) { /* segue */ } G.gaveta = null; G.modal = null; G.sel = { campanhas: {}, conjuntos: {}, anuncios: {} }; DADOS = null; garantirDados(); }

  /* ------------------------------------------------------------------ servidor (só conectores) */
  async function api(metodo, caminho, corpo) {
    let r;
    try { r = await fetch(API + caminho, { method: metodo, credentials: 'same-origin', cache: 'no-store', headers: corpo ? { 'content-type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined }); }
    catch (e) { throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Sua sessão expirou. Entre de novo no painel.');
    if (r.status === 403) throw new Error(j.mensagem || 'Seu usuário não tem acesso a isso.');
    if (!r.ok) throw new Error(j.mensagem || 'Não deu certo (erro ' + r.status + ').');
    return j;
  }

  /* ------------------------------------------------------------------ peças de tela */
  const ACOES = {}, ENTRADAS = {}, MUDANCAS = {};
  const at = (acao, v, id) => ' data-gt="' + acao + '"' + (v != null ? ' data-v="' + esc(v) + '"' : '') + (id != null ? ' data-id="' + esc(id) + '"' : '');
  const btn = (txt, acao, o) => { o = o || {}; return '<button type="button" class="gt-btn' + (o.c ? ' ' + o.c : '') + '"' + at(acao, o.v, o.id) + (o.dis ? ' disabled' : '') + (o.tit ? ' title="' + esc(o.tit) + '"' : '') + (o.aria ? ' aria-label="' + esc(o.aria) + '"' : '') + '>' + (o.ico ? ico(o.ico, o.s || 15) : '') + (txt ? '<span>' + txt + '</span>' : '') + '</button>'; };
  const seg = (rot, opcoes, atual, acao) => '<div class="gt-seg" role="group" aria-label="' + esc(rot) + '">' + opcoes.map((x) => '<button type="button"' + at(acao, x[0]) + ' aria-pressed="' + (String(atual) === String(x[0]) ? 'true' : 'false') + '">' + x[1] + '</button>').join('') + '</div>';
  const sel = (rot, opcoes, atual, ch, k) => '<label class="gt-selw"><span class="gt-vh">' + esc(rot) + '</span><select class="gt-sel" data-ch="' + ch + '"' + (k ? ' data-k="' + k + '"' : '') + ' aria-label="' + esc(rot) + '">' + opcoes.map((x) => '<option value="' + esc(x[0]) + '"' + (String(atual) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>';
  const pill = (txt, tom, tit) => '<span class="gt-pill ' + (tom || 'mut') + '"' + (tit ? ' title="' + esc(tit) + '"' : '') + '>' + txt + '</span>';
  const vazio = (titulo, texto, extra) => '<div class="gt-vazio">' + ico('info', 22) + '<b>' + titulo + '</b>' + (texto ? '<p>' + texto + '</p>' : '') + (extra || '') + '</div>';
  const plat = (p, s) => '<span class="gt-plat" title="' + NOME_PLAT[p] + '" style="--s:' + (s || 16) + 'px">' + LOGO[p] + '</span>';
  /* variação contra o período anterior: bom = 1 (subir é bom), -1 (descer é bom), 0 (neutro) */
  function delta(atual, ant, bom, pp) {
    if (!G.comparar || !ok(atual) || !ok(ant)) return '';
    let dif, txt;
    if (pp) { dif = atual - ant; if (Math.abs(dif) < 0.05) return '<span class="gt-d n">=</span>'; txt = F1.format(Math.abs(dif)) + ' p.p.'; }
    else { if (!ant) return atual ? '<span class="gt-d n">novo</span>' : ''; dif = ((atual - ant) / Math.abs(ant)) * 100; if (Math.abs(dif) < 0.5) return '<span class="gt-d n">=</span>'; txt = (Math.abs(dif) > 999 ? '999+' : F0.format(Math.abs(dif))) + '%'; }
    const tom = !bom ? 'n' : (dif > 0) === bom > 0 ? 'b' : 'r';
    return '<span class="gt-d ' + tom + '">' + (dif > 0 ? '▲' : '▼') + ' ' + txt + '</span>';
  }

  /* gráficos (Chart.js da casca) criados depois que o HTML entra na tela */
  let GRAF = [], AGENDA = [], seqGraf = 0;
  function noGrafico(altura, fn, aria) { const id = 'gtcv' + ++seqGraf; AGENDA.push(() => { const c = document.getElementById(id); if (c) return fn(c); return null; }); return '<div class="gt-cvw" style="height:' + altura + 'px"><canvas id="' + id + '" role="img" aria-label="' + esc(aria || 'Gráfico') + '"></canvas></div>'; }
