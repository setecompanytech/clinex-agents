  /* ------------------------------------------------------------------ aba CRM de tráfego (leads dos anúncios, etapa a etapa) */
  const corResp = (nome) => (nome === IA_NOME ? 'var(--rec)' : (EQUIPE.find((e) => e.nome === nome) || { cor: '#64748b' }).cor);
  const quemAtende = (L) => (L.ia && L.etapa === 'novo' ? IA_NOME : L.resp);
  const tempoMin = (m) => (!ok(m) ? '–' : m < 60 ? n0(m) + ' min' : m < 1440 ? n1(m / 60) + ' h' : n1(m / 1440) + ' dias');
  const ICO_ORIGEM = { WhatsApp: 'whats', Ligação: 'tel', Formulário: 'editar' };
  const esperando = (L) => L.etapa === 'novo' && !L.ia && Date.now() - L.t > 15 * MIN;
  const ovDe = (id) => O.leads[id] || (O.leads[id] = {});
  const leadPorId = (id) => garantirDados().porId.get(id) || null;
  /* campo de data e hora (datetime-local) no fuso de Belém */
  const dataHora = (ms) => diaDe(ms) + 'T' + horaDe(ms);
  const deDataHora = (v) => { const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(v || '')); return m ? inicioDia(m[1]) + (Number(m[2]) * 60 + Number(m[3])) * MIN : null; };

  function leadsCRM() {
    const [de, ate] = periodo();
    const b = semAcento(G.crmBusca).trim(), dig = b.replace(/\D/g, '');
    return leadsEntre(de, ate, (L) => (!G.crmCamp || L.c.id === G.crmCamp) &&
      (!G.crmResp || (G.crmResp === 'ia' ? L.ia : L.resp === G.crmResp)) &&
      (!b || semAcento(L.nome).includes(b) || L.cod.includes(b) || (dig.length >= 3 && L.tel.replace(/\D/g, '').includes(dig)) || semAcento(L.c.nome).includes(b)));
  }
  function cartaoLead(L) {
    const r = quemAtende(L), sla = esperando(L);
    return '<div class="gt-lc" draggable="true" role="button" tabindex="0" data-lead="' + esc(L.id) + '"' + at('lead', null, L.id) + ' aria-label="' + esc(L.nome + ', ' + NOME_ETAPA[L.etapa]) + '">' +
      '<div class="gt-lc-t"><b>' + esc(L.nome) + '</b><span class="gt-score" title="Pontuação do lead (0 a 100)"><i style="background:' + tomScore(L.score) + '"></i>' + L.score + '</span></div>' +
      '<small title="' + esc(L.c.nome) + '">' + plat(L.p, 13) + '<span>' + esc(L.c.nome) + '</span></small>' +
      '<small>' + ico(ICO_ORIGEM[L.origem] || 'chat', 12) + '<span>' + esc(L.origem) + (L.obs ? ' · ' + esc(L.obs) : '') + '</span></small>' +
      '<div class="gt-lc-r"><span style="display:inline-flex;gap:6px;align-items:center"><span class="gt-av" style="background:' + corResp(r) + '" title="' + esc(r) + '">' + (r === IA_NOME ? 'IA' : iniciais(r)) + '</span>' + ha(L.emEtapa) + '</span>' +
      (sla ? '<span class="gt-sla">' + ico('relogio', 12) + ' sem resposta</span>' : L.etapa === 'agendado' && L.ag ? '<span>' + ico('calendario', 12) + ' ' + dm(diaDe(L.ag)) + ' ' + horaDe(L.ag) + '</span>' : '<span class="gt-z">' + rs0(L.valor) + '</span>') + '</div></div>';
  }
  function kanban(ls) {
    const por = {};
    for (const e of ETAPAS) por[e[0]] = [];
    for (const L of ls) (por[L.etapa] || por.novo).push(L);
    return '<div class="gt-kb">' + ETAPAS.map(([k, nome, cor]) => {
      const lista = por[k].sort((a, b) => (k === 'novo' ? a.t - b.t : b.emEtapa - a.emEtapa));
      const n = G.crmMais[k] || 25, val = soma(lista, (L) => L.valor);
      return '<section class="gt-col" data-etapa="' + k + '" aria-label="' + esc(nome) + '"><div class="gt-col-h"><b><i style="background:' + cor + '"></i>' + nome + ' <span class="gt-cnt">' + n0(lista.length) + '</span></b><small>' + (k === 'perdido' ? '' : rs0(val)) + '</small></div>' +
        (lista.length ? lista.slice(0, n).map(cartaoLead).join('') : '<p class="gt-z" style="font-size:12px;margin:6px 4px">Arraste um lead para cá</p>') +
        (lista.length > n ? btn('Mostrar mais ' + Math.min(25, lista.length - n), 'crmMais', { v: k, c: 'sm ghost' }) : '') + '</section>';
    }).join('') + '</div>';
  }
  const COLS_LEAD = [['nome', 'Lead', 'e'], ['t', 'Chegou', 'e'], ['camp', 'Campanha', 'e'], ['origem', 'Origem', 'e'], ['etapa', 'Etapa', 'e'], ['resp', 'Responsável', 'e'], ['score', 'Pontuação', ''], ['prim', '1ª resposta', ''], ['valor', 'Valor', '']];
  function listaLeads(ls) {
    const o = G.ordLead, ordem = ETAPAS.map((e) => e[0]);
    const v = (L) => (o.col === 'nome' ? semAcento(L.nome) : o.col === 'camp' ? semAcento(L.c.nome) : o.col === 'origem' ? L.origem : o.col === 'etapa' ? ordem.indexOf(L.etapa) : o.col === 'resp' ? quemAtende(L) : L[o.col]);
    const lista = ls.slice().sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : 0) * o.dir; });
    const n = G.crmMais.lista || 100;
    if (!lista.length) return vazio('Nenhum lead encontrado', 'Mude a busca, os filtros ou o período.');
    return '<div class="gt-tw"><table class="gt-t"><thead><tr>' + COLS_LEAD.map(([k, rot, cl]) => '<th class="' + cl + '" aria-sort="' + (o.col === k ? (o.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="gt-ord"' + at('ordLead', k) + '>' + rot + (o.col === k ? (o.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>').join('') + '</tr></thead><tbody>' +
      lista.slice(0, n).map((L) => { const r = quemAtende(L); return '<tr class="clk"' + at('lead', null, L.id) + '><td class="e"><b>' + esc(L.nome) + '</b> <small class="gt-z">' + L.cod + '</small></td><td class="e">' + quando(L.t) + '</td><td class="e">' + plat(L.p, 13) + ' ' + esc(L.c.nome) + '</td><td class="e">' + esc(L.origem) + '</td><td class="e">' + pillEtapa(L) + (L.etapa === 'perdido' && L.motivo ? ' <small class="gt-z">' + esc(L.motivo) + '</small>' : '') + '</td><td class="e"><span class="gt-av" style="background:' + corResp(r) + ';width:20px;height:20px;font-size:9px;margin-right:6px">' + (r === IA_NOME ? 'IA' : iniciais(r)) + '</span>' + esc(r) + '</td><td><span class="gt-score"><i style="background:' + tomScore(L.score) + '"></i>' + L.score + '</span></td><td>' + (L.prim > 60 ? '<span class="gt-ruim">' + tempoMin(L.prim) + '</span>' : tempoMin(L.prim)) + '</td><td>' + (L.etapa === 'pagou' ? rs(L.valor) : '<span class="gt-z">' + rs(L.valor) + '</span>') + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + (lista.length > n ? '<div class="gt-bar" style="margin-top:10px">' + btn('Mostrar mais 100', 'crmMais', { v: 'lista', c: 'sm' }) + '<span class="gt-z">' + n0(n) + ' de ' + n0(lista.length) + '</span></div>' : '');
  }
  function tarefasAbertas() {
    const agora = Date.now();
    return O.tarefas.filter((t) => !t.feita).sort((a, b) => a.quando - b.quando).map((t) => ({ t, L: leadPorId(t.lead), atrasada: t.quando < agora }));
  }
  function viewCRM() {
    const ls = leadsCRM(), [de, ate] = periodo();
    const todos = leadsEntre(de, ate);
    const semResp = todos.filter(esperando).length;
    const prims = todos.filter((L) => !L.ia).map((L) => L.prim).sort((a, b) => a - b);
    const med = prims.length ? prims[Math.floor(prims.length / 2)] : null;
    const ag = todos.filter((L) => ['agendado', 'compareceu', 'pagou'].includes(L.etapa) || L.motivo === 'Faltou').length;
    const tar = tarefasAbertas(), atrasadas = tar.filter((x) => x.atrasada).length;
    const camps = CAMPS.filter((c) => G.plat === 'todas' || c.p === G.plat).map((c) => [c.id, c.nome]);
    const kp = (rot, v, sub, ruim) => '<div class="gt-kpi"><span class="l"><span>' + rot + '</span></span><span class="v' + (ruim ? ' gt-ruim' : '') + '">' + v + '</span><span class="s"><span>' + sub + '</span></span></div>';
    let h = '<div class="gt-kpis">' + kp('Leads no período', n0(todos.length), plural(todos.filter((L) => L.ia).length, 'atendido pela IA', 'atendidos pela IA')) +
      kp('Esperando resposta há +15 min', n0(semResp), 'leads novos sem contato da equipe', semResp > 0) +
      kp('Tempo da 1ª resposta (mediana)', tempoMin(med), 'só os atendidos pela equipe') +
      kp('Taxa de agendamento', pc(por100(ag, todos.length)), plural(ag, 'agendamento', 'agendamentos') + (atrasadas ? ' · ' + plural(atrasadas, 'tarefa atrasada', 'tarefas atrasadas') : '')) + '</div>';
    h += '<div class="gt-bar">' + seg('Visualização', [['kanban', 'Funil (kanban)'], ['lista', 'Lista']], G.crmVer, 'crmVer') +
      '<label class="gt-busca">' + ico('busca', 15) + '<span class="gt-vh">Buscar lead</span><input type="search" data-in="crmBusca" value="' + esc(G.crmBusca) + '" placeholder="Nome, código, telefone ou campanha"></label>' +
      sel('Campanha', [['', 'Todas as campanhas']].concat(camps), G.crmCamp, 'crmCamp') +
      sel('Responsável', [['', 'Todos os responsáveis'], ['ia', IA_NOME]].concat(EQUIPE.map((e) => [e.nome, e.nome])), G.crmResp, 'crmResp') +
      '<span class="gt-esp"></span>' + (G.crmBusca || G.crmCamp || G.crmResp ? btn('Limpar filtros', 'crmLimpar', { c: 'sm ghost' }) : '') + btn('CSV', 'csvLeads', { c: 'sm', ico: 'baixar', tit: 'Baixar os leads filtrados' }) + '</div>';
    if (G.crmVer === 'kanban') h += '<p class="gt-dica" style="margin:0 0 10px">Arraste o cartão para mudar a etapa, ou abra o lead e escolha a etapa. ' + plural(ls.length, 'lead', 'leads') + ' com os filtros atuais.</p>' + kanban(ls);
    else h += listaLeads(ls);
    if (tar.length) {
      h += '<section class="gt-card" style="margin-top:16px"><div class="gt-ch"><div><h3>Tarefas abertas</h3><p>' + plural(tar.length, 'tarefa', 'tarefas') + (atrasadas ? ', ' + plural(atrasadas, 'atrasada', 'atrasadas') : '') + '</p></div></div><ul class="gt-tl">' +
        tar.slice(0, 30).map((x) => '<li class="' + (x.atrasada ? 'err' : 'fut') + '"><i>' + ico(x.atrasada ? 'alerta' : 'calendario', 13) + '</i><div><b>' + esc(x.t.txt) + '</b><small>' + quando(x.t.quando) + ' · ' + (x.L ? '<button type="button" class="gt-nmb"' + at('lead', null, x.L.id) + '>' + esc(x.L.nome) + '</button>' : 'lead fora do período') + '</small></div></li>').join('') + '</ul></section>';
    }
    return h;
  }

  /* ---------------- mover o lead de etapa (com motivo para "perdido" e data para "agendado") */
  function moverLead(L, etapa, extra) {
    if (!L || !NOME_ETAPA[etapa]) return;
    const ov = ovDe(L.id), de = L.etapa, agora = Date.now();
    ov.etapa = etapa; ov.em = agora; ov.motivo = etapa === 'perdido' ? (extra && extra.motivo) || 'Outro' : '';
    if (extra && extra.ag) ov.ag = extra.ag;
    (ov.log = ov.log || []).push({ em: agora, de, para: etapa, motivo: ov.motivo, por: 'Você' });
    if (extra && extra.obs) (ov.notas = ov.notas || []).push({ em: agora, txt: extra.obs, por: 'Você' });
    aplicarEtapa(L, agora);
    reagregar();
    gravar();
    avisar(L.nome + ': ' + NOME_ETAPA[de] + ' → ' + NOME_ETAPA[etapa]);
  }
  function pedirEtapa(L, etapa) {
    if (!L || etapa === L.etapa) return pintar();
    if (etapa === 'perdido') { G.modal = { tipo: 'perdido', id: L.id, d: { motivo: 'Sem resposta', obs: '' } }; return pintar(); }
    if (etapa === 'agendado' && !(L.ag && L.ag > Date.now())) { G.modal = { tipo: 'agendar', id: L.id, d: { quando: dataHora(horarioConsulta(Date.now() + DIA, 0.25)) } }; return pintar(); }
    moverLead(L, etapa);
    pintar();
  }
  MODAIS.perdido = (m) => {
    const L = leadPorId(m.id);
    if (!L) return null;
    return { tit: 'Marcar como perdido', sub: esc(L.nome) + ' · ' + esc(L.c.nome), w: 480,
      corpo: campo('Motivo', escolha('motivo', MOTIVOS.map((x) => [x, x]), m.d.motivo)) + campo('Observação (opcional)', area('obs', m.d.obs, { ml: 400, linhas: 3, ph: 'ex.: achou caro, vai pensar' })) +
        '<p class="gt-dica">O motivo entra no relatório de perdas por campanha.</p>',
      pe: cancelar() + btn('Marcar como perdido', 'perdidoOk', { c: 'pri' }) };
  };
  MODAIS.agendar = (m) => {
    const L = leadPorId(m.id);
    if (!L) return null;
    return { tit: 'Agendar consulta', sub: esc(L.nome) + ' · ' + esc(L.c.nome), w: 460,
      corpo: campo('Data e hora da consulta', entrada('quando', m.d.quando, { tipo: 'datetime-local' })) + '<div class="gt-alerta info">' + ico('info', 16) + '<p>Na demonstração o horário fica só no CRM de tráfego. Com a conta conectada, ele vem do Clinilink.</p></div>',
      pe: cancelar() + btn('Agendar', 'agendarOk', { c: 'pri' }) };
  };
  ACOES.perdidoOk = () => { const m = G.modal, L = leadPorId(m.id); G.modal = null; moverLead(L, 'perdido', { motivo: m.d.motivo, obs: String(m.d.obs || '').trim() }); pintar(); };
  ACOES.agendarOk = () => {
    const m = G.modal, L = leadPorId(m.id), ms = deDataHora(m.d.quando);
    if (!ms) return avisar('Escolha a data e a hora.');
    if (ms < Date.now() - DIA) return avisar('A data já passou.');
    G.modal = null; moverLead(L, 'agendado', { ag: ms }); pintar();
  };

  /* ---------------- gaveta do lead */
  function jornada(L) {
    const agora = Date.now(), ov = L.ov || {}, corte = ov.log && ov.log.length ? ov.log[0].em : Infinity;
    const ev = [];
    L.toques.slice(0, -1).forEach((cid) => { const c = POR[cid]; if (c) ev.push({ em: null, ic: 'olho', b: 'Viu um anúncio de ' + c.nome, s: NOME_PLAT[c.p] + ' · antes de chamar' }); });
    ev.push({ em: L.t, ic: ICO_ORIGEM[L.origem] || 'chat', k: 'ok', b: 'Chegou pelo ' + L.origem, s: 'Anúncio "' + L.ad.nome + '"' + (L.termo ? ' · buscou "' + L.termo.texto + '"' : '') });
    const t1 = L.t + L.prim * MIN;
    ev.push({ em: t1, ic: 'chat', b: 'Primeira resposta em ' + tempoMin(L.prim), s: L.ia ? IA_NOME : L.resp0 });
    if (L.ql) ev.push({ em: L.t + (L.prim + 40) * MIN, ic: 'estrela', b: 'Qualificado', s: 'Tem interesse e perfil para a consulta' });
    if (L.vaiAg) ev.push({ em: L.dec, ic: 'calendario', k: 'ok', b: 'Agendou para ' + dmy(diaDe(L.ag0)) + ' às ' + horaDe(L.ag0), s: L.conf ? 'Confirmou na véspera' : 'Sem confirmação' });
    else ev.push({ em: L.dec, ic: 'fechar', k: 'err', b: 'Não agendou', s: L.motivoP });
    if (L.vaiAg) {
      if (L.show) { ev.push({ em: L.ag0, ic: 'okk', k: 'ok', b: 'Compareceu', s: L.c.esp || 'Consulta' }); if (L.paga) ev.push({ em: L.ag0 + 30 * MIN, ic: 'dinheiro', k: 'ok', b: 'Pagou ' + rs(L.valor), s: 'Particular' }); }
      else ev.push({ em: L.ag0, ic: 'alerta', k: 'err', b: 'Faltou', s: 'Não veio à consulta' });
    }
    const vis = ev.filter((e) => e.em == null || (e.em <= agora && e.em < corte));
    const fut = ev.filter((e) => e.em != null && e.em > agora && e.em < corte).slice(0, 1).map((e) => Object.assign({}, e, { k: 'fut', b: e.b.replace(/^Primeira resposta.*/, 'Aguardando a primeira resposta'), s: 'Previsto: ' + quando(e.em) }));
    const man = (ov.log || []).map((l) => ({ em: l.em, ic: 'editar', k: l.para === 'perdido' ? 'err' : 'ok', b: 'Movido para ' + NOME_ETAPA[l.para] + (l.motivo ? ' (' + l.motivo + ')' : ''), s: 'No CRM, por ' + l.por }));
    if (ov.log && ov.log.length && L.etapa === 'agendado' && L.ag > agora) man.push({ em: L.ag, ic: 'calendario', k: 'fut', b: 'Consulta marcada', s: quando(L.ag) });
    return '<ul class="gt-tl">' + vis.concat(man.filter((e) => e.k !== 'fut'), fut, man.filter((e) => e.k === 'fut')).map((e) => '<li class="' + (e.k || '') + '"><i>' + ico(e.ic, 13) + '</i><div><b>' + esc(e.b) + '</b><small>' + (e.em != null && e.k !== 'fut' ? quando(e.em) + ' · ' : '') + esc(e.s || '') + '</small></div></li>').join('') + '</ul>';
  }
  function notasLead(L) {
    const ov = O.leads[L.id] || {}, notas = (ov.notas || []).slice().reverse();
    const nf = G.notaForm || (G.notaForm = { txt: '' }), tf = G.tarefaForm || (G.tarefaForm = { txt: '', quando: dataHora(Date.now() + 2 * HR) });
    const tar = O.tarefas.filter((t) => t.lead === L.id).sort((a, b) => a.quando - b.quando);
    return '<section class="gt-card"><h3>Nova nota</h3>' + area('txt', nf.txt, { c: 'nota', ml: 800, linhas: 3, ph: 'O que aconteceu na conversa?' }) + '<div class="gt-bar" style="margin:8px 0 0">' + btn('Salvar nota', 'notaAdd', { id: L.id, c: 'sm pri' }) + '</div>' +
      (notas.length ? '<div style="display:grid;gap:8px;margin-top:12px">' + notas.map((n) => '<div class="gt-nota">' + esc(n.txt) + '<small>' + quando(n.em) + ' · ' + esc(n.por) + '</small></div>').join('') + '</div>' : '') + '</section>' +
      '<section class="gt-card" style="margin-top:12px"><h3>Tarefas</h3><div class="gt-f2">' + campo('O que fazer', entrada('txt', tf.txt, { c: 'tarefa', ml: 160, ph: 'ex.: ligar para confirmar' })) + campo('Quando', entrada('quando', tf.quando, { c: 'tarefa', tipo: 'datetime-local' })) + '</div>' +
      '<div class="gt-bar" style="margin:8px 0 0">' + btn('Criar tarefa', 'tarefaAdd', { id: L.id, c: 'sm' }) + '</div>' +
      (tar.length ? '<ul class="gt-tl" style="margin-top:12px">' + tar.map((t) => '<li class="' + (t.feita ? 'ok' : t.quando < Date.now() ? 'err' : 'fut') + '"><i>' + ico(t.feita ? 'okk' : 'calendario', 13) + '</i><div><b' + (t.feita ? ' style="text-decoration:line-through;opacity:.7"' : '') + '>' + esc(t.txt) + '</b><small>' + quando(t.quando) + ' · ' + btn(t.feita ? 'Reabrir' : 'Concluir', 'tarefaOk', { v: t.id, c: 'sm ghost' }) + '</small></div></li>').join('') + '</ul>' : '') + '</section>';
  }
  function gavetaLead(g) {
    const L = leadPorId(g.lead);
    if (!L) { G.gaveta = null; return ''; }
    const abas = [['dados', 'Dados'], ['jornada', 'Jornada'], ['notas', 'Notas e tarefas']], aba = abas.some((a) => a[0] === g.aba) ? g.aba : 'dados';
    const r = quemAtende(L);
    let corpo = '<div class="gt-bar" style="margin-bottom:14px">' + sel('Etapa', ETAPAS.map((e) => [e[0], e[1]]), L.etapa, 'leadEtapa', L.id) + sel('Responsável', EQUIPE.map((e) => [e.nome, e.nome]), L.resp, 'leadResp', L.id) +
      btn('Abrir conversa', 'conversa', { id: L.id, c: 'sm', ico: 'whats' }) + (L.etapa !== 'perdido' ? btn('Perdido', 'leadPerdido', { id: L.id, c: 'sm ghost', ico: 'fechar' }) : '') + (L.ov ? btn('Desfazer mudanças', 'leadDesfazer', { id: L.id, c: 'sm ghost', ico: 'voltar', tit: 'Volta o lead para a etapa que veio do atendimento' }) : '') + '</div>';
    if (aba === 'dados') {
      corpo += '<dl class="gt-dl">' + dd('Telefone', esc(L.tel)) + dd('Idade', L.idade + ' anos (' + esc((FAIXAS[L.faixa] || [L.faixa])[0]) + ')') + dd('Gênero', L.gen === 'F' ? 'Feminino' : 'Masculino') + dd('Bairro', esc((BAIRROS[L.bairro] || [L.bairro])[0])) +
        dd('Origem', esc(L.origem) + (L.ia ? ' · atendido pela ' + IA_NOME : '')) + dd('Responsável', '<span class="gt-av" style="background:' + corResp(r) + ';width:20px;height:20px;font-size:9px;margin-right:6px">' + (r === IA_NOME ? 'IA' : iniciais(r)) + '</span>' + esc(r)) +
        dd('Primeira resposta', tempoMin(L.prim)) + dd('Pontuação', '<span class="gt-score"><i style="background:' + tomScore(L.score) + '"></i>' + L.score + ' de 100</span>') +
        dd('Campanha', plat(L.p, 13) + ' <button type="button" class="gt-nmb"' + at('abrir', 'resumo', L.c.id) + '>' + esc(L.c.nome) + '</button>') +
        dd(L.p === 'meta' ? 'Conjunto' : 'Grupo', '<button type="button" class="gt-nmb"' + at('abrir', 'resumo', L.cj.id) + '>' + esc(L.cj.nome) + '</button>') +
        dd('Anúncio', '<button type="button" class="gt-nmb"' + at('abrir', 'previa', L.ad.id) + '>' + esc(L.ad.nome) + '</button>') +
        (L.kw ? dd('Palavra-chave', '<span class="gt-kw">' + esc(L.kw.nome) + '</span>') : '') + (L.termo ? dd('Termo pesquisado', '<span class="gt-kw">' + esc(L.termo.texto) + '</span>') : '') +
        dd('Dispositivo', esc(L.disp) + ' · ' + esc(L.posic)) + dd('Valor da consulta', rs(L.valor)) +
        (L.etapa === 'agendado' && L.ag ? dd('Consulta', quando(L.ag)) : '') + (L.etapa === 'perdido' ? dd('Motivo da perda', esc(L.motivo || 'Outro')) : '') + (L.obs ? dd('Observação', esc(L.obs)) : '') + '</dl>';
    } else if (aba === 'jornada') corpo += jornada(L);
    else corpo += notasLead(L);
    return '<div class="gt-mask"' + at('fechar') + '></div><aside class="gt-gav" role="dialog" aria-modal="true" aria-label="' + esc(L.nome) + '">' +
      '<div class="gt-gav-h"><span class="gt-av" style="width:38px;height:38px;font-size:13px;background:' + corResp(r) + '">' + iniciais(L.nome) + '</span><div><p>Lead ' + L.cod + ' · ' + NOME_PLAT[L.p] + '</p><h2>' + esc(L.nome) + '</h2><p>' + pillEtapa(L) + ' chegou ' + quando(L.t) + '</p></div><button type="button" class="gt-x"' + at('fechar') + ' aria-label="Fechar">' + ico('fechar') + '</button></div>' +
      '<div class="gt-gav-t"><div class="gt-tabs" role="tablist">' + abas.map((a) => '<button type="button" role="tab" class="gt-tab" aria-selected="' + (a[0] === aba) + '"' + at('gavAba', a[0]) + '>' + a[1] + '</button>').join('') + '</div></div>' +
      '<div class="gt-gav-b">' + corpo + '</div></aside>';
  }

  ACOES.lead = (v, id) => { if (leadPorId(id)) { G.gaveta = { lead: id, aba: (G.gaveta && G.gaveta.lead && G.gaveta.aba) || 'dados' }; G.notaForm = null; G.tarefaForm = null; pintar(); } };
  ACOES.crmVer = (v) => { G.crmVer = v; gravarLS('gt-crm-ver', v); pintar(); };
  ACOES.crmMais = (v) => { G.crmMais[v] = (G.crmMais[v] || (v === 'lista' ? 100 : 25)) + (v === 'lista' ? 100 : 25); pintar(); };
  ACOES.crmLimpar = () => { G.crmBusca = ''; G.crmCamp = ''; G.crmResp = ''; pintar(); };
  ACOES.ordLead = (v) => { G.ordLead = G.ordLead.col === v ? { col: v, dir: -G.ordLead.dir } : { col: v, dir: v === 'nome' || v === 'camp' || v === 'origem' || v === 'resp' || v === 'etapa' ? 1 : -1 }; pintar(); };
  ACOES.leadPerdido = (v, id) => pedirEtapa(leadPorId(id), 'perdido');
  ACOES.leadDesfazer = (v, id) => {
    const L = leadPorId(id), ov = O.leads[id];
    if (!L || !ov) return;
    delete ov.etapa; delete ov.em; delete ov.motivo; delete ov.ag; delete ov.resp; delete ov.log;
    if (!ov.notas || !ov.notas.length) delete O.leads[id];
    aplicarEtapa(L, Date.now()); reagregar(); gravar(); avisar('Lead voltou para a etapa do atendimento: ' + NOME_ETAPA[L.etapa]); pintar();
  };
  ACOES.conversa = (v, id) => { const L = leadPorId(id); if (L) avisar('Demonstração: com a conta conectada, aqui abre a conversa de ' + L.nome + ' no atendimento.'); };
  ACOES.notaAdd = (v, id) => {
    const txt = String((G.notaForm || {}).txt || '').trim();
    if (!txt) return avisar('Escreva a nota primeiro.');
    (ovDe(id).notas = ovDe(id).notas || []).push({ em: Date.now(), txt, por: 'Você' });
    G.notaForm = { txt: '' }; gravar(); avisar('Nota salva.'); pintar();
  };
  ACOES.tarefaAdd = (v, id) => {
    const tf = G.tarefaForm || {}, txt = String(tf.txt || '').trim(), ms = deDataHora(tf.quando);
    if (!txt) return avisar('Diga o que precisa ser feito.');
    if (!ms) return avisar('Escolha a data e a hora da tarefa.');
    O.tarefas.push({ id: 't' + Date.now().toString(36), lead: id, txt, quando: ms, feita: false, em: Date.now() });
    O.tarefas = O.tarefas.slice(-300);
    G.tarefaForm = { txt: '', quando: tf.quando }; gravar(); avisar('Tarefa criada para ' + quando(ms) + '.'); pintar();
  };
  ACOES.tarefaOk = (v) => { const t = O.tarefas.find((x) => x.id === v); if (t) { t.feita = !t.feita; gravar(); pintar(); } };
  ACOES.csvLeads = () => {
    const ls = leadsCRM();
    baixarCSV('leads-trafego-' + hojeISO() + '.csv', [['Código', 'Nome', 'Chegou', 'Plataforma', 'Campanha', 'Anúncio', 'Origem', 'Etapa', 'Motivo da perda', 'Responsável', 'Pontuação', 'Primeira resposta (min)', 'Valor (R$)']]
      .concat(ls.map((L) => [L.cod, L.nome, diaDe(L.t) + ' ' + horaDe(L.t), NOME_PLAT[L.p], L.c.nome, L.ad.nome, L.origem, NOME_ETAPA[L.etapa], L.motivo, quemAtende(L), L.score, L.prim, csvNum(L.valor)])));
    avisar('CSV com ' + plural(ls.length, 'lead', 'leads') + ' (dados de demonstração).');
  };
  MUDANCAS.leadEtapa = (v, k) => pedirEtapa(leadPorId(k), v);
  MUDANCAS.leadResp = (v, k) => { const L = leadPorId(k); if (!L || v === L.resp) return; const ov = ovDe(k); ov.resp = v; aplicarEtapa(L, Date.now()); gravar(); avisar(L.nome + ' agora com ' + v + '.'); pintar(); };
  MUDANCAS.crmCamp = (v) => { G.crmCamp = v; pintar(); };
  MUDANCAS.crmResp = (v) => { G.crmResp = v; pintar(); };
  ENTRADAS.crmBusca = (v) => { G.crmBusca = v; return true; };
