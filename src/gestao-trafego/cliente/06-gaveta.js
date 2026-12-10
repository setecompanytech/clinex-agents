  /* ------------------------------------------------------------------ gaveta de detalhes, prévias, janelas e criação de campanha */
  const dd = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
  const leadsDe = (de, ate, filtro) => { const a = inicioDia(de), b = inicioDia(ate) + DIA; return garantirDados().leads.filter((L) => L.t >= a && L.t < b && filtro(L)); };
  const tipoNome = (x) => (x.tipo === 'campanha' ? 'Campanha' : x.tipo === 'conjunto' ? (x.p === 'meta' ? 'Conjunto de anúncios' : x.kws.length ? 'Grupo de anúncios' : 'Grupo de recursos') : 'Anúncio') + ' · ' + NOME_PLAT[x.p];
  const corEtapa = (k) => (ETAPAS.find((e) => e[0] === k) || ETAPAS[0])[2];
  const pillEtapa = (L) => '<span class="gt-pill" style="background:color-mix(in srgb,' + corEtapa(L.etapa) + ' 16%,transparent);color:' + corEtapa(L.etapa) + '">' + NOME_ETAPA[L.etapa] + '</span>';
  const ehVideo = (f) => f === 'video' || f === 'reels' || f === 'youtube';
  const CORES_ARTE = [['#e11d48', '#7c1d4a'], ['#0b3d91', '#2f80ed'], ['#11998e', '#38ef7d'], ['#8e2de2', '#e94584'], ['#f7971e', '#ffd200'], ['#355c7d', '#6c5b7b']];
  const gradiente = (cor) => 'background:linear-gradient(135deg,' + cor[0] + ',' + cor[1] + ')';

  /* prévia como o paciente vê: feed e stories (Meta) ou resultado de pesquisa (Google) */
  function prevAnuncio(ad) {
    if (ad.f === 'pesquisa') {
      return '<div class="gt-gs" aria-label="Prévia na pesquisa do Google"><div class="u"><i>CX</i><div><b>Clinex</b><span>' + SITE + (ad.caminho ? ' › ' + esc(ad.caminho) : '') + '</span></div></div><small style="font-weight:700">Patrocinado</small>' +
        '<h4>' + esc(ad.tits.slice(0, 3).join(' | ')) + '</h4><p>' + esc(ad.descs.slice(0, 2).join(' ')) + '</p><div class="sl"><span>Agende pelo WhatsApp</span><span>Especialidades</span><span>Exames</span></div></div>';
    }
    const arte = '<div class="gt-arte" style="' + gradiente(ad.cor) + '">' + (ehVideo(ad.f) ? '<i class="play"></i>' : '') + (ad.f === 'carrossel' ? '<i class="car" style="font-style:normal">1/4</i>' : '') + '<b>' + esc(ad.arte || ad.tit) + '</b></div>';
    const feed = '<div class="gt-ig" aria-label="Prévia no feed"><div class="gt-ig-h"><i>CX</i><div><b>clinexbelem</b><small>Patrocinado</small></div></div>' + arte +
      '<div class="gt-ig-cta"><span>' + esc(ad.cta) + '</span>' + ico('seta', 15) + '</div><div class="gt-ig-tx"><b>clinexbelem</b>' + esc(ad.txt) + '</div></div>';
    const story = '<div class="gt-st" style="' + gradiente(ad.cor) + '" aria-label="Prévia nos stories"><div class="bar"></div><b>' + esc(ad.arte || ad.tit) + '</b><span>' + esc(ad.cta) + '</span></div>';
    return '<div class="gt-prevs">' + feed + (ad.p === 'meta' ? story : '') + '</div>';
  }

  function acoesItem(x) {
    const on = chave(x), fim = encerrada(x);
    let h = btn(on ? 'Pausar' : 'Ativar', 'ligar', { id: x.id, c: 'sm', ico: on ? 'pausar' : 'play', dis: fim });
    if (x.tipo === 'campanha') h += btn('Orçamento', 'orcModal', { id: x.id, c: 'sm', ico: 'dinheiro', dis: fim }) + btn('Duplicar', 'duplicar', { id: x.id, c: 'sm', ico: 'duplicar' });
    h += btn('Renomear', 'renomear', { id: x.id, c: 'sm', ico: 'editar' });
    if (x.tipo !== 'anuncio') h += btn(x.tipo === 'campanha' ? 'Ver conjuntos' : 'Ver anúncios', 'descer', { id: x.id, c: 'sm', ico: 'seta' });
    return h;
  }
  function filhosHtml(x, de, ate) {
    const filhos = x.tipo === 'campanha' ? x.conj : x.tipo === 'conjunto' ? x.ads : [];
    if (!filhos.length) return '';
    return '<section class="gt-card"><h3 style="margin-bottom:10px">' + (x.tipo === 'campanha' ? (x.p === 'meta' ? 'Conjuntos de anúncios' : 'Grupos') : 'Anúncios') + '</h3><div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Nome</th><th class="e">Veiculação</th><th>Valor usado</th><th>Leads</th><th>Agend.</th><th>Custo/agend.</th></tr></thead><tbody>' +
      filhos.map((f) => { const t = somar(adsDe([f]), de, ate); return '<tr><td class="e nm"><div class="gt-nm"><button type="button" class="gt-tg" aria-pressed="' + chave(f) + '"' + at('ligar', null, f.id) + ' aria-label="' + (chave(f) ? 'Pausar ' : 'Ativar ') + esc(f.nome) + '"' + (encerrada(f) ? ' disabled' : '') + '></button><button type="button" class="gt-nmb"' + at('abrir', null, f.id) + '>' + esc(f.nome) + '</button></div></td><td class="e">' + veicHtml(veiculacao(f)) + '</td><td>' + rs(t.g) + '</td><td>' + n0(t.cv) + '</td><td>' + n0(t.ag) + '</td><td>' + rs(t.cpa) + '</td></tr>'; }).join('') +
      '</tbody></table></div></section>';
  }
  function gavResumo(x, de, ate) {
    const ads = adsDe([x]), t = somar(ads, de, ate), pa = periodoAnt(), a = G.comparar ? somar(ads, pa[0], pa[1]) : null;
    let h = '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' + veicHtml(veiculacao(x)) + '<span class="gt-esp"></span>' + acoesItem(x) + '</div>';
    if (x.tipo === 'anuncio' && reprovadoEm(x, Date.now())) h += '<div class="gt-alerta err">' + ico('alerta', 16) + '<p><b>Reprovado pelo ' + NOME_PLAT[x.p] + '</b>' + esc(x.rep) + '</p>' + btn('Corrigir e reenviar', 'corrigir', { id: x.id, c: 'sm' }) + '</div>';
    if (x.tipo === 'conjunto') { const ap = aprendizado(x); if (ap) h += '<div class="gt-alerta ' + (ap.tom === 'warn' ? '' : 'info') + '">' + ico('info', 16) + '<p><b>' + ap.t + '</b>' + esc(ap.sub) + '. O Meta precisa de cerca de 50 resultados em 7 dias para estabilizar a entrega; evite mexer no orçamento mais de 20% de uma vez.</p></div>'; }
    if (x.tipo === 'campanha' && perdaOrc(x) > 0.1) h += '<div class="gt-alerta">' + ico('alerta', 16) + '<p><b>Limitada pelo orçamento</b>A campanha aparece em ' + pc(parcelaImpr(x) * 100) + ' das buscas em que poderia aparecer e perde ' + pc(perdaOrc(x) * 100) + ' por falta de orçamento.</p>' + btn('Ajustar', 'orcModal', { id: x.id, c: 'sm' }) + '</div>';
    h += '<div class="gt-mini" style="grid-template-columns:repeat(4,minmax(0,1fr))">' + ['g', 'cv', 'cpl', 'ag', 'cpa', 'pg', 'rc', 'roas'].map((k) => '<div><span>' + M[k].r + '</span><b>' + M[k].f(t[k]) + '</b> ' + (a ? delta(t[k], a[k], M[k].b, M[k].pp) : '') + '</div>').join('') + '</div>';
    const s = serie(ads, de, ate);
    h += '<section class="gt-card"><div class="gt-ch"><div><h3>Leads e agendamentos por dia</h3><p>' + textoPer(de, ate) + '</p></div></div>' +
      noGrafico(190, (cv) => grafSerie(cv, s.map((d) => dm(d.dia)), [{ rot: 'Leads', dados: s.map((d) => d.cv), cor: corVar('--rec', 0.45) }, { rot: 'Agendamentos', dados: s.map((d) => d.ag), cor: corVar('--ok') }], n0, 'bar'), 'Leads e agendamentos por dia') +
      legenda([['Leads', 'var(--rec)', true], ['Agendamentos', 'var(--ok)']]) + '</section>';
    h += '<section class="gt-card"><h3 style="margin-bottom:10px">Funil</h3>' + funil(t) + '</section>' + filhosHtml(x, de, ate);
    return h;
  }
  const LANCES = {
    meta: ['Maior volume', 'Meta de custo por resultado: R$ 12,00', 'Meta de custo por resultado: R$ 20,00', 'Limite de lance: R$ 8,00', 'Maior alcance'],
    google: ['Maximizar conversões', 'CPA desejado: R$ 25,00', 'CPA desejado: R$ 40,00', 'Maximizar cliques', 'Parcela de impressões desejada: topo da página, 95%', 'CPV máximo: R$ 0,08'],
  };
  function gavConfig(c) {
    const ops = LANCES[c.p].includes(c.lance) ? LANCES[c.p] : [c.lance].concat(LANCES[c.p]);
    let h = '<dl class="gt-dl">' + dd('Plataforma', NOME_PLAT[c.p]) + dd('Objetivo', esc(OBJ[c.obj].rot)) + dd('Especialidade', esc(c.esp)) +
      dd('Orçamento diário', rs(orcDe(c)) + ' ' + btn('Editar', 'orcModal', { id: c.id, c: 'sm', dis: encerrada(c) })) +
      dd('Estratégia de lance', sel('Estratégia de lance', ops.map((x) => [x, x]), c.lance, 'lance', c.id)) +
      dd('Início', dmy(diaDe(c.iniMs))) + dd('Término', c.fimMs ? dmy(diaDe(c.fimMs)) : 'Sem data de término') +
      dd('Ticket médio esperado', rs(c.ticket * c.extra)) +
      dd('Destino', c.obj === 'cadastros' ? 'Formulário instantâneo (o lead cai no CRM de tráfego)' : c.obj === 'pesquisa' ? 'Site ' + SITE + ', WhatsApp e ligação' : c.obj === 'alcance' ? 'Perfil da Clinex e WhatsApp' : 'WhatsApp da Clinex (a Amanda atende)') +
      dd('Rastreamento', 'Etiqueta ADS no WhatsApp e link /c/CÓDIGO por campanha') + '</dl>';
    if (c.obj === 'pesquisa' && perdaOrc(c) != null) {
      const pi = parcelaImpr(c), po = perdaOrc(c), rk = c.e.isR || 0;
      h += '<section class="gt-card"><h3>Parcela de impressões</h3><p class="gt-dica">De cada 100 buscas em que o anúncio poderia aparecer.</p>' +
        hb('Apareceu', pi * 100, 100, pc(pi * 100), 'var(--ok)') + hb('Perdeu por orçamento', po * 100, 100, pc(po * 100), 'var(--warn)') + hb('Perdeu por classificação', rk * 100, 100, pc(rk * 100), 'var(--acc)') +
        '<p class="gt-dica">Perda por classificação cai com índice de qualidade melhor (anúncio e página mais relevantes) ou lance maior.</p></section>';
    }
    return h;
  }
  function distribuicao(leads) {
    if (!leads.length) return vazio('Sem leads no período', 'A distribuição aparece quando chegarem leads.');
    const fx = FAIXAS.map((f, i) => ({ r: f[0], n: leads.filter((L) => L.faixa === i).length, a: leads.filter((L) => L.faixa === i && L.vaiAg).length }));
    const mx = Math.max(1, ...fx.map((x) => x.n));
    const fe = leads.filter((L) => L.gen === 'F').length;
    return '<div class="gt-g gt-g2" style="margin:0"><div><h3 style="font-size:14px;margin:0 0 8px">Idade</h3>' + fx.map((x) => hb(x.r, x.n, mx, n0(x.n), 'var(--rec)', pc(por100(x.a, x.n)) + ' agend.')).join('') + '</div>' +
      '<div><h3 style="font-size:14px;margin:0 0 8px">Gênero</h3>' + hb('Mulheres', fe, leads.length, pc(por100(fe, leads.length)), 'var(--rec)') + hb('Homens', leads.length - fe, leads.length, pc(por100(leads.length - fe, leads.length)), 'var(--rec)') + '</div></div>';
  }
  function gavPublico(cj, de, ate) {
    let h = '<dl class="gt-dl">';
    if (cj.p === 'meta') {
      h += dd('Idade', cj.idades[0] + ' a ' + cj.idades[1] + ' anos') + dd('Gênero', cj.gen === 'M' ? 'Homens' : cj.gen === 'F' ? 'Mulheres' : 'Todos') +
        dd('Localização', 'Belém, Ananindeua e Marituba (raio de 15 km da clínica)') + dd('Tamanho estimado', cj.A ? n0(cj.A * 0.85) + ' a ' + n0(cj.A * 1.15) + ' pessoas' : '–') +
        dd('Posicionamentos', /Advantage/.test(cj.nome) ? 'Advantage+ (o Meta escolhe)' : 'Feed, Stories e Reels do Instagram e do Facebook');
    } else if (cj.kws.length) {
      h += dd('Rede', 'Pesquisa Google') + dd('Palavras-chave', cj.kws.map((k) => '<span class="gt-kw">' + esc(k.nome) + '</span>' + (chave(k) ? '' : ' <span class="gt-z">(pausada)</span>')).join(', ')) + dd('Local', 'Belém e região metropolitana');
    } else h += dd('Sinais de público', 'Pacientes da Clinex, buscas por especialistas e exames em Belém') + dd('Canais', 'Pesquisa, YouTube, Display, Discover, Gmail e Maps');
    h += '</dl><section class="gt-card"><h3 style="margin-bottom:10px">Quem virou lead</h3>' + distribuicao(leadsDe(de, ate, (L) => L.cj === cj)) + '</section>';
    return h;
  }
  function gavPrevia(ad) {
    let h = '';
    if (reprovadoEm(ad, Date.now())) h += '<div class="gt-alerta err">' + ico('alerta', 16) + '<p><b>Reprovado</b>' + esc(ad.rep) + '</p>' + btn('Corrigir e reenviar', 'corrigir', { id: ad.id, c: 'sm' }) + '</div>';
    h += prevAnuncio(ad) + '<dl class="gt-dl">' + dd('Formato', esc(FORMATO[ad.f] || ad.f)) +
      (ad.f === 'pesquisa' ? dd('Títulos', ad.tits.map(esc).join('<br>')) + dd('Descrições', ad.descs.map(esc).join('<br>')) + dd('Força do anúncio', esc(ad.forca)) : dd('Título', esc(ad.tit)) + dd('Texto principal', esc(ad.txt)) + dd('Botão', esc(ad.cta))) +
      dd('No ar desde', dmy(diaDe(ad.iniMs))) + '</dl>';
    return h;
  }
  function tabelaLeads(ls, limite) {
    if (!ls.length) return vazio('Nenhum lead no período', 'Mude o período no topo da tela.');
    return '<div class="gt-tw" style="max-height:none"><table class="gt-t"><thead><tr><th class="e">Lead</th><th class="e">Chegou</th><th class="e">Etapa</th><th class="e">Responsável</th><th>Valor</th></tr></thead><tbody>' +
      ls.slice(0, limite || 60).map((L) => '<tr><td class="e"><button type="button" class="gt-nmb"' + at('lead', null, L.id) + '>' + esc(L.nome) + '</button><small class="gt-z">' + L.cod + ' · ' + esc(L.origem) + '</small></td><td class="e">' + quando(L.t) + '</td><td class="e">' + pillEtapa(L) + '</td><td class="e">' + esc(L.ia && L.etapa === 'novo' ? IA_NOME : L.resp) + '</td><td>' + (L.etapa === 'pagou' ? rs(L.valor) : '<span class="gt-z">' + rs(L.valor) + '</span>') + '</td></tr>').join('') +
      '</tbody></table></div>' + (ls.length > (limite || 60) ? '<p class="gt-dica">Mostrando ' + (limite || 60) + ' de ' + n0(ls.length) + '. O CRM de tráfego tem a lista completa.</p>' : '');
  }
  function gavHist(x) {
    const H = historico(x);
    if (!H.length) return vazio('Sem alterações registradas', 'Mudanças de status, orçamento e revisões aparecem aqui.');
    return '<ul class="gt-tl">' + H.slice(0, 80).map((e) => {
      const k = e.campo === 'Revisão' ? 'err' : e.campo === 'Criação' ? 'ok' : '';
      const ic = e.campo === 'Status' ? 'pausar' : /^Orçamento/.test(e.campo) ? 'dinheiro' : e.campo === 'Criação' ? 'okk' : e.campo === 'Revisão' ? 'alerta' : 'editar';
      return '<li class="' + k + '"><i>' + ico(ic, 13) + '</i><div><b>' + esc(e.campo) + (e.de || e.para ? ': ' + (e.de ? esc(e.de) + ' → ' : '') + esc(e.para || '') : '') + '</b><small>' + quando(e.em) + ' · ' + esc(e.por || '') + (e.nome && e.item !== x.id ? ' · ' + esc(e.nome) : '') + '</small>' + (e.obs ? '<div class="gt-nota" style="margin-top:6px">' + esc(e.obs) + '</div>' : '') + '</div></li>';
    }).join('') + '</ul>';
  }
  function abasDe(x) {
    if (x.tipo === 'campanha') return [['resumo', 'Resumo'], ['config', 'Configuração'], ['leads', 'Leads'], ['hist', 'Histórico']];
    if (x.tipo === 'conjunto') return [['resumo', 'Resumo'], ['publico', x.p === 'meta' ? 'Público' : 'Segmentação'], ['leads', 'Leads'], ['hist', 'Histórico']];
    return [['resumo', 'Resumo'], ['previa', 'Prévia e textos'], ['leads', 'Leads'], ['hist', 'Histórico']];
  }
  function gavetaHtml() {
    const g = G.gaveta;
    if (!g) return '';
    if (g.lead) return gavetaLead(g);
    const x = POR[g.id];
    if (!x || x.tipo === 'palavra') { G.gaveta = null; return ''; }
    const abas = abasDe(x), aba = abas.some((a) => a[0] === g.aba) ? g.aba : 'resumo';
    const [de, ate] = periodo();
    const corpo = aba === 'config' ? gavConfig(x) : aba === 'publico' ? gavPublico(x, de, ate) : aba === 'previa' ? gavPrevia(x) : aba === 'hist' ? gavHist(x)
      : aba === 'leads' ? tabelaLeads(leadsDe(de, ate, (L) => (x.tipo === 'campanha' ? L.c === x : x.tipo === 'conjunto' ? L.cj === x : L.ad === x))) : gavResumo(x, de, ate);
    const caminho = x.tipo === 'campanha' ? OBJ[x.obj].rot : x.tipo === 'conjunto' ? x.camp.nome : x.camp.nome + ' › ' + x.conj.nome;
    return '<div class="gt-mask"' + at('fechar') + '></div><aside class="gt-gav" role="dialog" aria-modal="true" aria-label="' + esc(x.nome) + '">' +
      '<div class="gt-gav-h">' + plat(x.p, 34) + '<div><p>' + tipoNome(x) + '</p><h2>' + esc(x.nome) + '</h2><p>' + esc(caminho) + ' · ' + textoPer(de, ate) + '</p></div><button type="button" class="gt-x"' + at('fechar') + ' aria-label="Fechar">' + ico('fechar') + '</button></div>' +
      '<div class="gt-gav-t"><div class="gt-tabs" role="tablist">' + abas.map((a) => '<button type="button" role="tab" class="gt-tab" aria-selected="' + (a[0] === aba) + '"' + at('gavAba', a[0]) + '>' + a[1] + '</button>').join('') + '</div></div>' +
      '<div class="gt-gav-b">' + corpo + '</div></aside>';
  }

  /* ---------------- janelas (modal) */
  const MODAIS = {};
  const campo = (rot, dentro, dica) => '<label class="gt-f"><span>' + rot + '</span>' + dentro + (dica ? '<small class="gt-z">' + dica + '</small>' : '') + '</label>';
  const entrada = (k, v, o) => { o = o || {}; return '<input class="gt-in" type="' + (o.tipo || 'text') + '" data-campo="' + (o.c || 'm') + '" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (o.min != null ? ' min="' + o.min + '"' : '') + (o.max != null ? ' max="' + o.max + '"' : '') + (o.step ? ' step="' + o.step + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.ml ? ' maxlength="' + o.ml + '"' : '') + '>'; };
  const area = (k, v, o) => { o = o || {}; return '<textarea class="gt-in" data-campo="' + (o.c || 'm') + '" data-k="' + k + '"' + (o.ml ? ' maxlength="' + o.ml + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.linhas ? ' rows="' + o.linhas + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  const escolha = (k, opcoes, atual, c) => '<select class="gt-sel" data-campo="' + (c || 'm') + '" data-k="' + k + '">' + opcoes.map((x) => '<option value="' + esc(x[0]) + '"' + (String(atual) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select>';
  function modalHtml() {
    const m = G.modal;
    if (!m || !MODAIS[m.tipo]) return '';
    const r = MODAIS[m.tipo](m);
    if (!r) return '';
    return '<div class="gt-mask" style="z-index:61"' + at('fecharModal') + '></div><div class="gt-modal" role="dialog" aria-modal="true" aria-label="' + esc(r.tit) + '" style="--w:' + (r.w || 560) + 'px">' +
      '<div class="gt-modal-h"><div><h2>' + r.tit + '</h2>' + (r.sub ? '<p>' + r.sub + '</p>' : '') + '</div><button type="button" class="gt-x"' + at('fecharModal') + ' aria-label="Fechar">' + ico('fechar') + '</button></div>' +
      '<div class="gt-modal-b">' + r.corpo + '</div><div class="gt-modal-f">' + r.pe + '</div></div>';
  }
  const cancelar = () => btn('Cancelar', 'fecharModal', { c: 'ghost' });
  MODAIS.teto = (m) => ({ tit: 'Teto mensal de investimento', sub: 'Soma do Meta Ads e do Google Ads. A visão geral avisa quando o ritmo passa dele.', w: 460,
    corpo: campo('Teto do mês (R$)', entrada('v', m.d.v, { tipo: 'number', min: 0, step: 100 })), pe: cancelar() + btn('Salvar', 'salvarTeto', { c: 'pri' }) });
  MODAIS.orc = (m) => {
    const c = POR[m.id];
    if (!c) return null;
    const atual = orcDe(c), v = Number(m.d.v) || 0, var0 = atual ? (v - atual) / atual : 0;
    return { tit: 'Orçamento diário', sub: esc(c.nome), w: 500,
      corpo: '<div class="gt-mini"><div><span>Hoje</span><b>' + rs(atual) + '</b></div><div><span>Por mês (30,4 dias)</span><b>' + rs0(atual * 30.4) + '</b></div></div>' +
        campo('Novo orçamento por dia (R$)', entrada('v', m.d.v, { tipo: 'number', min: 1, step: 1 })) +
        '<div class="gt-bar" style="margin:0">' + [['-20%', 0.8], ['+10%', 1.1], ['+20%', 1.2], ['+50%', 1.5]].map((x) => btn(x[0], 'orcRapido', { v: x[1], c: 'sm' })).join('') + '</div>' +
        (c.p === 'meta' ? '<div class="gt-alerta info">' + ico('info', 16) + '<p>No Meta, mudanças acima de 20% de uma vez reiniciam a fase de aprendizado. Prefira subir aos poucos (a cada 3 ou 4 dias).</p></div>' : '') +
        (Math.abs(var0) > 0.2 && c.p === 'meta' ? '<div class="gt-alerta">' + ico('alerta', 16) + '<p>Essa mudança é de ' + pc(var0 * 100) + ': o conjunto volta para o aprendizado.</p></div>' : ''),
      pe: cancelar() + btn('Salvar orçamento', 'salvarOrc', { c: 'pri' }) };
  };
  MODAIS.nome = (m) => ({ tit: 'Renomear', sub: esc(tipoNome(POR[m.id] || {})), w: 520, corpo: campo('Nome', entrada('v', m.d.v, { ml: 120 })), pe: cancelar() + btn('Salvar', 'salvarNome', { c: 'pri' }) });
  MODAIS.corrigir = (m) => {
    const ad = POR[m.id];
    if (!ad) return null;
    return { tit: 'Corrigir anúncio reprovado', sub: esc(ad.nome), w: 620,
      corpo: '<div class="gt-alerta err">' + ico('alerta', 16) + '<p><b>Motivo da reprovação</b>' + esc(ad.rep) + '</p></div>' + campo('Texto principal', area('txt', m.d.txt, { ml: 500, linhas: 5 }), 'Fale do serviço e da clínica, sem afirmar que a pessoa tem uma condição de saúde.') +
        (/\bvoc[eê]\s+(sofre|tem|est[aá] com)\b/i.test(m.d.txt || '') ? '<div class="gt-alerta">' + ico('alerta', 16) + '<p>O texto ainda fala diretamente da condição de quem vê o anúncio ("você sofre", "você tem").</p></div>' : ''),
      pe: cancelar() + btn('Reenviar para revisão', 'salvarCorrecao', { c: 'pri' }) };
  };
  ACOES.fechar = () => { G.gaveta = null; pintar(); };
  ACOES.fecharModal = () => { G.modal = null; pintar(); };
  ACOES.abrir = (v, id) => { if (POR[id] && POR[id].tipo !== 'palavra') { G.gaveta = { id, aba: v || 'resumo' }; pintar(); } };
  ACOES.gavAba = (v) => { if (G.gaveta) { G.gaveta.aba = v; pintar(); } };
  ACOES.orcModal = (v, id) => { const c = POR[id]; if (c) { G.modal = { tipo: 'orc', id, d: { v: Math.round(orcDe(c)) } }; pintar(); } };
  ACOES.orcRapido = (v) => { const c = G.modal && POR[G.modal.id]; if (c) { G.modal.d.v = Math.max(1, Math.round(orcDe(c) * Number(v))); pintar(); } };
  ACOES.salvarOrc = () => { const m = G.modal, c = POR[m.id], v = Number(m.d.v); if (!(v >= 1)) return avisar('Informe um valor de pelo menos R$ 1.'); G.modal = null; mudarOrc(c, v); };
  ACOES.salvarTeto = () => { const v = Number(G.modal.d.v); if (!(v > 0)) return avisar('Informe um valor maior que zero.'); O.teto = v; gravar(); G.modal = null; avisar('Teto mensal: ' + rs0(v)); pintar(); };
  ACOES.renomear = (v, id) => { const x = POR[id]; if (x) { G.modal = { tipo: 'nome', id, d: { v: x.nome } }; pintar(); } };
  ACOES.salvarNome = () => {
    const m = G.modal, x = POR[m.id], v = String(m.d.v || '').trim();
    if (!x || v.length < 3) return avisar('O nome precisa de pelo menos 3 letras.');
    O.edits[x.id] = Object.assign({}, O.edits[x.id], { nome: v });
    registrar(x, 'Nome', x.nome, v);
    G.modal = null; garantirDados(true); avisar('Nome atualizado.'); pintar();
  };
  ACOES.corrigir = (v, id) => { const ad = POR[id]; if (ad) { G.modal = { tipo: 'corrigir', id, d: { txt: ad.txt } }; pintar(); } };
  ACOES.salvarCorrecao = () => {
    const m = G.modal, ad = POR[m.id], txt = String(m.d.txt || '').trim();
    if (!ad || txt.length < 20) return avisar('Escreva o texto do anúncio (pelo menos 20 letras).');
    if (/\bvoc[eê]\s+(sofre|tem|est[aá] com)\b/i.test(txt)) return avisar('O texto ainda afirma a condição de saúde de quem vê. Reescreva antes de reenviar.');
    O.edits[ad.id] = Object.assign({}, O.edits[ad.id], { txt, corrigido: Date.now() });
    registrar(ad, 'Texto do anúncio', 'Reprovado', 'Corrigido e reenviado para revisão');
    G.modal = null; garantirDados(true); avisar('Reenviado. A revisão leva cerca de 1 minuto na demonstração.'); pintar();
  };
  ACOES.duplicar = (v, id) => { const c = POR[id]; if (c && c.tipo === 'campanha') { const nid = duplicar(c); G.gaveta = { id: nid, aba: 'resumo' }; pintar(); } };
  MUDANCAS.lance = (v, k) => { const c = POR[k]; if (!c || v === c.lance) return; O.edits[k] = Object.assign({}, O.edits[k], { lance: v }); registrar(c, 'Estratégia de lance', c.lance, v); garantirDados(true); avisar('Estratégia de lance atualizada.'); pintar(); };

  /* ---------------- criar campanha (em 4 passos) */
  const ESPECIALIDADES = ['Urologia', 'Ginecologia', 'Dermatologia', 'Cardiologia', 'Endocrinologia', 'Endocrinologia pediátrica', 'Pediatria', 'Ortopedia', 'Gastroenterologia', 'Check-up', 'Ultrassonografia', 'Exames laboratoriais', 'Institucional'];
  const OBJ_DE = { meta: ['conversas', 'cadastros', 'alcance'], google: ['pesquisa', 'pmax', 'video'] };
  const OBJ_TXT = { conversas: 'Pessoas chamam no WhatsApp e a Amanda atende', cadastros: 'Formulário dentro do Instagram; a equipe liga', alcance: 'Mostrar a marca para o máximo de pessoas', pesquisa: 'Aparecer para quem busca no Google', pmax: 'Google escolhe onde mostrar (busca, Maps, YouTube...)', video: 'Vídeo antes dos vídeos do YouTube' };
  const FMT_DE = { conversas: ['imagem', 'video', 'carrossel', 'reels', 'stories'], cadastros: ['form', 'video', 'imagem'], alcance: ['video', 'reels', 'imagem'], pesquisa: ['pesquisa'], pmax: ['pmax'], video: ['youtube'] };
  const PASSOS = ['Objetivo', 'Público e orçamento', 'Anúncio', 'Revisar e publicar'];
  const linhasDe = (t) => String(t || '').split(NL).map((s) => s.trim()).filter(Boolean);
  const RISCO = /\bvoc[eê]\s+(sofre|tem|est[aá] com)\b/i;
  function novaCampanhaD() { return { p: 'meta', obj: 'conversas', esp: 'Urologia', nome: '', ticket: 150, orc: 50, idMin: 25, idMax: 60, gen: 'T', lance: LANCES.meta[0], fmt: 'imagem', tit: '', txt: '', arte: '', cor: 0, kws: '', tits: '', descs: '' }; }
  function estimativa(d) {
    const h = hojeISO(), de = somaDias(h, -29);
    const parecidas = CAMPS.filter((c) => c.obj === d.obj);
    const t = somar(adsDe(parecidas), de, h);
    const cpl = t.cpl || (d.p === 'google' ? 24 : 14), tx = t.tx != null ? t.tx / 100 : 0.25;
    const lpd = (Number(d.orc) || 0) / cpl;
    return '<div class="gt-res"><b>Estimativa com o orçamento de ' + rs(Number(d.orc) || 0) + ' por dia</b><br>' + n1(lpd * 0.75) + ' a ' + n1(lpd * 1.25) + ' leads por dia · cerca de ' + n0(lpd * 30 * tx) + ' agendamentos por mês · custo por lead perto de ' + rs(cpl) + ' (média das campanhas parecidas nos últimos 30 dias).</div>';
  }
  function adPrevio(d) {
    const f = d.obj === 'pesquisa' ? 'pesquisa' : d.fmt;
    return { p: d.p, f, arte: d.arte || d.tit || d.esp, tit: d.tit || d.esp, txt: d.txt || 'Texto do anúncio', cta: CTA[d.obj] || 'Saiba mais', cor: CORES_ARTE[d.cor] || CORES_ARTE[0], tits: linhasDe(d.tits), descs: linhasDe(d.descs), caminho: semAcento(d.esp).split(' ')[0] };
  }
  MODAIS.criar = (m) => {
    const d = m.d, ps = m.passo;
    const passos = '<div class="gt-passos">' + PASSOS.map((p, i) => '<span class="gt-passo' + (i + 1 === ps ? ' on' : i + 1 < ps ? ' feito' : '') + '"><i>' + (i + 1 < ps ? '✓' : i + 1) + '</i>' + p + '</span>').join('') + '</div>';
    let corpo = passos;
    if (ps === 1) {
      corpo += '<div class="gt-f"><span>Plataforma</span><div class="gt-opc">' + ['meta', 'google'].map((p) => '<button type="button" class="gt-op" aria-pressed="' + (d.p === p) + '"' + at('crP', p) + '><b>' + plat(p, 20) + NOME_PLAT[p] + '</b><small>' + (p === 'meta' ? 'Instagram, Facebook e WhatsApp' : 'Pesquisa, YouTube, Maps e Display') + '</small></button>').join('') + '</div></div>' +
        '<div class="gt-f"><span>Objetivo</span><div class="gt-opc">' + OBJ_DE[d.p].map((o) => '<button type="button" class="gt-op" aria-pressed="' + (d.obj === o) + '"' + at('crObj', o) + '><b>' + esc(OBJ[o].rot.split(' · ')[0]) + '</b><small>' + OBJ_TXT[o] + '</small></button>').join('') + '</div></div>' +
        '<div class="gt-f2">' + campo('Especialidade ou serviço', escolha('esp', ESPECIALIDADES.map((x) => [x, x]), d.esp)) + campo('Ticket médio do serviço (R$)', entrada('ticket', d.ticket, { tipo: 'number', min: 0, step: 10 })) + '</div>' +
        campo('Nome da campanha', entrada('nome', d.nome, { ph: d.esp + ' · ' + OBJ[d.obj].res, ml: 120 }), 'Se deixar em branco, usamos o nome sugerido.');
    } else if (ps === 2) {
      if (d.p === 'meta') corpo += '<div class="gt-f3">' + campo('Idade mínima', entrada('idMin', d.idMin, { tipo: 'number', min: 18, max: 65 })) + campo('Idade máxima', entrada('idMax', d.idMax, { tipo: 'number', min: 18, max: 65 })) + campo('Gênero', escolha('gen', [['T', 'Todos'], ['F', 'Mulheres'], ['M', 'Homens']], d.gen)) + '</div>' +
        '<div class="gt-alerta info">' + ico('info', 16) + '<p>Local: Belém, Ananindeua e Marituba (raio de 15 km). Anúncios de saúde no Meta não podem segmentar por condição de saúde: use idade, local e interesses gerais.</p></div>';
      if (d.obj === 'pesquisa') corpo += campo('Palavras-chave (uma por linha)', area('kws', d.kws, { linhas: 6, ph: 'urologista belém' + NL + '"consulta urologista"' + NL + '[urologista particular]' }), 'Sem aspas: correspondência ampla. "Entre aspas": de frase. [Entre colchetes]: exata.');
      corpo += '<div class="gt-f2">' + campo('Orçamento diário (R$)', entrada('orc', d.orc, { tipo: 'number', min: 5, step: 5 })) + campo('Estratégia de lance', escolha('lance', LANCES[d.p].map((x) => [x, x]), d.lance)) + '</div>' + estimativa(d) + '<p class="gt-dica">A estimativa não muda enquanto você digita: avance para recalcular.</p>';
    } else if (ps === 3) {
      if (d.obj === 'pesquisa') corpo += campo('Títulos (um por linha, até 30 letras, de 3 a 15)', area('tits', d.tits, { linhas: 6, ph: 'Urologista em Belém' + NL + 'Consulta Particular' + NL + 'Agende pelo WhatsApp' })) + campo('Descrições (uma por linha, até 90 letras, de 1 a 4)', area('descs', d.descs, { linhas: 3 }));
      else {
        corpo += '<div class="gt-f"><span>Formato</span><div class="gt-opc">' + FMT_DE[d.obj].map((f) => '<button type="button" class="gt-op" aria-pressed="' + (d.fmt === f) + '"' + at('crFmt', f) + '><b>' + esc(FORMATO[f]) + '</b></button>').join('') + '</div></div>' +
          '<div class="gt-f2">' + campo('Frase da arte', entrada('arte', d.arte, { ml: 60, ph: 'Consulta com urologista · R$ 150' })) + campo('Título', entrada('tit', d.tit, { ml: 40, ph: 'Urologista em Belém' })) + '</div>' +
          campo('Texto principal', area('txt', d.txt, { ml: 500, linhas: 4, ph: 'Consulta particular com urologista. Toque em Enviar mensagem e escolha um horário.' }), 'Política de saúde: não afirme que quem vê tem uma condição ("você sofre de...").') +
          '<div class="gt-f"><span>Cores da arte</span><div class="gt-chips">' + CORES_ARTE.map((c, i) => '<button type="button" class="gt-btn sm' + (d.cor === i ? ' on' : '') + '"' + at('crCor', i) + ' aria-label="Cores ' + (i + 1) + '" aria-pressed="' + (d.cor === i) + '"><span style="width:34px;height:16px;border-radius:5px;display:inline-block;' + gradiente(c) + '"></span></button>').join('') + '</div></div>';
      }
    } else {
      const nome = d.nome || d.esp + ' · ' + OBJ[d.obj].res;
      corpo += '<dl class="gt-dl">' + dd('Plataforma', NOME_PLAT[d.p]) + dd('Objetivo', esc(OBJ[d.obj].rot)) + dd('Nome', esc(nome)) + dd('Orçamento', rs(Number(d.orc)) + ' por dia (' + rs0(Number(d.orc) * 30.4) + ' por mês)') + dd('Lance', esc(d.lance)) +
        (d.p === 'meta' ? dd('Público', d.idMin + ' a ' + d.idMax + ' anos · ' + (d.gen === 'M' ? 'homens' : d.gen === 'F' ? 'mulheres' : 'todos') + ' · Belém e região') : '') +
        (d.obj === 'pesquisa' ? dd('Palavras-chave', plural(linhasDe(d.kws).length, 'palavra', 'palavras')) : '') + '</dl>' +
        (RISCO.test(d.txt) ? '<div class="gt-alerta">' + ico('alerta', 16) + '<p><b>Risco de reprovação</b>O texto afirma uma condição de saúde de quem vê ("você sofre", "você tem"). O Meta costuma reprovar.</p></div>' : '') +
        '<div><b style="font-size:13px">Prévia</b><div style="margin-top:8px">' + prevAnuncio(adPrevio(d)) + '</div></div>' +
        '<div class="gt-alerta info">' + ico('info', 16) + '<p>Na demonstração a campanha entra em análise por cerca de 1 minuto e depois começa a gerar números a partir de agora. Nada é publicado de verdade.</p></div>';
    }
    const pe = (ps > 1 ? btn('Voltar', 'crPasso', { v: ps - 1, ico: 'voltar' }) : cancelar()) + (ps < 4 ? btn('Avançar', 'crPasso', { v: ps + 1, c: 'pri', ico: 'seta' }) : btn('Publicar campanha', 'crPublicar', { c: 'pri', ico: 'foguete' }));
    return { tit: 'Criar campanha', sub: 'Passo ' + ps + ' de 4 · ' + PASSOS[ps - 1], w: 760, corpo, pe };
  };
  function validarPasso(d, ps) {
    if (ps >= 2 && !(Number(d.ticket) >= 0)) return 'Informe o ticket médio.';
    if (ps >= 3) {
      if (!(Number(d.orc) >= 5)) return 'O orçamento diário mínimo é R$ 5.';
      if (d.p === 'meta' && !(Number(d.idMin) >= 18 && Number(d.idMax) <= 65 && Number(d.idMin) < Number(d.idMax))) return 'Confira a faixa de idade (18 a 65, mínima menor que a máxima).';
      if (d.obj === 'pesquisa' && !linhasDe(d.kws).length) return 'Inclua pelo menos uma palavra-chave.';
    }
    if (ps >= 4) {
      if (d.obj === 'pesquisa') {
        const t = linhasDe(d.tits), ds = linhasDe(d.descs);
        if (t.length < 3) return 'Escreva pelo menos 3 títulos.';
        if (t.some((x) => x.length > 30)) return 'Cada título tem no máximo 30 letras.';
        if (!ds.length || ds.some((x) => x.length > 90)) return 'Escreva de 1 a 4 descrições de até 90 letras.';
      } else if (String(d.txt || '').trim().length < 20) return 'Escreva o texto principal (pelo menos 20 letras).';
    }
    return '';
  }
  function publicar(d) {
    const id = 'n' + Date.now().toString(36);
    const nome = (d.nome || '').trim() || d.esp + ' · ' + OBJ[d.obj].res;
    const e = { id, p: d.p, nome, obj: d.obj, esp: d.esp, ticket: Number(d.ticket) || 130, orc: Number(d.orc), q: 0.92 + Math.min(0.2, String(d.txt || d.descs).length / 900), lance: d.lance, em: Date.now(), conj: [], cri: [] };
    const cor = CORES_ARTE[d.cor] || CORES_ARTE[0];
    if (d.obj === 'pesquisa') {
      const kws = linhasDe(d.kws).slice(0, 40).map((s) => { const ex = /^\[.*\]$/.test(s), fr = /^".*"$/.test(s); const texto = s.replace(/^[\["]+|[\]"]+$/g, '').trim().toLowerCase(); return texto + '|' + (ex ? 'e' : fr ? 'f' : 'a') + '|' + (ex ? 8 : fr ? 7 : 5) + '|1'; }).filter((s) => s.split('|')[0]);
      const tits = linhasDe(d.tits).slice(0, 15), descs = linhasDe(d.descs).slice(0, 4);
      e.dem = 1.1; e.isR = 0.25;
      e.conj.push({ n: d.esp + ' · palavras-chave', w: 1, kws });
      e.cri.push({ f: 'pesquisa', n: 'Anúncio responsivo · ' + d.esp, forca: tits.length >= 10 ? 'Excelente' : tits.length >= 6 ? 'Boa' : 'Média', caminho: semAcento(d.esp).split(' ')[0], q: tits.length >= 6 ? 1.05 : 0.95, w: 1, tits, descs });
    } else if (d.p === 'google') {
      e.conj.push({ n: 'Grupo de recursos · ' + d.esp, A: 700000, w: 1 });
      e.cri.push({ f: d.obj === 'video' ? 'youtube' : 'pmax', n: (d.obj === 'video' ? 'Vídeo · ' : 'Recursos · ') + (d.tit || d.esp), arte: d.arte || d.tit || d.esp, tit: d.tit || d.esp, txt: d.txt, cor, q: 1, w: 1, fad: 0.1, tits: [d.tit || d.esp], descs: [d.txt] });
    } else {
      const lo = Number(d.idMin), hi = Number(d.idMax);
      e.conj.push({ n: (d.gen === 'M' ? 'Homens' : d.gen === 'F' ? 'Mulheres' : 'Todos') + ' ' + lo + '-' + hi + ' · Belém e região', A: Math.round(limitar(560000 * ((hi - lo) / 40) * (d.gen === 'T' ? 1 : 0.52), 40000, 900000)), w: 1, gen: d.gen, idades: [lo, hi] });
      const cr = { f: d.fmt, n: FORMATO[d.fmt] + ' · ' + (d.tit || d.arte || d.esp), arte: d.arte || d.tit || d.esp, tit: d.tit || d.esp, txt: d.txt, cor, q: 1, w: 1, fad: 0.12 };
      if (RISCO.test(d.txt)) cr.rep = 'Política de atributos pessoais do Meta: o texto afirma que quem vê o anúncio tem uma condição de saúde. Reescreva sem falar diretamente da condição da pessoa.';
      e.cri.push(cr);
    }
    O.novas.push(e);
    registrar({ id, nome, tipo: 'campanha' }, 'Criação', '', 'Campanha publicada e enviada para revisão');
    garantirDados(true);
    return id;
  }
  ACOES.criar = () => { G.modal = { tipo: 'criar', passo: 1, d: novaCampanhaD() }; pintar(); };
  ACOES.crP = (v) => { const d = G.modal.d; if (d.p !== v) { d.p = v; d.obj = OBJ_DE[v][0]; d.lance = LANCES[v][0]; d.fmt = FMT_DE[d.obj][0]; } pintar(); };
  ACOES.crObj = (v) => { const d = G.modal.d; d.obj = v; d.fmt = FMT_DE[v][0]; if (v === 'alcance') d.lance = 'Maior alcance'; pintar(); };
  ACOES.crFmt = (v) => { G.modal.d.fmt = v; pintar(); };
  ACOES.crCor = (v) => { G.modal.d.cor = Number(v); pintar(); };
  ACOES.crPasso = (v) => { const p = Number(v); if (p > G.modal.passo) { const erro = validarPasso(G.modal.d, p); if (erro) return avisar(erro); } G.modal.passo = p; pintar(); };
  ACOES.crPublicar = () => {
    const erro = validarPasso(G.modal.d, 4);
    if (erro) return avisar(erro);
    const id = publicar(G.modal.d);
    G.modal = null; G.aba = 'gerenciador'; G.nivel = 'campanhas'; G.status = 'todas'; G.busca = ''; G.gaveta = { id, aba: 'resumo' };
    avisar('Campanha publicada na demonstração. Em análise por cerca de 1 minuto.');
    pintar();
  };
