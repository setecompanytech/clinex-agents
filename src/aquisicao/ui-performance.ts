// Funil de aquisição > Visão geral: bloco "Performance dos anúncios", que substitui a antiga tabela "Por anúncio" (pedido do usuário em
// 09/12/2026: "upgrade absurdo nessa tabela para vermos a performance das campanhas").
//   - visões de colunas: Funil, Receita, Custo e retorno, Qualidade; agrupa por anúncio ou por etiqueta (campanha da Inovstar)
//   - ordena por qualquer coluna, busca, destaques do período, sinal (Escalar/Manter/Ajustar/Rever) com a conta explicada
//   - compara com o período anterior (só quando pedido: é mais uma consulta ao funil), exporta CSV
//   - investimento por anúncio informado pela equipe (investimentos.ts) -> custo por conversa/agendamento/atendido, ROAS, resultado
//   - gráficos: mapa de desempenho (conversas x conversão x projeção) e participação nas conversas x agendamentos x investimento
// Roda no navegador DENTRO do app.js do funil (mesmo escopo de ui.ts: h, modal, GER, PER, categoriaMotivo, abrirAnuncio...).
// Não muda nenhum número do funil: tudo é calculado aqui a partir do geral.json. Dentro do texto não usar crases nem "dollar-chave".
export const performanceJs = String.raw`
/* ================================================================== PERFORMANCE DOS ANÚNCIOS */
var PF = {
  ver: lerLS('pf-ver') === 'etiqueta' ? 'etiqueta' : 'anuncio',
  cols: ['funil', 'receita', 'custo', 'qualidade'].indexOf(lerLS('pf-cols') || '') >= 0 ? lerLS('pf-cols') : 'funil',
  ord: { col: 'pessoas', dir: -1 },
  busca: '', buscaFoco: 0, buscaSel: [0, 0],
  comparar: lerLS('pf-comparar') === 'sim',
  d: null, antD: null, antChave: '', antPedido: '', antOk: false,
  inv: null, invPedido: false, invErro: '', invEm: 0,
  fechados: {}, scrollX: 0
};
var PF_VISOES = [['funil', 'Funil'], ['receita', 'Receita'], ['custo', 'Custo e retorno'], ['qualidade', 'Qualidade']];
var PF_COLS = {
  funil: ['pessoas', 'agendamentos', 'conv', 'naoAgendaram', 'pagaram', 'atendidos', 'projecao', 'receita', 'serie', 'sinal'],
  receita: ['projecao', 'receita', 'efetivado', 'ticket', 'porConversa', 'partProj', 'pagaram', 'sinal'],
  custo: ['invest', 'cpl', 'cpa', 'cpp', 'roas', 'roasProj', 'resultado', 'sinal'],
  qualidade: ['convSafra', 'tempoMed', 'comparec', 'faltas', 'motivoTop', 'origens', 'sinal']
};
var PF_DEF = {
  pessoas: { rot: 'Conversas', tipo: 'int', cor: 'azul', bom: 'sobe', dica: 'Pessoas que mandaram mensagem pelo anúncio no período (dia em que a conversa chegou). A barrinha é a fatia do anúncio nas conversas.' },
  agendamentos: { rot: 'Agendamentos', tipo: 'int', cor: 'verde', bom: 'sobe', dica: 'Agendamentos feitos no período (dia do agendamento). Embaixo, quantas conversas agendaram quando é diferente.' },
  conv: { rot: 'Conversão', tipo: 'conv', bom: 'sobe', pp: true, dica: 'Conversas que agendaram no período ÷ conversas que chegaram no período (mesma conta do cartão Agendaram).' },
  naoAgendaram: { rot: 'Não agend.', tipo: 'int', cor: 'verm', bom: 'desce', dica: 'Conversas do período que não agendaram.' },
  pagaram: { rot: 'Pagaram', tipo: 'int', bom: 'sobe', dica: 'Pagaram na clínica no período (dia do pagamento).' },
  atendidos: { rot: 'Atendidos', tipo: 'int', bom: 'sobe', dica: 'Atendidos pelo médico no período (dia da consulta).' },
  projecao: { rot: 'Projeção', tipo: 'rs', bom: 'sobe', dica: 'Valor do que foi agendado no período.' },
  receita: { rot: 'Efetivada', tipo: 'rs', bom: 'sobe', dica: 'Faturado no Clinilink no período.' },
  serie: { rot: 'Tendência', tipo: 'serie', dica: 'Conversas por dia no período (por hora, quando o período é um dia só).' },
  sinal: { rot: 'Sinal', tipo: 'sinal', dica: 'Sugestão automática comparando o anúncio com a média dos anúncios. Passe o mouse no selo para ver a conta.' },
  efetivado: { rot: '% efetivada', tipo: 'pct', bom: 'sobe', pp: true, dica: 'Receita efetivada ÷ projeção do período.' },
  ticket: { rot: 'Ticket médio', tipo: 'rs', bom: 'sobe', dica: 'Projeção ÷ agendamentos: quanto vale, em média, cada agendamento.' },
  porConversa: { rot: 'R$ por conversa', tipo: 'rs', bom: 'sobe', dica: 'Projeção ÷ conversas: quanto cada conversa do anúncio gera em agendamento.' },
  partProj: { rot: 'Fatia da projeção', tipo: 'part', dica: 'Parte do anúncio na projeção de receita de todos os anúncios.' },
  invest: { rot: 'Investimento', tipo: 'invest', dica: 'Valor usado no período, informado no botão Investimento (copiado do Gerenciador de Anúncios).' },
  cpl: { rot: 'Custo/conversa', tipo: 'rs', bom: 'desce', dica: 'Investimento ÷ conversas.' },
  cpa: { rot: 'Custo/agend.', tipo: 'rs', bom: 'desce', dica: 'Investimento ÷ agendamentos.' },
  cpp: { rot: 'Custo/atendido', tipo: 'rs', bom: 'desce', dica: 'Investimento ÷ pacientes atendidos pelo médico no período.' },
  roas: { rot: 'ROAS', tipo: 'x', bom: 'sobe', dica: 'Receita efetivada ÷ investimento: quantas vezes o investimento voltou em faturamento.' },
  roasProj: { rot: 'ROAS projetado', tipo: 'x', bom: 'sobe', dica: 'Projeção ÷ investimento: o retorno se tudo o que foi agendado for pago.' },
  resultado: { rot: 'Resultado', tipo: 'rsSinal', bom: 'sobe', dica: 'Receita efetivada menos o investimento.' },
  convSafra: { rot: 'Safra que agendou', tipo: 'pct', bom: 'sobe', pp: true, dica: 'Das pessoas que escreveram no período, quantas já agendaram (em qualquer data até agora).' },
  tempoMed: { rot: 'Tempo até agendar', tipo: 'tempo', bom: 'desce', dica: 'Mediana do tempo entre a 1ª mensagem e o agendamento (só agendamentos com hora conhecida).' },
  comparec: { rot: 'Comparecimento', tipo: 'pct', bom: 'sobe', pp: true, dica: 'Dos que agendaram no período e já tiveram a consulta: quem compareceu ÷ (compareceu + faltou).' },
  faltas: { rot: 'Faltas', tipo: 'int', cor: 'verm', bom: 'desce', dica: 'Agendados no período que faltaram à consulta.' },
  motivoTop: { rot: 'Por que não agendou', tipo: 'motivo', dica: 'O motivo mais comum entre quem não agendou.' },
  origens: { rot: 'Canais', tipo: 'origens', dica: 'De onde vieram as conversas: Facebook, Instagram ou Status do WhatsApp.' }
};
var PF_SINAL_ORD = { escalar: 0, manter: 1, ajustar: 2, pausar: 3, dados: 4 };
var PF_SINAL_TXT = { escalar: 'Escalar', manter: 'Manter', ajustar: 'Ajustar', pausar: 'Rever', dados: 'Poucos dados' };
var PF_SOMAS = ['pessoas', 'agendaram', 'agendamentos', 'naoAgendaram', 'pagaram', 'atendidos', 'projecao', 'receita', 'comp', 'faltas', 'safraN', 'safraAg'];
var PF_R0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
var PF_HORA = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Belem', hour: '2-digit', hourCycle: 'h23' });

/* ------------------------------------------------------------------ utilitários */
function pfChave(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function pfDias(de, ate) { return Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 86400000) + 1; }
function pfSomaDias(ymd, n) { var x = new Date(ymd + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function pfAnterior(de, ate) { var n = pfDias(de, ate); return { de: pfSomaDias(de, -n), ate: pfSomaDias(de, -1) }; }
function pfChaveAnt(d) { var a = pfAnterior(d.desde, d.ate); return a.de + '|' + a.ate; }
function pfMediana(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function pfHora(iso) { return Number(PF_HORA.format(new Date(iso))) % 24; }
function pfRs(v) { return v === null || v === undefined ? '–' : Math.abs(v) >= 1000 ? PF_R0.format(v) : R2.format(v); }
function pfTempo(hrs) {
  if (hrs === null || hrs === undefined) return '–';
  if (hrs < 1) return Math.max(1, Math.round(hrs * 60)) + ' min';
  if (hrs < 48) return N1.format(hrs) + ' h';
  return N1.format(hrs / 24) + ' dias';
}
/* "Urologista por R$150" -> "Urologista R$150" (rótulo curto dos gráficos) */
function pfCurto(t) { var s = String(t || '').replace(/\s+por\s+(R\$)\s*/i, ' $1'); return s.length > 26 ? s.slice(0, 25) + '…' : s; }
function pfNumBR(v) { return (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); }
/* aceita 1.234,56 | 1234,56 | 1234.56 | 1,234.56 | R$ 150 */
function pfLerNum(t) {
  t = String(t || '').replace(/R\$|\s/g, '');
  if (!t) return null;
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{1,2}$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(/[.,]/g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  var v = Number(t);
  return isFinite(v) && v >= 0 && v <= 10000000 ? Math.round(v * 100) / 100 : null;
}

/* ------------------------------------------------------------------ investimento informado (investimentos.json) */
/* parte de cada lançamento que cai em [de, ate], proporcional aos dias; dias = quantos dias do período têm lançamento */
function pfInvest(chave, de, ate) {
  var itens = (PF.inv && PF.inv.itens || []).filter(function (l) { return l.chave === chave && l.ate >= de && l.de <= ate; });
  if (!itens.length) return null;
  var total = 0, cob = {};
  itens.forEach(function (l) {
    var i0 = l.de > de ? l.de : de, i1 = l.ate < ate ? l.ate : ate;
    total += l.valor * pfDias(i0, i1) / pfDias(l.de, l.ate);
    for (var x = i0; x <= i1; x = pfSomaDias(x, 1)) cob[x] = 1;
  });
  return { valor: Math.round(total * 100) / 100, dias: Object.keys(cob).length };
}
function pfCarregarInvest(forcar) {
  if (PF.invPedido) return;
  if (!forcar && PF.invEm && Date.now() - PF.invEm < (PF.inv ? 300000 : 60000)) return;
  PF.invPedido = true; PF.invEm = Date.now();
  api('GET', '/painel/receptivo/funil/investimentos.json')
    .then(function (r) { PF.inv = { itens: r.itens || [], atualizadoEm: r.atualizadoEm || null, por: r.por || null }; PF.invErro = ''; pfRedesenhar(); })
    .catch(function (e) { PF.invErro = e.message; if (!PF.inv) pfRedesenhar(); })
    .then(function () { PF.invPedido = false; });
}

/* ------------------------------------------------------------------ pacotes de números (anúncio, etiqueta, total) */
function pfVazio(nome, etiqueta, n) {
  var p = { nome: nome, etiqueta: etiqueta || null, a: null, filhos: null, origens: {}, motivos: {}, tempos: [], serie: [], invest: null, invDias: 0, invParcial: false };
  PF_SOMAS.forEach(function (k) { p[k] = 0; });
  for (var i = 0; i < n; i++) p.serie.push(0);
  return p;
}
function pfPacotes(d) {
  var de = d.desde, ate = d.ate, umDia = de === ate, n = umDia ? 24 : pfDias(de, ate), nDias = pfDias(de, ate), hoje = hojeISO(), porTitulo = {}, vistos = {};
  (d.leads || []).forEach(function (l) { (porTitulo[l.titulo] = porTitulo[l.titulo] || []).push(l); });
  var lista = (d.anuncios || []).map(function (a) {
    var p = pfVazio(a.titulo, a.etiqueta, n);
    p.a = a; vistos[pfChave(a.titulo)] = 1;
    ['pessoas', 'agendaram', 'agendamentos', 'naoAgendaram', 'pagaram', 'atendidos', 'projecao', 'receita'].forEach(function (k) { p[k] = a[k] || 0; });
    Object.keys(a.origens || {}).forEach(function (o) { p.origens[o] = a.origens[o]; });
    (porTitulo[a.titulo] || []).forEach(function (l) {
      var np = l.noPeriodo || {};
      if (np.mensagem) {
        var i = umDia ? pfHora(l.quando) : pfDias(de, ymdBelem(new Date(l.quando))) - 1;
        if (i >= 0 && i < n) p.serie[i]++;
        p.safraN++; if (l.agendou) p.safraAg++;
      }
      if (np.naoAgendou) { var c = categoriaMotivo(l.motivo); p.motivos[c] = (p.motivos[c] || 0) + 1; }
      if (np.agendou) {
        if (l.agendadoEm && !l.agendadoEmAprox) { var hrs = (Date.parse(l.agendadoEm) - Date.parse(l.quando)) / 3600000; if (hrs >= 0) p.tempos.push(hrs); }
        var ag = l.agendamento;
        if (ag && ag.data && ymdBelem(new Date(ag.data)) <= hoje) {
          if (l.atendido || ag.status === 'atendido' || ag.status === 'checkin' || ag.status === 'quitado') p.comp++;
          else if (ag.status === 'faltou') p.faltas++;
        }
      }
    });
    var inv = pfInvest(pfChave(a.titulo), de, ate);
    if (inv) { p.invest = inv.valor; p.invDias = inv.dias; p.invParcial = inv.dias < nDias; }
    return p;
  });
  // anúncio que gastou no período e não trouxe nenhuma conversa: entra com zero (é o pior desempenho, não pode sumir)
  (PF.inv && PF.inv.itens || []).forEach(function (l) {
    if (vistos[l.chave] || l.ate < de || l.de > ate) return;
    vistos[l.chave] = 1;
    var inv = pfInvest(l.chave, de, ate), p = pfVazio(l.titulo, null, n);
    p.invest = inv.valor; p.invDias = inv.dias; p.invParcial = inv.dias < nDias;
    lista.push(p);
  });
  return lista;
}
/* base de custo: números só dos anúncios com investimento informado. Num grupo ou no total, dividir o investimento
   pelas conversas de TODOS os anúncios (inclusive os sem valor informado) deixaria o custo baixo demais e o ROAS alto demais. */
var PF_BASE = ['pessoas', 'agendamentos', 'atendidos', 'receita', 'projecao'];
function pfJuntar(nome, lista, etiqueta) {
  var g = pfVazio(nome, etiqueta, lista.length ? lista[0].serie.length : 0);
  g.filhos = lista; g.ci = { n: 0 }; g.semInv = 0;
  PF_BASE.forEach(function (k) { g.ci[k] = 0; });
  lista.forEach(function (p) {
    PF_SOMAS.forEach(function (k) { g[k] += p[k]; });
    Object.keys(p.origens).forEach(function (o) { g.origens[o] = (g.origens[o] || 0) + p.origens[o]; });
    Object.keys(p.motivos).forEach(function (o) { g.motivos[o] = (g.motivos[o] || 0) + p.motivos[o]; });
    g.tempos = g.tempos.concat(p.tempos);
    p.serie.forEach(function (v, i) { g.serie[i] += v; });
    if (p.invest !== null) {
      g.invest = (g.invest || 0) + p.invest; if (p.invParcial) g.invParcial = true;
      g.ci.n++; PF_BASE.forEach(function (k) { g.ci[k] += p[k]; });
    } else if (p.pessoas > 0) g.semInv++;
  });
  return g;
}
function pfBase(p) { return p.filhos ? p.ci : p; }
function pfDerivar(p, T) {
  var inv = p.invest !== null, b = pfBase(p);
  p.conv = p.pessoas ? p.agendaram / p.pessoas * 100 : null;
  p.ticket = p.agendamentos ? p.projecao / p.agendamentos : null;
  p.porConversa = p.pessoas ? p.projecao / p.pessoas : null;
  p.efetivado = p.projecao ? p.receita / p.projecao * 100 : null;
  p.tempoMed = pfMediana(p.tempos);
  p.comparec = p.comp + p.faltas ? p.comp / (p.comp + p.faltas) * 100 : null;
  p.convSafra = p.safraN ? p.safraAg / p.safraN * 100 : null;
  p.cpl = inv && b.pessoas ? p.invest / b.pessoas : null;
  p.cpa = inv && b.agendamentos ? p.invest / b.agendamentos : null;
  p.cpp = inv && b.atendidos ? p.invest / b.atendidos : null;
  p.roas = inv && p.invest > 0 ? b.receita / p.invest : null;
  p.roasProj = inv && p.invest > 0 ? b.projecao / p.invest : null;
  p.resultado = inv ? b.receita - p.invest : null;
  var mk = Object.keys(p.motivos).sort(function (x, y) { return p.motivos[y] - p.motivos[x]; });
  p.motivoTop = mk.length ? { nome: mk[0], n: p.motivos[mk[0]], total: p.naoAgendaram } : null;
  var R = T || p;
  p.partConv = R.pessoas ? p.pessoas / R.pessoas * 100 : null;
  p.partAg = R.agendamentos ? p.agendamentos / R.agendamentos * 100 : null;
  p.partProj = R.projecao ? p.projecao / R.projecao * 100 : null;
  p.partInv = R.invest && p.invest !== null ? p.invest / R.invest * 100 : null;
  return p;
}
/* total de todos os anúncios = régua do sinal; o custo médio por agendamento só conta anúncios que gastaram
   (investimento informado e maior que zero: os agendamentos de um anúncio com R$ 0 baixariam a média dos pagos) */
function pfReferencia(pacotes) {
  var T = pfDerivar(pfJuntar('Total', pacotes, null));
  var comInv = pacotes.filter(function (p) { return p.invest > 0; });
  var inv = soma(comInv.map(function (p) { return p.invest; })), ag = soma(comInv.map(function (p) { return p.agendamentos; }));
  T.cpaRef = comInv.length && ag ? inv / ag : null;
  return T;
}
function pfTudo(d) {
  var todos = pfPacotes(d), T = pfReferencia(todos);
  todos.forEach(function (p) { pfDerivar(p, T); });
  return { todos: todos, T: T };
}

/* ------------------------------------------------------------------ sinal: Escalar / Manter / Ajustar / Rever (com a conta) */
function pfSinal(p, T) {
  var nota = ' Sugestão automática: confira antes de mexer na verba.', b = pfBase(p);
  if (p.invest > 0 && T.cpaRef) {
    if (!b.agendamentos) {
      if (p.invest >= 2 * T.cpaRef) return { k: 'pausar', txt: 'Rever', por: 'Usou ' + reais(p.invest) + ' (mais de 2x o custo médio por agendamento, ' + reais(T.cpaRef) + ') e não trouxe agendamento no período.' + nota };
      return { k: 'dados', txt: 'Aguardar', por: 'Usou ' + reais(p.invest) + ' e ainda não agendou; o custo médio por agendamento é ' + reais(T.cpaRef) + '.' };
    }
    // régua: custo por agendamento contra a média; o valor agendado (ROAS projetado) segura o "Escalar" e rebaixa quem não se paga
    var r = p.cpa / T.cpaRef, k = r <= 0.75 ? 'escalar' : r <= 1.15 ? 'manter' : r <= 1.6 ? 'ajustar' : 'pausar';
    var por = 'Custo por agendamento de ' + reais(p.cpa) + ' contra ' + reais(T.cpaRef) + ' na média dos anúncios com investimento (' + N1.format(r) + 'x).';
    if (p.roasProj !== null && p.roasProj < 1 && k !== 'pausar') { k = 'ajustar'; por += ' Mas o valor agendado (' + reais(b.projecao) + ') não cobre o investimento (' + reais(p.invest) + ').'; }
    else if (k === 'escalar' && p.roasProj !== null && p.roasProj < 2) { k = 'manter'; por += ' Barato por agendamento, mas o valor agendado é só ' + N1.format(p.roasProj) + 'x o investimento.'; }
    var fim = { escalar: ' Mais barato que a média e o valor agendado paga ' + N1.format(p.roasProj || 0) + 'x o investimento: candidato a mais verba.', manter: ' Dentro do esperado.', ajustar: ' Revise criativo, público, oferta e o atendimento dessas conversas.', pausar: ' Muito mais caro que a média: rever ou pausar.' }[k];
    return { k: k, txt: PF_SINAL_TXT[k], por: por + fim + nota };
  }
  if (p.pessoas < 5) return { k: 'dados', txt: 'Poucos dados', por: 'Menos de 5 conversas no período: ainda não dá para comparar com os outros anúncios.' };
  if (!p.agendaram && p.pessoas >= 10) return { k: 'pausar', txt: 'Rever', por: inteiro(p.pessoas) + ' conversas e nenhum agendamento no período.' + nota };
  if (!T.conv) return { k: 'dados', txt: 'Sem base', por: 'Nenhum anúncio agendou no período: sem média para comparar.' };
  var rc = (p.conv || 0) / T.conv, b2 = 'Conversão de ' + N0.format(p.conv || 0) + '% contra ' + N0.format(T.conv) + '% na média dos anúncios (' + N1.format(rc) + 'x).';
  if (rc >= 1.3) return { k: 'escalar', txt: 'Escalar', por: b2 + ' Converte bem acima da média: candidato a mais verba.' + nota };
  if (rc >= 0.8) return { k: 'manter', txt: 'Manter', por: b2 + ' Dentro da média.' + nota };
  if (rc >= 0.45) return { k: 'ajustar', txt: 'Ajustar', por: b2 + ' Abaixo da média: revise o anúncio e o atendimento dessas conversas.' + nota };
  return { k: 'pausar', txt: 'Rever', por: b2 + ' Bem abaixo da média: rever ou pausar.' + nota };
}
function pfSelo(s) {
  var el = h('span', { class: 'pf-sinal s-' + s.k, text: s.txt, 'aria-label': 'Sinal ' + s.txt + '. ' + s.por });
  ligarTip(el, function () { return { titulo: 'Sinal: ' + s.txt, nota: s.por }; });
  return el;
}

/* ------------------------------------------------------------------ células */
function pfConv(v) {
  if (v === null || v === undefined) return h('span', { class: 'fn-zero', text: '—' });
  var tom = v >= 20 ? 'alta' : v >= 10 ? 'media' : 'baixa';
  return h('div', { class: 'fn-conv ' + tom }, [h('b', { text: N0.format(v) + '%' }), h('span', { class: 'fn-conv-t' }, h('i', { style: 'width:' + Math.min(100, v).toFixed(0) + '%' }))]);
}
function pfFmt(tipo, v) {
  if (v === null || v === undefined) return '–';
  if (tipo === 'int') return inteiro(v);
  if (tipo === 'rs' || tipo === 'rsSinal' || tipo === 'invest') return pfRs(v);
  if (tipo === 'pct' || tipo === 'conv' || tipo === 'part') return N0.format(v) + '%';
  if (tipo === 'x') return N1.format(v) + 'x';
  if (tipo === 'tempo') return pfTempo(v);
  return String(v);
}
/* variação contra o período anterior: % (ou pontos percentuais nas taxas); verde = melhorou */
function pfDelta(c, atual, antP) {
  var def = PF_DEF[c];
  if (!PF.comparar || !PF.antOk || !def.bom || atual === null || atual === undefined) return null;
  if (!antP) return h('small', { class: 'pf-d novo', text: 'novo', title: 'Sem conversas deste anúncio no período anterior' });
  var ant = antP[c];
  if (ant === null || ant === undefined) return null;
  var dif, txt, titulo = 'Período anterior (' + textoPeriodo(PF.antD.desde, PF.antD.ate) + '): ' + pfFmt(def.tipo, ant);
  if (def.pp) { dif = atual - ant; txt = N0.format(Math.abs(dif)) + ' p.p.'; if (Math.abs(dif) < 0.5) return h('small', { class: 'pf-d neutro', text: '= ant.', title: titulo }); }
  else if (ant === 0) { if (!atual) return h('small', { class: 'pf-d neutro', text: '= ant.', title: titulo }); dif = 1; txt = 'antes 0'; }
  else { dif = (atual - ant) / Math.abs(ant) * 100; if (Math.abs(dif) < 0.5) return h('small', { class: 'pf-d neutro', text: '= ant.', title: titulo }); txt = (Math.abs(dif) > 999 ? '999+' : N0.format(Math.abs(dif))) + '%'; }
  var bom = (dif > 0) === (def.bom === 'sobe');
  return h('small', { class: 'pf-d ' + (bom ? 'bom' : 'ruim'), title: titulo }, [h('i', { 'aria-hidden': 'true', text: dif > 0 ? '▲' : '▼' }), ' ' + txt]);
}
function pfTendencia(p) {
  var tot = soma(p.serie);
  if (p.serie.length < 2 || !tot) return h('span', { class: 'fn-zero', text: '—' });
  var umDia = PF.d.desde === PF.d.ate, pico = 0;
  p.serie.forEach(function (v, i) { if (v > p.serie[pico]) pico = i; });
  var el = h('span', { class: 'pf-tend' }, spark(p.serie, 'var(--g1)', 96, 28));
  ligarTip(el, function () {
    return { titulo: p.nome, linhas: [{ valor: inteiro(tot), rotulo: tot === 1 ? 'conversa no período' : 'conversas no período' }, { valor: inteiro(p.serie[pico]), rotulo: 'no pico (' + (umDia ? String(pico).padStart(2, '0') + 'h' : dBRfull(pfSomaDias(PF.d.desde, pico)).slice(0, 5)) + ')' }], nota: umDia ? 'Conversas por hora' : 'Conversas por dia' };
  });
  return el;
}
function pfOrigens(p) {
  var ks = Object.keys(p.origens);
  if (!ks.length) return h('span', { class: 'fn-zero', text: '—' });
  return h('span', { class: 'fn-orig' }, ks.sort(function (a, b) { return p.origens[b] - p.origens[a]; }).map(function (o) {
    return h('span', { class: 'fn-orig-i', title: (NOME_REDE[o] || o) + ': ' + p.origens[o] + ' (' + porc(p.origens[o], p.pessoas || 1) + ')' }, [logoRede(o, 14), h('b', { text: String(p.origens[o]) })]);
  }));
}
var PF_DIR = { int: 1, rs: 1, rsSinal: 1, pct: 1, x: 1, tempo: 1, invest: 1 };
function pfCelula(c, p, T, antP, resumo) {
  var def = PF_DEF[c], v = p[c], tipo = def.tipo, el;
  if (tipo === 'int') {
    el = [v ? h('b', { class: 'fn-n ' + (def.cor || ''), text: inteiro(v) }) : h('span', { class: 'fn-zero', text: '0' })];
    if (c === 'pessoas' && !resumo && p.partConv !== null) el.push(h('span', { class: 'pf-part', title: N0.format(p.partConv) + '% das conversas do período' }, h('i', { style: 'width:' + Math.min(100, p.partConv).toFixed(1) + '%' })));
    if (c === 'agendamentos' && p.agendaram !== p.agendamentos) el.push(h('small', { class: 'pf-sub', text: inteiro(p.agendaram) + (p.agendaram === 1 ? ' conversa' : ' conversas') }));
  } else if (tipo === 'conv') el = pfConv(v);
  else if (tipo === 'rs') el = !v ? h('span', { class: 'fn-zero', text: '—' }) : h('b', { class: 'fn-rs', text: pfRs(v) });
  else if (tipo === 'rsSinal') el = v === null || v === undefined ? h('span', { class: 'fn-zero', text: '—' }) : h('b', { class: 'fn-rs pf-x ' + (v > 0 ? 'bom' : v < 0 ? 'ruim' : ''), text: (v > 0 ? '+' : '') + pfRs(v) });
  else if (tipo === 'pct') {
    el = [v === null || v === undefined ? h('span', { class: 'fn-zero', text: '—' }) : h('b', { class: 'pf-num', text: N0.format(v) + '%' })];
    if (c === 'comparec' && v !== null) el.push(h('small', { class: 'pf-sub', text: inteiro(p.comp) + ' de ' + inteiro(p.comp + p.faltas) }));
    if (c === 'convSafra' && v !== null) el.push(h('small', { class: 'pf-sub', text: inteiro(p.safraAg) + ' de ' + inteiro(p.safraN) }));
    if (c === 'efetivado' && v !== null) el.push(h('small', { class: 'pf-sub', text: 'de ' + pfRs(p.projecao) }));
  } else if (tipo === 'part') {
    el = v === null || v === undefined ? h('span', { class: 'fn-zero', text: '—' }) : h('div', { class: 'pf-bar' }, [h('i', { style: 'width:' + Math.max(2, Math.min(100, v) * 0.7).toFixed(1) + 'px;background:var(--g5)' }), h('b', { class: 'pf-num', text: N0.format(v) + '%' })]);
  } else if (tipo === 'x') el = v === null || v === undefined ? h('span', { class: 'fn-zero', text: '—' }) : h('b', { class: 'pf-num pf-x ' + (v >= 3 ? 'bom' : v < 1 ? 'ruim' : ''), text: N1.format(v) + 'x' });
  else if (tipo === 'tempo') {
    el = [v === null || v === undefined ? h('span', { class: 'fn-zero', text: '—' }) : h('b', { class: 'pf-num', text: pfTempo(v) })];
    if (v !== null && !resumo) el.push(h('small', { class: 'pf-sub', text: p.tempos.length + (p.tempos.length === 1 ? ' medido' : ' medidos') }));
  } else if (tipo === 'serie') el = pfTendencia(p);
  else if (tipo === 'sinal') el = resumo ? null : pfSelo(pfSinal(p, T));
  else if (tipo === 'invest') {
    if (v === null || v === undefined) el = resumo || p.filhos ? h('span', { class: 'fn-zero', text: '—' }) : h('button', { type: 'button', class: 'pf-informar', onclick: function (e) { e.stopPropagation(); pfAbrirInvest(); }, text: 'informar' });
    else {
      el = [h('b', { class: 'fn-rs', text: pfRs(v) })];
      var nD = pfDias(PF.d.desde, PF.d.ate), menor = ' As conversas dos dias sem valor também entram na conta, então os custos ficam menores do que o real.';
      if (p.filhos && p.semInv) {
        var so = p.ci.n === 1 ? 'só o anúncio' : 'só os ' + inteiro(p.ci.n) + ' anúncios';
        var outros = p.semInv === 1 ? 'O outro anúncio com conversa fica' : 'Os outros ' + inteiro(p.semInv) + ' anúncios com conversa ficam';
        el.push(h('small', { class: 'pf-sub pf-parcial', title: 'Custo e retorno desta linha contam ' + so + ' com investimento informado (' + inteiro(p.ci.pessoas) + ' de ' + inteiro(p.pessoas) + ' conversas). ' + outros + ' de fora até alguém informar o valor usado.' + (p.invParcial ? ' E algum deles tem valor só em parte do período.' : ''), text: inteiro(p.ci.n) + ' de ' + inteiro(p.ci.n + p.semInv) + ' anúncios' }));
      } else if (p.invParcial) el.push(h('small', { class: 'pf-sub pf-parcial', title: (p.filhos ? 'Algum anúncio desta linha tem investimento informado só em parte do período.' : 'Investimento informado em ' + p.invDias + ' dos ' + nD + ' dias do período.') + menor, text: p.filhos ? 'parcial' : 'parcial · ' + p.invDias + ' de ' + nD + ' dias' }));
    }
  } else if (tipo === 'motivo') el = p.motivoTop ? h('div', { class: 'pf-motivo' }, [h('b', { text: p.motivoTop.nome }), h('small', { class: 'pf-sub', text: inteiro(p.motivoTop.n) + ' de ' + inteiro(p.motivoTop.total) + ' que não agendaram' })]) : h('span', { class: 'fn-zero', text: '—' });
  else if (tipo === 'origens') el = pfOrigens(p);
  var dir = !!PF_DIR[tipo];
  return h('td', { class: dir ? 'dir' : null }, h('div', { class: 'pf-cel' + (dir ? '' : ' esq') }, [el, pfDelta(c, v, antP)]));
}

/* ------------------------------------------------------------------ linhas */
function pfNome(p) {
  var sub = [];
  if (p.etiqueta && PF.ver !== 'etiqueta') sub.push(h('span', { class: 'fn-selo', text: p.etiqueta }));
  if (!p.a) sub.push(h('span', { class: 'pf-sub', text: 'sem conversas no período' }));
  return h('div', { class: 'fn-anuncio pf-anuncio' }, [h('b', { text: p.nome }), sub.length ? h('div', { class: 'fn-anuncio-s' }, sub) : null]);
}
function pfLinha(p, T, antP, filho) {
  var abrir = p.a ? function () { abrirAnuncio(p.a); } : null;
  var tds = [h('td', { class: 'pf-nome' }, pfNome(p))].concat(PF_COLS[PF.cols].map(function (c) { return pfCelula(c, p, T, antP, false); }));
  tds.push(h('td', { class: 'fn-seta', 'aria-hidden': 'true', text: abrir ? '›' : '' }));
  return h('tr', { class: (abrir ? 'clic ' : '') + 'pf-l' + (filho ? ' pf-filho' : ''), tabindex: abrir ? '0' : null, onclick: abrir, onkeydown: abrir ? function (e) { if (e.key === 'Enter') abrir(); } : null }, tds);
}
function pfLinhaGrupo(g, T, antG) {
  var aberto = !PF.fechados[g.nome];
  var alternar = function () { PF.fechados[g.nome] = aberto; pfRedesenhar(); };
  var nome = h('div', { class: 'pf-gnome' }, [
    h('button', { type: 'button', class: 'pf-tog', 'aria-expanded': aberto ? 'true' : 'false', onclick: function (e) { e.stopPropagation(); alternar(); } }, [h('i', { 'aria-hidden': 'true', text: aberto ? '▾' : '▸' }), h('span', { class: 'fn-selo', text: g.nome })]),
    h('small', { text: g.filhos.length + (g.filhos.length === 1 ? ' anúncio' : ' anúncios') })
  ]);
  var tds = [h('td', { class: 'pf-nome' }, nome)].concat(PF_COLS[PF.cols].map(function (c) { return pfCelula(c, g, T, antG, false); }));
  tds.push(h('td', null));
  return h('tr', { class: 'clic pf-grupo', onclick: alternar }, tds);
}
function pfLinhaTotal(Tv, antT, n, filtrado) {
  var tds = [h('td', { class: 'pf-nome' }, h('div', { class: 'fn-anuncio' }, [h('b', { text: filtrado ? 'Total da busca' : 'Total' }), h('small', { class: 'pf-sub', text: inteiro(n) + (n === 1 ? ' anúncio' : ' anúncios') })]))]
    .concat(PF_COLS[PF.cols].map(function (c) { return pfCelula(c, Tv, null, antT, true); }));
  tds.push(h('td', null));
  return h('tr', { class: 'pf-total' }, tds);
}

/* ------------------------------------------------------------------ ordenação */
function pfValorOrd(p, c, T) {
  if (c === 'nome') return pfChave(p.nome);
  if (c === 'sinal') return PF_SINAL_ORD[pfSinal(p, T).k];
  if (c === 'motivoTop') return p.motivoTop ? p.motivoTop.n : null;
  if (c === 'origens') return p.pessoas;
  return p[c];
}
function pfOrdenar(lista, T) {
  var c = PF.ord.col, dir = PF.ord.dir;
  return lista.slice().sort(function (a, b) {
    var x = pfValorOrd(a, c, T), y = pfValorOrd(b, c, T), nx = x === null || x === undefined, ny = y === null || y === undefined;
    if (nx || ny) return nx && ny ? b.pessoas - a.pessoas : nx ? 1 : -1;
    if (typeof x === 'string') return dir * x.localeCompare(y);
    return dir * (x - y) || b.pessoas - a.pessoas;
  });
}
function pfBotaoOrd(c, rot) {
  var ativo = PF.ord.col === c;
  return h('button', { type: 'button', class: 'th-b pf-ord' + (ativo ? ' on' : ''), onclick: function () {
    if (PF.ord.col === c) PF.ord.dir = -PF.ord.dir;
    else { PF.ord.col = c; PF.ord.dir = c === 'nome' || (PF_DEF[c] && PF_DEF[c].bom === 'desce') ? 1 : -1; }
    pfRedesenhar();
  } }, [rot, h('i', { 'aria-hidden': 'true', text: ativo ? (PF.ord.dir > 0 ? '↑' : '↓') : '' })]);
}
function pfCabecalho() {
  var ths = [h('th', { scope: 'col', class: 'pf-nome', 'aria-sort': PF.ord.col === 'nome' ? (PF.ord.dir > 0 ? 'ascending' : 'descending') : null }, pfBotaoOrd('nome', PF.ver === 'etiqueta' ? 'Etiqueta / anúncio' : 'Anúncio'))];
  PF_COLS[PF.cols].forEach(function (c) {
    var def = PF_DEF[c];
    ths.push(h('th', { scope: 'col', class: PF_DIR[def.tipo] ? 'dir' : null, title: def.dica, 'aria-sort': PF.ord.col === c ? (PF.ord.dir > 0 ? 'ascending' : 'descending') : null }, def.tipo === 'serie' ? def.rot : pfBotaoOrd(c, def.rot)));
  });
  ths.push(h('th', { scope: 'col', 'aria-label': 'Abrir' }));
  return h('thead', null, h('tr', null, ths));
}

/* ------------------------------------------------------------------ destaques do período */
function pfDestaques(todos, T) {
  var ok = todos.filter(function (p) { return p.a && p.pessoas >= 5; });
  var comAg = todos.filter(function (p) { return p.a && p.agendamentos > 0; });
  var comInv = todos.filter(function (p) { return p.a && p.invest > 0; });
  function melhor(arr, f, menor) {
    var b = null, vb = null;
    arr.forEach(function (p) { var v = f(p); if (v === null || v === undefined) return; if (b === null || (menor ? v < vb : v > vb)) { b = p; vb = v; } });
    return b;
  }
  var itens = [];
  var mc = melhor(ok, function (p) { return p.agendaram ? p.conv : null; });
  if (mc) itens.push({ tom: 'verde', ico: 'star', rot: 'Melhor conversão', p: mc, valor: N0.format(mc.conv) + '%', sub: inteiro(mc.agendaram) + ' de ' + inteiro(mc.pessoas) + ' conversas agendaram' });
  var ma = melhor(comAg, function (p) { return p.agendamentos; });
  if (ma) itens.push({ tom: 'azul', ico: 'calendar', rot: 'Mais agendamentos', p: ma, valor: inteiro(ma.agendamentos), sub: N0.format(ma.partAg || 0) + '% de todos os agendamentos' });
  var mp = melhor(comAg, function (p) { return p.projecao || null; });
  if (mp) itens.push({ tom: 'roxo', ico: 'chart', rot: 'Maior projeção', p: mp, valor: pfRs(mp.projecao), sub: 'ticket médio ' + pfRs(mp.ticket) });
  var mcpa = melhor(comInv, function (p) { return p.cpa; }, true);
  if (mcpa) itens.push({ tom: 'verde', ico: 'check', rot: 'Menor custo por agendamento', p: mcpa, valor: pfRs(mcpa.cpa), sub: 'média dos anúncios ' + pfRs(T.cpaRef) });
  var mroas = melhor(comInv, function (p) { return p.roas || null; });
  if (mroas) itens.push({ tom: 'roxo', ico: 'star', rot: 'Melhor retorno (ROAS)', p: mroas, valor: N1.format(mroas.roas) + 'x', sub: pfRs(mroas.receita) + ' faturados com ' + pfRs(mroas.invest) });
  var mr = melhor(todos.filter(function (p) { return p.a && p.tempos.length >= 3; }), function (p) { return p.tempoMed; }, true);
  if (mr && itens.length < 5) itens.push({ tom: 'teal', ico: 'bolt', rot: 'Agenda mais rápido', p: mr, valor: pfTempo(mr.tempoMed), sub: 'da 1ª mensagem ao agendamento (mediana)' });
  var atencao = ok.filter(function (p) { var k = pfSinal(p, T).k; return k === 'pausar' || k === 'ajustar'; }).sort(function (a, b) { return (b.invest || 0) - (a.invest || 0) || b.pessoas - a.pessoas; })[0];
  if (atencao) itens.push({ tom: 'verm', ico: 'alert', rot: 'Precisa de atenção', p: atencao, valor: atencao.conv === null ? '–' : N0.format(atencao.conv) + '%', sub: pfSinal(atencao, T).txt + ' · conversão de ' + inteiro(atencao.pessoas) + ' conversas' });
  if (!itens.length) return null;
  return h('div', { class: 'pf-dests' }, itens.map(function (x) {
    return h('button', { type: 'button', class: 'pf-dest t-' + x.tom, title: 'Ver as pessoas de ' + x.p.nome, onclick: function () { abrirAnuncio(x.p.a); } }, [
      h('span', { class: 'pf-dest-r' }, [ico(x.ico, 14), x.rot]),
      h('b', { class: 'pf-dest-v', text: x.valor }),
      h('span', { class: 'pf-dest-n', text: x.p.nome }),
      h('small', { class: 'pf-dest-s', text: x.sub })
    ]);
  }));
}

/* ------------------------------------------------------------------ o bloco */
function pfBloco(d) {
  PF.d = d;
  pfCarregarInvest();
  if (PF.comparar) pfCarregarAnterior();
  var sec = h('section', { class: 'cartao sp12 pf', id: 'pf', 'aria-label': 'Performance dos anúncios' });
  pfDesenhar(sec);
  return [h('div', { class: 'g12' }, sec), pfGraficos(d)];
}
function pfRedesenhar() {
  var sec = document.getElementById('pf');
  if (!sec || !PF.d) return;
  pfDesenhar(sec);
  var g = document.getElementById('pf-graf'), novo = pfGraficos(PF.d);
  if (g && novo) g.replaceWith(novo); else if (g) g.remove();
}
function pfCarregarAnterior() {
  var d = PF.d; if (!d) return;
  var k = pfChaveAnt(d);
  if ((PF.antChave === k && PF.antD) || PF.antPedido === k) return;
  var a = pfAnterior(d.desde, d.ate);
  PF.antPedido = k;
  api('GET', '/painel/receptivo/funil/geral.json?desde=' + a.de + '&ate=' + a.ate)
    .then(function (r) { if (PF.antPedido !== k) return; PF.antD = r; PF.antChave = k; PF.antPedido = ''; pfRedesenhar(); })
    .catch(function (e) { if (PF.antPedido !== k) return; PF.antPedido = ''; PF.comparar = false; aviso('Não consegui carregar o período anterior (' + e.message + '). Tente de novo em instantes.', 'erro'); pfRedesenhar(); });
}
function pfSeg(rotulo, opcoes, atual, fn) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': rotulo }, opcoes.map(function (x) {
    return h('button', { type: 'button', 'aria-pressed': atual === x[0] ? 'true' : 'false', onclick: function () { fn(x[0]); } }, x[1]);
  }));
}
function pfDesenhar(sec) {
  var d = PF.d, velho = sec.querySelector('.pf-tw');
  if (velho) PF.scrollX = velho.scrollLeft;
  limpar(sec);
  var tudo = pfTudo(d), todos = tudo.todos, T = tudo.T;
  // período anterior (só quando "Comparar" está ligado e já carregou)
  var antMapa = null, antGrupos = null, antT = null, antTodos = null, antRef = null;
  PF.antOk = !!(PF.comparar && PF.antD && PF.antChave === pfChaveAnt(d));
  if (PF.antOk) {
    var at = pfTudo(PF.antD); antTodos = at.todos; antRef = at.T;
    antMapa = {}; antTodos.forEach(function (p) { antMapa[p.nome] = p; });
    var ag = {}; antTodos.forEach(function (p) { var e = p.etiqueta || 'Sem etiqueta'; (ag[e] = ag[e] || []).push(p); });
    antGrupos = {}; Object.keys(ag).forEach(function (e) { antGrupos[e] = pfDerivar(pfJuntar(e, ag[e], e), antRef); });
  }
  // busca
  var q = pfChave(PF.busca);
  var casa = function (p) { return !q || pfChave(p.nome + ' ' + (p.etiqueta || '')).indexOf(q) >= 0; };
  var vis = todos.filter(casa);
  var Tv = q ? pfDerivar(pfJuntar('Total', vis, null), T) : T;
  if (PF.antOk) antT = q ? pfDerivar(pfJuntar('Total', antTodos.filter(casa), null), antRef) : antRef;

  // cabeçalho do cartão
  sec.appendChild(h('header', { class: 'card-h' }, [
    h('div', null, [h('h3', { text: 'Performance dos anúncios' }), h('p', { text: textoPeriodo(d.desde, d.ate) + ' · funil, receita, custo e qualidade de cada anúncio. Mensagens contam no dia em que chegaram, agendamentos no dia do agendamento. Clique numa linha para ver cada pessoa.' })]),
    T.invest !== null ? destaqueNum(pfRs(T.invest), 'investido no período' + (T.invParcial || T.semInv ? ' (parcial)' : '')) : destaqueNum(inteiro(todos.filter(function (p) { return p.a; }).length), 'anúncios com conversa')
  ]));
  var corpo = h('div', { class: 'card-b' });
  sec.appendChild(corpo);

  // barra de ferramentas
  // a busca redesenha o bloco a cada letra (e a tela se atualiza sozinha a cada 30 s): o campo novo volta com o foco e o cursor
  // no mesmo lugar. O navegador dispara "blur" quando o campo antigo sai da tela; só conta como saída se o foco não voltou para a busca.
  var refocar = PF.buscaFoco ? PF.buscaSel.slice() : null;
  var busca = h('input', { class: 'pf-busca', type: 'search', placeholder: 'Buscar anúncio ou etiqueta', 'aria-label': 'Buscar anúncio ou etiqueta', value: PF.busca || null });
  var lembrarSel = function () { PF.buscaFoco = 1; PF.buscaSel = [busca.selectionStart || 0, busca.selectionEnd || 0]; };
  busca.addEventListener('input', function () { PF.busca = busca.value; lembrarSel(); pfDesenhar(sec); });
  busca.addEventListener('keyup', lembrarSel); busca.addEventListener('click', lembrarSel); busca.addEventListener('focus', lembrarSel);
  busca.addEventListener('blur', function () { setTimeout(function () { var a = document.activeElement; if (!(a && a.classList && a.classList.contains('pf-busca'))) PF.buscaFoco = 0; }, 0); });
  var carregandoAnt = PF.comparar && !PF.antOk;
  corpo.appendChild(h('div', { class: 'pf-barra' }, [
    pfSeg('Agrupar', [['anuncio', 'Por anúncio'], ['etiqueta', 'Por etiqueta (campanha)']], PF.ver, function (v) { PF.ver = v; gravarLS('pf-ver', v); pfDesenhar(sec); }),
    pfSeg('Colunas', PF_VISOES, PF.cols, function (v) {
      PF.cols = v; gravarLS('pf-cols', v);
      if (PF.ord.col !== 'nome' && PF.ord.col !== 'pessoas' && PF_COLS[v].indexOf(PF.ord.col) < 0) PF.ord = { col: 'pessoas', dir: -1 };
      pfDesenhar(sec);
    }),
    h('label', { class: 'pf-busca-w' }, [ico('search', 15), busca]),
    h('span', { class: 'pf-esp' }),
    h('button', { type: 'button', class: 'btn pf-btn' + (PF.comparar ? ' on' : ''), 'aria-pressed': PF.comparar ? 'true' : 'false', title: 'Mostra a variação de cada número contra o período anterior, de mesmo tamanho', onclick: function () {
      PF.comparar = !PF.comparar; gravarLS('pf-comparar', PF.comparar ? 'sim' : 'nao');
      if (PF.comparar) pfCarregarAnterior();
      pfDesenhar(sec);
    } }, [ico('chart', 15), carregandoAnt ? 'Carregando o período anterior…' : PF.comparar ? 'Comparando com ' + textoPeriodo(pfAnterior(d.desde, d.ate).de, pfAnterior(d.desde, d.ate).ate) : 'Comparar com o período anterior']),
    botao('Investimento', 'pf-btn', function () { pfAbrirInvest(); }, 'edit'),
    botao('CSV', 'pf-btn', function () { pfCsv(todos, T); }, 'download')
  ]));

  // destaques
  var dest = pfDestaques(todos, T);
  if (dest) corpo.appendChild(dest);

  // aviso da visão de custo sem investimento informado
  if (PF.cols === 'custo' && T.invest === null) {
    corpo.appendChild(h('div', { class: 'pf-aviso' }, [ico('alert', 16), h('span', { text: !PF.inv && PF.invErro ? 'Não consegui ler o investimento agora (' + PF.invErro + '). Tento de novo em instantes.' : !PF.inv ? 'Carregando o investimento informado…' : 'Nenhum investimento informado para ' + textoPeriodo(d.desde, d.ate) + '. Copie do Gerenciador de Anúncios o valor usado de cada anúncio; com o conector do Meta Ads (Gestão de Tráfego), isso virá sozinho.' }), PF.inv ? botao('Informar investimento', 'pri pf-btn', function () { pfAbrirInvest(); }, 'edit') : null]));
  } else if (PF.cols === 'custo' && T.semInv) {
    // parte dos anúncios sem valor: o total de custo e retorno conta só os informados (pfJuntar), e a tela diz isso
    corpo.appendChild(h('div', { class: 'pf-aviso' }, [ico('alert', 16), h('span', { text: inteiro(T.semInv) + (T.semInv === 1 ? ' anúncio com conversa está' : ' anúncios com conversa estão') + ' sem investimento informado para ' + textoPeriodo(d.desde, d.ate) + ' e ' + (T.semInv === 1 ? 'fica' : 'ficam') + ' fora do custo e do retorno do total. Se não gastaram (orgânico, status), informe 0.' }), botao('Informar investimento', 'pri pf-btn', function () { pfAbrirInvest(); }, 'edit')]));
  }

  // tabela
  var linhas = [];
  if (PF.ver === 'etiqueta') {
    var grupos = {}, ordem = [];
    vis.forEach(function (p) { var e = p.etiqueta || 'Sem etiqueta'; if (!grupos[e]) { grupos[e] = []; ordem.push(e); } grupos[e].push(p); });
    pfOrdenar(ordem.map(function (e) { return pfDerivar(pfJuntar(e, grupos[e], e), T); }), T).forEach(function (g) {
      linhas.push(pfLinhaGrupo(g, T, antGrupos ? antGrupos[g.nome] : null));
      if (!PF.fechados[g.nome]) pfOrdenar(g.filhos, T).forEach(function (p) { linhas.push(pfLinha(p, T, antMapa ? antMapa[p.nome] : null, true)); });
    });
  } else pfOrdenar(vis, T).forEach(function (p) { linhas.push(pfLinha(p, T, antMapa ? antMapa[p.nome] : null, false)); });
  if (!vis.length) linhas.push(h('tr', null, h('td', { colspan: String(PF_COLS[PF.cols].length + 2) }, vazio('Nenhum anúncio com "' + PF.busca + '".'))));
  else linhas.push(pfLinhaTotal(Tv, antT, vis.length, !!q));
  var tw = h('div', { class: 'tbl-w pf-tw' }, h('table', { class: 'tbl pf-tab pf-v-' + PF.cols }, [pfCabecalho(), h('tbody', null, linhas)]));
  tw.addEventListener('scroll', function () { PF.scrollX = tw.scrollLeft; }, { passive: true });
  corpo.appendChild(tw);
  requestAnimationFrame(function () { if (PF.scrollX) tw.scrollLeft = PF.scrollX; });

  // legenda do sinal
  var selo = function (k, t) { return h('span', { class: 'pf-sinal s-' + k, text: t }); };
  corpo.appendChild(h('div', { class: 'pf-nota' }, [
    h('b', { text: 'Sinal:' }),
    selo('escalar', 'Escalar'), h('span', { text: 'bem acima da média' }),
    selo('manter', 'Manter'), h('span', { text: 'na média' }),
    selo('ajustar', 'Ajustar'), h('span', { text: 'abaixo' }),
    selo('pausar', 'Rever'), h('span', { text: 'bem abaixo' }),
    selo('dados', 'Poucos dados'), h('span', { text: 'menos de 5 conversas' }),
    h('span', { class: 'pf-nota-r', text: 'Com investimento informado, a régua é o custo por agendamento; sem ele, a conversão.' })
  ]));

  if (refocar) {
    var focar = function () { busca.focus(); try { busca.setSelectionRange(refocar[0], refocar[1]); } catch (e) { /* segue */ } PF.buscaFoco = 1; };
    // redesenho pela busca: o bloco já está na tela; pela atualização automática ele entra na tela logo depois
    if (sec.isConnected) focar(); else requestAnimationFrame(function () { if (busca.isConnected) focar(); });
  }
}

/* ------------------------------------------------------------------ gráficos: mapa de desempenho + onde está o resultado */
function pfBarraPart(v, cor) {
  return h('div', { class: 'pf-pbar' }, [h('span', { class: 'pf-pbar-t' }, h('i', { style: 'width:' + (v > 0 ? Math.max(1.5, Math.min(100, v)) : 0).toFixed(1) + '%;background:' + cor })), h('small', { text: N0.format(v || 0) + '%' })]);
}
function pfParticipacao(todos, T) {
  var temInv = T.invest > 0;
  var lista = todos.filter(function (p) { return p.pessoas || p.agendamentos || p.invest; }).sort(function (a, b) { return b.pessoas - a.pessoas || (b.invest || 0) - (a.invest || 0); }).slice(0, 10);
  var leg = function (cor, t) { return h('span', null, [h('i', { style: 'background:' + cor, 'aria-hidden': 'true' }), t]); };
  return [
    h('div', { class: 'pf-leg' }, [leg('var(--g1)', 'Conversas'), leg('var(--g3)', 'Agendamentos'), temInv ? leg('var(--g4)', 'Investimento') : null]),
    h('div', { class: 'pf-parts' }, lista.map(function (p) {
      var pc = p.partConv || 0, pa = p.partAg || 0, pi = temInv ? p.partInv || 0 : 0, ef = pc && p.pessoas >= 5 ? pa / pc : null;
      var el = h('div', { class: 'pf-part-l' }, [
        h('div', { class: 'pf-part-n' }, [h('span', { text: p.nome }), ef !== null ? h('b', { class: 'pf-ef ' + (ef >= 1.15 ? 'bom' : ef <= 0.85 ? 'ruim' : ''), text: N1.format(ef) + 'x' }) : null]),
        pfBarraPart(pc, 'var(--g1)'), pfBarraPart(pa, 'var(--g3)'), temInv ? pfBarraPart(pi, 'var(--g4)') : null
      ]);
      ligarTip(el, function () {
        return { titulo: p.nome, linhas: [{ cor: 'var(--g1)', valor: N0.format(pc) + '%', rotulo: 'das conversas (' + inteiro(p.pessoas) + ')' }, { cor: 'var(--g3)', valor: N0.format(pa) + '%', rotulo: 'dos agendamentos (' + inteiro(p.agendamentos) + ')' }]
          .concat(temInv ? [{ cor: 'var(--g4)', valor: N0.format(pi) + '%', rotulo: 'do investimento (' + pfRs(p.invest || 0) + ')' }] : []),
          nota: ef !== null ? 'Transforma a sua fatia de conversas em ' + N1.format(ef) + 'x essa fatia em agendamentos.' : 'Menos de 5 conversas: sem comparação.' };
      });
      return el;
    }))
  ];
}
function pfGraficos(d) {
  var tudo = pfTudo(d), todos = tudo.todos, T = tudo.T;
  var comConv = todos.filter(function (p) { return p.a && p.pessoas > 0; });
  if (comConv.length < 2) return null;
  var mapa = bolhas({
    pontos: comConv.map(function (p) { return { x: p.pessoas, y: Math.min(100, p.conv || 0), r: p.projecao, nome: pfCurto(p.nome), pk: p }; }),
    cor: 'var(--g1)', quadrantes: true, rotuloX: 'Conversas no período', rotuloY: 'Conversão (%)', yPct: true,
    aria: 'Mapa de desempenho dos anúncios: conversas no eixo horizontal, conversão no vertical, tamanho da bolha = projeção de receita',
    dica: function (pt) {
      var p = pt.pk;
      return [{ valor: inteiro(p.pessoas), rotulo: 'conversas' }, { valor: inteiro(p.agendamentos), rotulo: 'agendamentos' }, { valor: p.conv === null ? '–' : N0.format(p.conv) + '%', rotulo: 'conversão' }, { valor: pfRs(p.projecao), rotulo: 'projeção' }]
        .concat(p.cpa !== null ? [{ valor: pfRs(p.cpa), rotulo: 'custo por agendamento' }] : []);
    }
  });
  return h('div', { class: 'g12', id: 'pf-graf' }, [
    blocoCartao('Mapa de desempenho', 'Cada bolha é um anúncio: mais à direita, mais conversas; mais alto, mais conversão; maior, mais projeção de receita. As linhas tracejadas são a média dos anúncios.', mapa, 7),
    blocoCartao('Onde está o resultado', 'Fatia de cada anúncio nas conversas e nos agendamentos' + (T.invest > 0 ? ' e no investimento' : '') + '. O número à direita mostra quantas vezes a fatia de conversas vira fatia de agendamentos (acima de 1x: rende mais que a média).', pfParticipacao(todos, T), 5)
  ]);
}

/* ------------------------------------------------------------------ resumo no topo da gaveta do anúncio */
function pfColunas(serie, de, umDia) {
  var n = serie.length, W = 600, H = 64, max = Math.max.apply(null, serie.concat([1])), bw = W / n;
  var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'pf-colunas', role: 'img', 'aria-label': 'Conversas ' + (umDia ? 'por hora' : 'por dia') + ', no máximo ' + max }, serie.map(function (v, i) {
    var hh = v ? Math.max(2, v / max * (H - 4)) : 0;
    return sv('rect', { x: (i * bw + bw * 0.15).toFixed(1), y: (H - hh).toFixed(1), width: (bw * 0.7).toFixed(1), height: hh.toFixed(1), style: 'fill:var(--g1)' });
  }));
  svg.addEventListener('pointermove', function (e) {
    var r = svg.getBoundingClientRect(), i = Math.min(n - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * n)));
    mostrarTip(e.clientX, e.clientY, { titulo: umDia ? String(i).padStart(2, '0') + 'h' : dBRfull(pfSomaDias(de, i)).slice(0, 5), linhas: [{ valor: inteiro(serie[i]), rotulo: serie[i] === 1 ? 'conversa' : 'conversas' }] });
  });
  svg.addEventListener('pointerleave', esconderTip);
  return svg;
}
function pfResumoAnuncio(a) {
  if (!PF.d) return null;
  var tudo = pfTudo(PF.d), T = tudo.T, p = tudo.todos.filter(function (x) { return x.nome === a.titulo; })[0];
  if (!p) return null;
  var s = pfSinal(p, T), umDia = PF.d.desde === PF.d.ate;
  var k = function (rot, val, sub) { return h('div', { class: 'pf-k' }, [h('span', { text: rot }), h('b', { text: val }), sub ? h('small', { text: sub }) : null]); };
  return h('div', { class: 'pf-res' }, [
    h('div', { class: 'pf-res-top' }, [pfSelo(s), h('span', { class: 'pf-res-por', text: s.por })]),
    h('div', { class: 'pf-ks' }, [
      k('Conversas', inteiro(p.pessoas), p.partConv === null ? '' : N0.format(p.partConv) + '% do total'),
      k('Agendamentos', inteiro(p.agendamentos), inteiro(p.agendaram) + (p.agendaram === 1 ? ' conversa agendou' : ' conversas agendaram')),
      k('Conversão', p.conv === null ? '–' : N0.format(p.conv) + '%', T.conv === null ? '' : 'média dos anúncios ' + N0.format(T.conv) + '%'),
      k('Projeção', pfRs(p.projecao), p.ticket === null ? '' : 'ticket médio ' + pfRs(p.ticket)),
      k('Efetivada', pfRs(p.receita), p.efetivado === null ? '' : N0.format(p.efetivado) + '% da projeção'),
      k('Tempo até agendar', pfTempo(p.tempoMed), p.tempos.length ? 'mediana de ' + p.tempos.length : ''),
      p.comparec !== null ? k('Comparecimento', N0.format(p.comparec) + '%', inteiro(p.comp) + ' de ' + inteiro(p.comp + p.faltas)) : null,
      p.invest !== null ? k('Investimento', pfRs(p.invest), p.invParcial ? 'informado em ' + p.invDias + ' dias' : 'no período') : null,
      p.cpa !== null ? k('Custo/agendamento', pfRs(p.cpa), T.cpaRef ? 'média ' + pfRs(T.cpaRef) : '') : null,
      p.roas !== null ? k('ROAS', N1.format(p.roas) + 'x', 'projetado ' + N1.format(p.roasProj) + 'x') : null
    ]),
    p.serie.length > 1 && soma(p.serie) ? h('div', { class: 'pf-res-serie' }, [h('small', { text: umDia ? 'Conversas por hora' : 'Conversas por dia' }), pfColunas(p.serie, PF.d.desde, umDia)]) : null
  ]);
}

/* ------------------------------------------------------------------ investimento: tela para informar o valor usado */
function pfAbrirInvest() {
  var d = PF.d; if (!d) return;
  if (!PF.inv) { aviso(PF.invErro ? 'Não consegui ler o investimento (' + PF.invErro + '). Tento de novo.' : 'Ainda carregando o investimento; tente de novo em instantes.', 'erro'); pfCarregarInvest(true); return; }
  var de = d.desde, ate = d.ate, nDias = pfDias(de, ate), vistos = {}, lista = [];
  (d.anuncios || []).forEach(function (a) { var k = pfChave(a.titulo); if (!vistos[k]) { vistos[k] = 1; lista.push({ titulo: a.titulo, etiqueta: a.etiqueta, pessoas: a.pessoas }); } });
  PF.inv.itens.forEach(function (l) { if (l.ate >= de && l.de <= ate && !vistos[l.chave]) { vistos[l.chave] = 1; lista.push({ titulo: l.titulo, etiqueta: null, pessoas: 0 }); } });
  var campos = [];
  var linhas = lista.map(function (x) {
    var k = pfChave(x.titulo), atual = pfInvest(k, de, ate);
    var exato = PF.inv.itens.filter(function (l) { return l.chave === k && l.de === de && l.ate === ate; })[0];
    var orig = exato ? pfNumBR(exato.valor) : '';
    var inp = h('input', { class: 'in pf-inv-in', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: atual ? pfNumBR(atual.valor) : '0,00', value: orig || null, 'aria-label': 'Valor usado em ' + x.titulo });
    campos.push({ titulo: x.titulo, inp: inp, orig: orig });
    return h('tr', null, [
      h('td', null, h('div', { class: 'fn-anuncio' }, [h('b', { text: x.titulo }), h('div', { class: 'fn-anuncio-s' }, [x.etiqueta ? h('span', { class: 'fn-selo', text: x.etiqueta }) : null, h('small', { text: inteiro(x.pessoas) + (x.pessoas === 1 ? ' conversa' : ' conversas') + ' no período' })])])),
      h('td', { class: 'dir' }, atual ? h('div', { class: 'fn-p pf-inv-atual' }, [h('b', { text: reais(atual.valor) }), h('small', { class: 'fn-p-mut', text: atual.dias < nDias ? 'informado em ' + atual.dias + ' de ' + nDias + ' dias' : 'período completo' })]) : h('span', { class: 'fn-p-mut', text: 'não informado' })),
      h('td', { class: 'dir' }, h('label', { class: 'pf-inv-campo' }, [h('span', { text: 'R$' }), inp]))
    ]);
  });
  var salvando = false;
  var btSalvar = botao('Salvar investimento', 'pri', salvar);
  var m = modal({
    titulo: 'Investimento dos anúncios',
    sub: 'Valor usado de ' + textoPeriodo(de, ate) + ' (o período escolhido na tela)',
    largura: 880,
    corpo: [
      h('div', { class: 'pf-inv-ajuda' }, [ico('alert', 16), h('span', { text: 'No Gerenciador de Anúncios, escolha as mesmas datas e copie o "Valor usado" de cada anúncio. Em outros períodos entra a parte proporcional aos dias. Lançar de novo o mesmo intervalo substitui o valor; apagar o campo remove o valor deste intervalo; 0 = não gastou.' })]),
      lista.length ? h('div', { class: 'tbl-w' }, h('table', { class: 'tbl pf-inv-tab' }, [
        h('thead', null, h('tr', null, [h('th', { scope: 'col', text: 'Anúncio' }), h('th', { scope: 'col', class: 'dir', text: 'Na tela hoje' }), h('th', { scope: 'col', class: 'dir', text: 'Valor usado no período' })])),
        h('tbody', null, linhas)
      ])) : vazio('Nenhum anúncio neste período.'),
      PF.inv.atualizadoEm ? h('small', { class: 'fn-p-mut pf-inv-quem', text: 'Última alteração: ' + qDiaHora(PF.inv.atualizadoEm) + (PF.inv.por ? ' por ' + PF.inv.por : '') }) : null
    ],
    rodape: [botao('Cancelar', '', function () { m.fechar(); }), btSalvar]
  });
  function salvar() {
    if (salvando) return;
    var valores = [], erro = '';
    campos.forEach(function (c) {
      var t = c.inp.value.trim();
      if (erro || t === c.orig) return;
      if (!t) { if (c.orig) valores.push({ titulo: c.titulo, valor: null }); return; }
      var v = pfLerNum(t);
      if (v === null) { erro = 'Valor inválido em "' + c.titulo + '": use só números, ex.: 150,90'; c.inp.focus(); return; }
      valores.push({ titulo: c.titulo, valor: v });
    });
    if (erro) { aviso(erro, 'erro'); return; }
    if (!valores.length) { m.fechar(); return; }
    salvando = true; btSalvar.disabled = true;
    api('PUT', '/painel/receptivo/funil/investimentos', { de: de, ate: ate, valores: valores })
      .then(function (r) { PF.inv = { itens: r.itens || [], atualizadoEm: r.atualizadoEm || null, por: r.por || null }; PF.invEm = Date.now(); m.fechar(); aviso('Investimento salvo.', 'ok'); pfRedesenhar(); })
      .catch(function (e) { aviso('Não consegui salvar: ' + e.message, 'erro'); })
      .then(function () { salvando = false; btSalvar.disabled = false; });
  }
}

/* ------------------------------------------------------------------ CSV (Excel em português: ponto e vírgula e vírgula decimal) */
function pfCsv(todos, T) {
  var cols = ['pessoas', 'agendaram', 'agendamentos', 'conv', 'naoAgendaram', 'pagaram', 'atendidos', 'projecao', 'receita', 'efetivado', 'ticket', 'porConversa', 'invest', 'cpl', 'cpa', 'cpp', 'roas', 'roasProj', 'resultado', 'convSafra', 'tempoMed', 'comparec', 'faltas'];
  var rot = { agendaram: 'Conversas que agendaram', conv: 'Conversão (%)', efetivado: '% efetivada', convSafra: 'Safra que agendou (%)', comparec: 'Comparecimento (%)', tempoMed: 'Tempo até agendar (h)', roas: 'ROAS (x)', roasProj: 'ROAS projetado (x)' };
  var num = function (v, casas) { return v === null || v === undefined ? '' : (Math.round(v * Math.pow(10, casas)) / Math.pow(10, casas)).toFixed(casas).replace('.', ','); };
  var linhas = [['Anúncio', 'Etiqueta'].concat(cols.map(function (c) { return rot[c] || (PF_DEF[c] ? PF_DEF[c].rot : c); })).concat(['Principal motivo de não agendar', 'Sinal', 'Explicação do sinal'])];
  pfOrdenar(todos, T).forEach(function (p) {
    var s = pfSinal(p, T);
    linhas.push([p.nome, p.etiqueta || ''].concat(cols.map(function (c) { var t = PF_DEF[c] ? PF_DEF[c].tipo : 'int'; return num(p[c], t === 'int' ? 0 : 2); }))
      .concat([p.motivoTop ? p.motivoTop.nome + ' (' + p.motivoTop.n + ')' : '', s.txt, s.por]));
  });
  var txt = '\ufeff' + linhas.map(function (l) { return l.map(function (x) { x = String(x); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(';'); }).join('\r\n');
  var url = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  var a = h('a', { href: url, download: 'performance-anuncios-' + PF.d.desde + '-a-' + PF.d.ate + '.csv' });
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
`;

export const performanceCss = `
/* ---- Performance dos anúncios (ui-performance.ts) */
.pf-barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px}
.pf-barra .seg button{padding:6px 12px;font-size:12.5px;white-space:nowrap}
.pf-busca-w{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--card);border-radius:12px;padding:0 10px;color:var(--mut);min-width:220px;height:36px;box-sizing:border-box}
.pf-busca-w:focus-within{border-color:var(--line2);box-shadow:0 0 0 3px color-mix(in srgb,var(--cy) 18%,transparent)}
.pf-busca{border:0;outline:0;background:transparent;flex:1;min-width:0;color:var(--ink);font:inherit;font-size:13px}
.pf-esp{flex:1}
.pf-btn{padding:7px 12px;font-size:12.5px}
.pf-btn.on{border-color:color-mix(in srgb,var(--cy) 55%,var(--line2));background:color-mix(in srgb,var(--cy) 12%,var(--card))}
.pf-dests{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:10px;margin:0 0 16px}
.pf-dest{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:3px;padding:12px 14px 12px 16px;border-radius:14px;border:1px solid var(--line);background:var(--card);position:relative;overflow:hidden;min-width:0;--c:var(--g1)}
.pf-dest::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--c)}
.pf-dest:hover{border-color:var(--line2);background:var(--card2)}
.pf-dest:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.pf-dest.t-verde{--c:#16a34a}.pf-dest.t-azul{--c:#2563eb}.pf-dest.t-roxo{--c:#7c3aed}.pf-dest.t-teal{--c:#0d9488}.pf-dest.t-verm{--c:#dc2626}
.pf-dest-r{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--mut)}
.pf-dest-r svg{color:var(--c);flex:none}
.pf-dest-v{font:800 20px/1.15 "Segoe UI Variable Display","Segoe UI",system-ui;font-variant-numeric:tabular-nums;color:var(--ink)}
.pf-dest-n{font-size:12.5px;font-weight:650;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pf-dest-s{font-size:11.5px;color:var(--mut)}
.pf-tw{border:1px solid var(--line);border-radius:14px}
.pf-tab{min-width:960px}
.pf-tab th{font-size:10.5px;padding:10px 12px;vertical-align:bottom}
.pf-tab td{padding:11px 12px}
.pf-tab th.dir,.pf-tab td.dir{text-align:right}
.pf-ord{cursor:pointer;border-radius:6px;align-items:center}
.pf-ord:hover,.pf-ord.on{color:var(--ink)}
.pf-ord i{min-width:9px}
.pf-tab .pf-nome{position:sticky;left:0;z-index:1;background:var(--solid);box-shadow:1px 0 0 var(--line)}
.pf-tab tr.clic:hover td.pf-nome,.pf-tab tr.clic:focus-visible td.pf-nome{background:var(--solid2)}
.pf-anuncio{min-width:240px}
.pf-filho td.pf-nome{padding-left:34px}
.pf-grupo td{background:color-mix(in srgb,var(--ink) 3.5%,transparent)}
.pf-grupo td.pf-nome{background:var(--solid2)}
.pf-gnome{display:flex;flex-direction:column;gap:3px;min-width:240px}
.pf-gnome small{color:var(--mut);font-size:11.5px;margin-left:20px}
.pf-tog{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px}
.pf-tog i{font-style:normal;color:var(--mut);width:12px}
.pf-tog:focus-visible{outline:2px solid var(--acc);outline-offset:2px;border-radius:6px}
.pf-total td{background:var(--card2);border-top:1px solid var(--line2)}
.pf-total td.pf-nome{background:var(--solid2)}
.pf-cel{display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.pf-cel.esq{align-items:flex-start}
.pf-num{font-variant-numeric:tabular-nums;white-space:nowrap}
.pf-sub{display:block;font-size:11px;color:var(--mut);white-space:nowrap;font-weight:500}
.pf-parcial{color:#b45309}[data-theme="dark"] .pf-parcial{color:#fbbf24}
.pf-part{display:block;width:64px;height:4px;border-radius:99px;background:color-mix(in srgb,var(--ink) 9%,transparent);overflow:hidden}
.pf-part i{display:block;height:100%;border-radius:99px;background:var(--g1)}
.pf-bar{display:flex;align-items:center;gap:8px}
.pf-bar i{display:block;height:8px;border-radius:99px}
.pf-d{display:inline-flex;align-items:center;gap:2px;font-size:11px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.pf-d i{font-style:normal;font-size:9px}
.pf-d.bom{color:#15803d}.pf-d.ruim{color:#b91c1c}.pf-d.neutro,.pf-d.novo{color:var(--mut)}
[data-theme="dark"] .pf-d.bom{color:#4ade80}[data-theme="dark"] .pf-d.ruim{color:#f87171}
.pf-x.bom{color:#15803d}.pf-x.ruim{color:#b91c1c}
[data-theme="dark"] .pf-x.bom{color:#4ade80}[data-theme="dark"] .pf-x.ruim{color:#f87171}
.pf-sinal{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:750;white-space:nowrap;cursor:help}
.pf-sinal::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.pf-sinal.s-escalar{color:#15803d;background:color-mix(in srgb,#16a34a 13%,transparent)}
.pf-sinal.s-manter{color:#1d4ed8;background:color-mix(in srgb,#2563eb 11%,transparent)}
.pf-sinal.s-ajustar{color:#b45309;background:color-mix(in srgb,#f59e0b 16%,transparent)}
.pf-sinal.s-pausar{color:#b91c1c;background:color-mix(in srgb,#dc2626 11%,transparent)}
.pf-sinal.s-dados{color:var(--mut);background:color-mix(in srgb,var(--ink) 6%,transparent)}
[data-theme="dark"] .pf-sinal.s-escalar{color:#4ade80}[data-theme="dark"] .pf-sinal.s-manter{color:#93c5fd}[data-theme="dark"] .pf-sinal.s-ajustar{color:#fbbf24}[data-theme="dark"] .pf-sinal.s-pausar{color:#f87171}
.pf-tend{display:inline-flex;border-radius:6px}
.pf-tend .spark{width:96px;height:28px;display:block}
.pf-informar{border:0;background:transparent;padding:0;cursor:pointer;font:inherit;font-size:12px;font-weight:650;color:var(--cy);text-decoration:underline;text-underline-offset:2px}
.pf-motivo{display:flex;flex-direction:column;gap:2px;max-width:230px}
.pf-motivo b{font-size:12.5px;font-weight:650}
.pf-nota{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:12px;font-size:12px;color:var(--mut)}
.pf-nota b{color:var(--ink2)}
.pf-nota .pf-sinal{cursor:default;padding:2px 8px;font-size:11px}
.pf-nota-r{flex-basis:100%}
.pf-aviso{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 14px;margin:0 0 12px;border-radius:12px;border:1px dashed var(--line2);font-size:12.5px;color:var(--ink2)}
.pf-aviso span{flex:1;min-width:240px}
.pf-leg{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--ink2);margin:0 0 12px}
.pf-leg span{display:inline-flex;align-items:center;gap:6px}
.pf-leg i{width:10px;height:10px;border-radius:3px}
.pf-parts{display:flex;flex-direction:column;gap:10px}
.pf-part-l{display:flex;flex-direction:column;gap:4px;border-radius:10px;padding:5px 8px;margin:0 -8px}
.pf-part-l:hover,.pf-part-l:focus-visible{background:var(--card2);outline:none}
.pf-part-n{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:600}
.pf-part-n span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pf-ef{font-size:11.5px;color:var(--mut);font-variant-numeric:tabular-nums}.pf-ef.bom{color:#15803d}.pf-ef.ruim{color:#b91c1c}
[data-theme="dark"] .pf-ef.bom{color:#4ade80}[data-theme="dark"] .pf-ef.ruim{color:#f87171}
.pf-pbar{display:flex;align-items:center;gap:8px}
.pf-pbar-t{flex:1;height:6px;border-radius:99px;background:color-mix(in srgb,var(--ink) 7%,transparent);overflow:hidden}
.pf-pbar-t i{display:block;height:100%;border-radius:99px}
.pf-pbar small{width:34px;text-align:right;font-size:11px;color:var(--mut);font-variant-numeric:tabular-nums}
.pf-res{display:flex;flex-direction:column;gap:12px;margin:0 0 16px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.pf-res-top{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}
.pf-res-por{font-size:12.5px;color:var(--ink2);flex:1;min-width:240px}
.pf-ks{display:grid;grid-template-columns:repeat(auto-fill,minmax(136px,1fr));gap:8px}
.pf-k{display:flex;flex-direction:column;gap:1px;padding:8px 10px;border-radius:10px;background:var(--card2);min-width:0}
.pf-k span{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mut)}
.pf-k b{font:800 17px/1.25 "Segoe UI Variable Display","Segoe UI",system-ui;font-variant-numeric:tabular-nums}
.pf-k small{font-size:11px;color:var(--mut)}
.pf-res-serie small{font-size:11px;color:var(--mut)}
.pf-colunas{display:block;width:100%;height:64px;margin-top:4px;cursor:crosshair}
.pf-inv-ajuda{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--cy) 8%,transparent);font-size:12.5px;color:var(--ink2);margin:0 0 12px}
.pf-inv-ajuda svg{flex:none;margin-top:2px}
.pf-inv-campo{display:inline-flex;align-items:center;gap:6px}
.pf-inv-campo span{color:var(--mut);font-size:12.5px}
.pf-inv-in{width:130px;text-align:right;font-variant-numeric:tabular-nums}
.pf-inv-atual{align-items:flex-end}
.pf-inv-quem{display:block;margin-top:10px}
@media (max-width:760px){.pf-busca-w{min-width:0;flex:1 1 100%}.pf-esp{display:none}.pf-dests{grid-template-columns:repeat(2,minmax(0,1fr))}.pf-dest-v{font-size:17px}
/* celular: a coluna fixa do nome fica estreita (o nome quebra em linhas) para os números aparecerem ao rolar para o lado */
.pf-tab .pf-nome{width:140px;max-width:140px}.pf-tab .pf-nome .fn-anuncio{min-width:0}.pf-tab .pf-nome .fn-anuncio>b{font-size:12.5px;line-height:1.3}
.pf-tab .pf-nome .fn-selo{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pf-filho td.pf-nome{padding-left:18px}}
`;
