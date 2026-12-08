/* Automações de tráfego (navegador). A casca da V2 chama CLX_TRAFEGO.montar(espaço, {toast}): a tela vive num nó só, que é recolocado
   a cada pintura da casca, então o que a pessoa está digitando não se perde. Usa as cores (variáveis CSS) da V2. */
(() => {
  if (window.CLX_TRAFEGO) return;
  const API = '/painel/receptivo/trafego/';
  const raiz = document.createElement('div');
  raiz.className = 'tf';
  let avisar = () => {};
  const T = { aba: 'comando', d: null, erro: null, lendo: false, ocupado: '', plano: null, passo: 1, b: null, fim: false, ver: 0, confirma: null };
  const NOVO = () => ({ servico: '', preco: '', unidades: [], orcamentoDia: 30, dias: 14, idadeMin: 18, idadeMax: 65, genero: 'todos', raioKm: 15, diferenciais: '' });

  /* ------------------------------------------------------------------ utilidades */
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const n0 = (v) => Math.round(v || 0).toLocaleString('pt-BR');
  const rs = (v) => (v == null ? 'sem dado' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 }));
  const pc = (v) => (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const quando = (iso) => { const d = new Date(iso); return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às'); };
  const ICO = {
    pausar: 'M8 5v14M16 5v14', reduzir: 'M4 7l7 7 4-4 5 6M20 11v5h-5', aumentar: 'M4 17l7-7 4 4 5-6M20 13V8h-5', criativo: 'M4 5h16v14H4zM8 14l3-3 3 3 2-2 4 4', atendimento: 'M4 5h16v11H9l-5 4z',
    destaque: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', criar: 'M12 5v14M5 12h14', alerta: 'M12 4l9 16H3zM12 10v4M12 17h.01', ok: 'M5 12l5 5 9-11', x: 'M6 6l12 12M18 6L6 18', raio: 'M13 3L5 14h6l-1 7 8-11h-6z', img: 'M4 5h16v14H4zM8 14l3-3 3 3 2-2 4 4',
  };
  const ico = (k, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICO[k] || ICO.raio}"/></svg>`;
  async function api(metodo, caminho, corpo) {
    let r;
    try { r = await fetch(API + caminho, { method: metodo, credentials: 'same-origin', cache: 'no-store', ...(corpo ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}) }); }
    catch { throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Sua sessão expirou. Entre de novo no painel.');
    if (!r.ok) throw new Error(j.mensagem || 'Não deu certo (erro ' + r.status + ').');
    return j;
  }
  async function ler() {
    if (T.lendo) return;
    T.lendo = true; T.erro = null;
    try { T.d = await api('GET', 'painel.json'); if (T.plano) T.plano = T.d.planos.find((p) => p.id === T.plano.id) || T.plano; } catch (e) { T.erro = e.message; }
    T.lendo = false; pintar();
    if (T.d && !T.vivo && Date.now() - Date.parse(T.d.fotoEm) > 180000) aoVivo();
  }
  /* os números guardados abrem a tela na hora; os de agora chegam depois, sem mexer no que a pessoa está digitando */
  async function aoVivo() {
    T.vivo = true; pintar();
    try { const d = await api('GET', 'painel.json?vivo=1'); if (T.aba === 'comando' || T.aba === 'campanhas') T.d = d; else Object.assign(T.d, { resumo: d.resumo, linhas: d.linhas, aviso: d.aviso, fotoEm: d.fotoEm }); } catch { /* fica com os guardados */ }
    T.vivo = false; if (T.aba === 'comando' || T.aba === 'campanhas') pintar();
  }
  /* uma ação por vez: o botão mostra o que está acontecendo e a tela relê no fim */
  async function agir(nome, fn, ok) {
    if (T.ocupado) return;
    T.ocupado = nome; pintar();
    try { const r = await fn(); T.ocupado = ''; if (ok) avisar(typeof ok === 'function' ? ok(r) : ok); await ler(); return r; }
    catch (e) { T.ocupado = ''; avisar(e.message); pintar(); }
  }

  /* ------------------------------------------------------------------ estilo */
  const css = document.createElement('style');
  css.textContent = `
.tf{display:grid;gap:18px}.tf h2{margin:0;font-size:17px;letter-spacing:-.02em}.tf h3{margin:0;font-size:15px}.tf p{margin:0}.tf .sub{font-size:13px}
.tf .tit{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}.tf .abas{display:flex;gap:4px;border-bottom:1px solid var(--line);overflow-x:auto}
.tf .aba{border:0;background:none;padding:10px 14px;font-weight:700;color:var(--mut);border-bottom:2px solid transparent;white-space:nowrap;flex:none}.tf .aba.on{color:var(--ink);border-color:var(--acc)}.tf .aba .qt{margin-left:6px;background:var(--acc);color:#fff;border-radius:99px;font-size:11px;padding:1px 7px}
.tf .btn[disabled]{opacity:.5;cursor:not-allowed}.tf .btn{--fc:var(--acc);flex:none}
.tf .cmd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;border-color:color-mix(in srgb,var(--rec) 30%,var(--line));background:radial-gradient(80% 140% at 0% 0%,color-mix(in srgb,var(--rec) 14%,transparent),transparent 65%),var(--panel)}
.tf .cmd .est{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;color:var(--mut);margin-bottom:6px}.tf .luz{width:9px;height:9px;border-radius:50%;background:var(--mut);flex:none}.tf .luz.on{background:var(--ok);box-shadow:0 0 0 4px color-mix(in srgb,var(--ok) 22%,transparent)}.tf .luz.eu{background:var(--warn);box-shadow:0 0 0 4px color-mix(in srgb,var(--warn) 22%,transparent)}
.tf .cmd .gr{font-size:clamp(20px,2.3vw,27px);font-weight:800;letter-spacing:-.03em;line-height:1.2;margin-bottom:6px}.tf .acoes{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.tf .k4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.tf .k4 .k{background:var(--panel);border:1px solid var(--line)}
.tf .duas{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;align-items:start}
.tf .dec{display:grid;grid-template-columns:38px minmax(0,1fr) auto;gap:14px;padding:14px 0;border-top:1px solid var(--line);align-items:start}.tf .dec:first-of-type{border-top:0}.tf .dec .i{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c)}.tf .dec b{display:block;line-height:1.35}.tf .dec .fz{font-size:13px;font-weight:600;margin-top:4px}.tf .dec .acoes{justify-content:flex-end;flex-direction:column;align-items:stretch;gap:4px}.tf .dec .acoes .btn{justify-content:center}.tf .dec .er{color:var(--acc);font-size:12.5px;margin-top:4px}
.tf .btn.pq{padding:6px 11px;font-size:12.5px}.tf .btn.lv{background:none;border-color:transparent;color:var(--mut)}
.tf .rk{display:grid;gap:12px;margin-top:12px}.tf .rk>div{display:grid;gap:5px}.tf .rk .l{display:flex;justify-content:space-between;gap:10px;font-size:13.5px}.tf .rk .l span:first-child{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tf .rk .l span:last-child{white-space:nowrap;flex:none}.tf .rk .br{height:8px;border-radius:99px;background:var(--panel2);overflow:hidden}.tf .rk .br i{display:block;height:100%;border-radius:99px;background:var(--rec);min-width:2px}.tf .rk .br i.top{background:var(--ok)}.tf .rk .br i.low{background:var(--warn)}
.tf .passos{display:flex;gap:8px;flex-wrap:wrap}.tf .passo{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;color:var(--mut);padding:6px 12px 6px 6px;border-radius:99px;border:1px solid var(--line);background:var(--panel)}.tf .passo i{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--panel2);font-style:normal;font-size:12px}.tf .passo.on{color:var(--ink);border-color:var(--acc)}.tf .passo.on i{background:var(--acc);color:#fff}.tf .passo.ok i{background:var(--ok);color:#fff}
.tf .form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}.tf .form .t{grid-column:1/-1}.tf .cp{display:grid;gap:5px;font-weight:700;font-size:13px;align-content:start}.tf .cp small{font-weight:500;color:var(--mut);font-size:12px}
.tf .in{width:100%;border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;font-weight:500}.tf textarea.in{resize:vertical;line-height:1.5}.tf .lin{display:flex;gap:8px;align-items:center;white-space:nowrap}.tf .opc{display:flex;gap:8px;flex-wrap:wrap}.tf .op{border:1px solid var(--line);background:var(--panel2);border-radius:99px;padding:7px 13px;font-weight:700;font-size:13px}.tf .op.on{border-color:var(--acc);color:var(--acc);background:var(--acc2)}
.tf .ideias{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}.tf .ideia{text-align:left;border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:13px 14px;display:grid;gap:3px;align-content:start}.tf .ideia:hover,.tf .ideia:focus-visible{border-color:var(--acc)}.tf .ideia small{color:var(--mut);font-size:12.5px;line-height:1.45}
.tf .rev{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:18px;align-items:start}.tf .abv{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.tf .ach{font-size:12.5px;border-radius:10px;padding:8px 11px;background:color-mix(in srgb,var(--acc) 9%,transparent);color:var(--ink);line-height:1.45}.tf .ach.av{background:var(--warnb)}.tf .ach.ok{background:var(--okb)}.tf .ach b{display:block}
.tf .fone{border:1px solid var(--line);border-radius:20px;overflow:hidden;background:var(--panel);position:sticky;top:14px}.tf .fone .cb{display:flex;align-items:center;gap:9px;padding:11px 13px;font-size:13px;line-height:1.25}.tf .fone .cb i{width:34px;height:34px;border-radius:50%;background:var(--acc);color:#fff;display:grid;place-items:center;font-style:normal;font-weight:800}.tf .fone .cb small{color:var(--mut);display:block;font-size:11.5px}.tf .fone .tx{padding:0 13px 11px;font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}.tf .fone .rd{color:var(--mut);font-size:11.5px}.tf .fone .ar{aspect-ratio:1;background:var(--panel2);display:grid;place-items:center;padding:22px;text-align:center;color:var(--mut);font-size:12.5px;line-height:1.5;gap:8px;align-content:center}.tf .fone .ar svg{margin:auto}.tf .fone .pe{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px 13px;background:var(--panel2)}.tf .fone .pe b{font-size:13.5px;line-height:1.3;display:block;overflow-wrap:anywhere}.tf .fone .pe small{color:var(--mut);font-size:12px}.tf .fone .pe span{background:var(--wa);color:#fff;border-radius:9px;padding:7px 11px;font-weight:800;font-size:12.5px;white-space:nowrap;flex:none}
.tf .chk{display:grid;gap:0}.tf .chk>div{display:grid;grid-template-columns:26px minmax(0,1fr);gap:10px;padding:10px 0;border-top:1px solid var(--line)}.tf .chk>div:first-child{border:0}.tf .chk i{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--panel2);color:var(--mut)}.tf .chk .ok i{background:var(--okb);color:var(--ok)}
.tf .reg{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:center;padding:13px 0;border-top:1px solid var(--line)}.tf .reg:first-of-type{border:0}.tf .reg input[type=number]{width:84px}.tf .sw2{width:42px;height:24px;border-radius:99px;border:0;background:var(--line);position:relative;flex:none;padding:0}.tf .sw2::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}.tf .sw2.on{background:var(--ok)}.tf .sw2.on::after{transform:translateX(18px)}
.tf .cp2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;padding:14px 0;border-top:1px solid var(--line)}.tf .cp2:first-of-type{border:0}.tf .vz{text-align:center;padding:26px 14px;display:grid;gap:8px;justify-items:center}.tf .cod{font-family:ui-monospace,Consolas,monospace;font-size:12.5px;background:var(--panel2);border-radius:7px;padding:2px 7px}.tf ol{margin:0;padding-left:20px;display:grid;gap:9px;line-height:1.55}.tf .hist{font-size:12.5px;color:var(--mut);display:grid;gap:6px}
.tf .fx{background:var(--warnb);border-radius:13px;padding:11px 14px;font-size:13.5px;line-height:1.5}.tf .dlg{position:fixed;inset:0;background:rgba(10,12,20,.55);z-index:60;display:grid;place-items:center;padding:20px}.tf .dlg>div{background:var(--panel);border:1px solid var(--line);border-radius:20px;padding:22px;width:min(440px,100%);display:grid;gap:12px}
.tf .sk{height:120px;border-radius:18px;background:var(--panel2);animation:tfp 1.2s ease-in-out infinite alternate}@keyframes tfp{to{opacity:.45}}@media(prefers-reduced-motion:reduce){.tf .sk{animation:none}}
@media(max-width:1080px){.tf .duas,.tf .rev{grid-template-columns:1fr}.tf .fone{position:static;max-width:340px}.tf .k4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.tf .cmd,.tf .form{grid-template-columns:1fr}.tf .dec{grid-template-columns:38px minmax(0,1fr)}.tf .dec .acoes{grid-column:2;justify-content:flex-start;flex-direction:row}.tf .reg{grid-template-columns:auto minmax(0,1fr)}.tf .reg .lin{grid-column:2}}`;
  document.head.appendChild(css);

  /* ------------------------------------------------------------------ comando */
  const COR = { pausar: 'var(--acc)', reduzir: 'var(--warn)', aumentar: 'var(--ok)', criativo: 'var(--orc)', atendimento: 'var(--warn)', destaque: 'var(--ok)', criar: 'var(--rec)', alerta: 'var(--warn)' };
  const abertas = () => T.d.decisoes.filter((x) => x.status === 'pendente' || x.status === 'erro');
  const bt = (acao, txt, o = {}) => `<button type="button" class="btn ${o.c || ''}" data-tf="${acao}" ${o.v !== undefined ? `data-v="${esc(o.v)}"` : ''} ${T.ocupado || o.off ? 'disabled' : ''} ${o.t ? `title="${esc(o.t)}"` : ''}>${T.ocupado === acao + (o.v ?? '') ? o.faz || 'Um momento…' : txt}</button>`;

  function decisao(x) {
    const adm = T.d.admin;
    const b = x.sugestao ? bt('ideia', 'Criar campanha', { v: x.id, c: 'pq p' }) : x.acao ? bt('aprova', 'Aprovar', { v: x.id, c: 'pq p', off: !adm, t: adm ? '' : 'Só um administrador aprova' }) : x.tipo === 'atendimento' ? bt('conversas', 'Ver conversas', { c: 'pq' }) : x.tipo === 'destaque' || x.tipo === 'criativo' ? bt('variar', 'Criar variação', { v: x.id, c: 'pq' }) : '';
    return `<div class="dec" style="--c:${COR[x.tipo] || 'var(--mut)'}"><span class="i">${ico(x.tipo)}</span><div><b>${esc(x.titulo)}</b><p class="sub">${esc(x.motivo)}</p><div class="fz">${esc(x.fazer)}</div>${x.erro ? `<div class="er">${esc(x.erro)}</div>` : ''}</div><div class="acoes">${b}${bt('dispensa', 'Dispensar', { v: x.id, c: 'pq lv' })}</div></div>`;
  }

  function comando() {
    const { config: c, resumo: r, linhas, ultima, meta } = T.d, ab = abertas(), e = r.economia;
    const est = c.modo === 'desligado' ? ['', 'IA desligada'] : c.modo === 'autonomo' ? ['on', 'IA agindo sozinha, dentro dos seus limites'] : ['eu', 'IA propõe, você aprova'];
    const frase = c.modo === 'desligado' ? 'A IA não está analisando seus anúncios.' : !ultima ? 'Pronta para a primeira análise.' : ab.length ? `${ab.length} ${ab.length === 1 ? 'decisão espera' : 'decisões esperam'} por você.` : 'Tudo certo por aqui. Nada pede sua atenção.';
    const base = linhas.filter((l) => l.pessoas >= 5), mx = Math.max(1, ...base.map((l) => (l.agendaram / l.pessoas) * 100)), media = r.pessoas ? (r.agendaram / r.pessoas) * 100 : 0;
    const feitas = T.d.decisoes.filter((x) => x.status === 'executada' || x.status === 'dispensada').slice(0, 5);
    return `<section class="card cmd"><div><div class="est"><span class="luz ${est[0]}"></span>${est[1]}</div><div class="gr">${frase}</div><p class="sub">${ultima ? `Última análise em ${quando(ultima.quando)}, com ${n0(ultima.linhas)} anúncios.${T.vivo ? ' Atualizando os números…' : ''}` : 'Ela olha cada anúncio dos últimos 30 dias, do clique até o pagamento na clínica.'}</p></div>
      <div class="acoes">${bt('analisa', 'Analisar agora', { faz: 'Analisando…', off: c.modo === 'desligado' })}${bt('nova', 'Nova campanha', { c: 'p' })}</div></section>
    ${T.d.aviso ? `<div class="fx">${esc(T.d.aviso)}</div>` : ''}
    <div class="k4"><div class="k"><div class="l">Conversas de anúncio</div><div class="v">${n0(r.pessoas)}</div><div class="s">últimos 30 dias</div></div>
      <div class="k"><div class="l">Agendaram</div><div class="v">${n0(r.agendaram)}</div><div class="s">${pc(media)} de quem chamou</div></div>
      <div class="k"><div class="l">Recebido na clínica</div><div class="v">${rs(r.receita)}</div><div class="s">${n0(r.pagaram)} ${r.pagaram === 1 ? 'pessoa pagou' : 'pessoas pagaram'}</div></div>
      ${r.gasto == null ? `<div class="k"><div class="l">Cada conversa já rendeu</div><div class="v">${rs(e.porConversa)}</div><div class="s">pagando mais que isso por conversa, a 1ª compra não cobre o anúncio</div></div>` : `<div class="k"><div class="l">Custo por agendamento</div><div class="v">${rs(r.custoAgendamento)}</div><div class="s">${rs(r.gasto)} investidos; cada um já rendeu ${rs(e.porAgendamento)}</div></div>`}</div>
    <div class="duas"><section class="card"><h2>O que a IA recomenda</h2>${ab.length ? ab.map(decisao).join('') : `<div class="vz"><b>${ultima ? 'Nenhuma recomendação agora' : 'Ainda não houve análise'}</b><p class="sub">${ultima ? 'Quando um anúncio pedir ajuste, aparece aqui com o motivo.' : 'Clique em Analisar agora: leva alguns segundos.'}</p></div>`}</section>
      <div style="display:grid;gap:18px"><section class="card"><h2>De cada 100 que chamam, quantos agendam</h2>${base.length ? `<div class="rk">${base.map((l) => { const t = (l.agendaram / l.pessoas) * 100; return `<div><div class="l"><span title="${esc(l.nome)}">${esc(l.nome)}</span><span><b>${pc(t)}</b> · ${n0(l.agendaram)} de ${n0(l.pessoas)}</span></div><div class="br"><i class="${t >= media * 1.3 ? 'top' : t < media * 0.75 ? 'low' : ''}" style="width:${(t / mx) * 100}%"></i></div></div>`; }).join('')}</div><p class="sub" style="margin-top:12px">Média: ${pc(media)}. Só entram anúncios com 5 conversas ou mais.</p>` : '<p class="sub" style="margin-top:8px">Nenhum anúncio com conversas suficientes no período.</p>'}</section>
      ${meta.le ? '' : `<section class="card"><h2>Falta ligar a conta da Meta</h2><p class="sub" style="margin:6px 0 12px">Sem ela, a IA já recomenda e escreve campanhas, mas não vê quanto foi gasto nem publica.</p>${bt('aba', 'Ver como conectar', { v: 'conexao' })}</section>`}
      ${feitas.length ? `<section class="card"><h3 style="margin-bottom:10px">O que já foi decidido</h3><div class="hist">${feitas.map((x) => `<div>${quando(x.fechadaEm)}: <b>${esc(x.titulo)}</b>, ${x.status === 'executada' ? 'feito' : 'dispensado'} por ${esc(x.fechadaPor)}</div>`).join('')}</div></section>` : ''}</div></div>`;
  }

  /* ------------------------------------------------------------------ criar campanha */
  const PASSOS = ['O que anunciar', 'Revisar anúncios', 'Colocar no ar'];
  const passos = () => `<div class="passos">${PASSOS.map((t, i) => `<span class="passo ${T.passo === i + 1 ? 'on' : T.passo > i + 1 ? 'ok' : ''}"><i>${T.passo > i + 1 ? ico('ok', 14) : i + 1}</i>${t}</span>`).join('')}</div>`;
  const campo = (id, rot, inp, dica) => `<label class="cp" for="tf-${id}">${rot}${inp}${dica ? `<small>${dica}</small>` : ''}</label>`;
  const entrada = (k, o = {}) => `<input class="in" id="tf-${k}" data-b="${k}" value="${esc(T.b[k])}" ${o.num ? 'inputmode="decimal"' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} maxlength="${o.max || 60}">`;
  const num = (v) => { const s = String(v ?? '').trim(); return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };

  function passo1() {
    const b = T.b, ideias = T.d.decisoes.filter((x) => x.status === 'pendente' && x.sugestao).slice(0, 4), tops = T.d.linhas.filter((l) => !l.planoId && l.agendaram >= 5).sort((x, y) => y.agendaram / y.pessoas - x.agendaram / x.pessoas).slice(0, 2);
    const cards = [...ideias.map((x) => ['ideia', x.id, x.alvo, x.motivo]), ...tops.map((l) => ['copia', l.nome, l.nome, `Já funciona: ${n0(l.agendaram)} de ${n0(l.pessoas)} agendaram. Testar novos ângulos.`])];
    return `${cards.length ? `<section style="display:grid;gap:10px"><h3>Ideias tiradas dos seus números</h3><div class="ideias">${cards.map(([a, v, t, m]) => `<button type="button" class="ideia" data-tf="${a}" data-v="${esc(v)}"><b>${esc(t)}</b><small>${esc(m)}</small></button>`).join('')}</div></section>` : ''}
    <section class="card"><div class="form">
      <div class="t">${campo('servico', 'O que vamos anunciar?', entrada('servico', { ph: 'Ex.: Consulta com dermatologista' }))}</div>
      ${campo('preco', 'Preço (opcional)', entrada('preco', { num: 1, ph: 'Ex.: 100', max: 12 }), 'A IA só usa o valor que você escrever aqui.')}
      <div class="cp">Onde este serviço é atendido?<div class="opc">${['Guamá', 'Telégrafo'].map((u) => `<button type="button" class="op ${b.unidades.includes(u) ? 'on' : ''}" data-tf="uni" data-v="${u}" aria-pressed="${b.unidades.includes(u)}">${u}</button>`).join('')}</div><small>Marque só o que o Clinilink confirma. O anúncio não cita outra unidade.</small></div>
      ${campo('orcamentoDia', 'Verba por dia (R$)', entrada('orcamentoDia', { num: 1, max: 8 }))}
      ${campo('dias', 'Por quantos dias', entrada('dias', { num: 1, max: 3 }), `<span id="tf-total">${totalTxt()}</span>`)}
      <div class="cp">Para quem<div class="opc">${[['todos', 'Todos'], ['feminino', 'Mulheres'], ['masculino', 'Homens']].map(([k, t]) => `<button type="button" class="op ${b.genero === k ? 'on' : ''}" data-tf="gen" data-v="${k}" aria-pressed="${b.genero === k}">${t}</button>`).join('')}</div></div>
      <div class="cp">Idade e distância<div class="lin"><input class="in" data-b="idadeMin" value="${esc(b.idadeMin)}" inputmode="numeric" aria-label="Idade mínima" maxlength="2"> a <input class="in" data-b="idadeMax" value="${esc(b.idadeMax)}" inputmode="numeric" aria-label="Idade máxima" maxlength="2"> anos, até <input class="in" data-b="raioKm" value="${esc(b.raioKm)}" inputmode="numeric" aria-label="Distância em quilômetros" maxlength="2"> km</div></div>
      <div class="t">${campo('diferenciais', 'Algo que a IA precisa saber? (opcional)', `<textarea class="in" id="tf-diferenciais" data-b="diferenciais" rows="2" maxlength="400" placeholder="Ex.: atende aos sábados, resultado no mesmo dia">${esc(b.diferenciais)}</textarea>`)}</div></div>
      <div class="acoes" style="justify-content:flex-end;margin-top:16px">${bt('sair', 'Cancelar', { c: 'lv' })}${bt('gera', 'Criar campanha com IA', { c: 'p', faz: 'A IA está escrevendo, até 1 minuto…' })}</div></section>`;
  }
  const totalTxt = () => { const t = num(T.b.orcamentoDia) * num(T.b.dias); return t ? `No máximo ${rs(t)} no período.` : ''; };

  const fechado = (p) => ['publicado', 'ativo', 'pausado'].includes(p.status) || !!(p.meta && p.meta.campanhaId);
  function passo2() {
    const p = T.plano, v = p.variacoes[T.ver] || p.variacoes[0], i = p.variacoes.indexOf(v), trava = fechado(p);
    const doAd = p.achados.filter((a) => a.onde.startsWith('Anúncio ' + (i + 1)) || a.onde.includes('WhatsApp')), ruins = p.achados.filter((a) => a.nivel === 'bloqueia').length;
    const dis = trava ? 'readonly' : '';
    return `<section class="card"><h2>${esc(p.nome)}</h2><p class="sub" style="margin-top:6px">${esc(p.estrategia)}</p>${p.publico ? `<p class="sub" style="margin-top:4px">${esc(p.publico)}</p>` : ''}</section>
    <div class="rev"><section class="card"><div class="abv">${p.variacoes.map((x, k) => `<button type="button" class="op ${k === i ? 'on' : ''}" data-tf="ver" data-v="${k}">${esc(x.angulo || 'Anúncio ' + (k + 1))}${p.achados.some((a) => a.nivel === 'bloqueia' && a.onde.startsWith('Anúncio ' + (k + 1))) ? ' ⚠' : ''}</button>`).join('')}</div>
      <div style="display:grid;gap:13px">${campo('titulo', 'Título', `<input class="in" id="tf-titulo" data-var="titulo" value="${esc(v.titulo)}" maxlength="60" ${dis}>`, `${v.titulo.length} de 40 letras`)}
      ${campo('texto', 'Texto', `<textarea class="in" id="tf-texto" data-var="texto" rows="6" maxlength="600" ${dis}>${esc(v.texto)}</textarea>`)}
      ${campo('descricao', 'Linha embaixo do título', `<input class="in" id="tf-descricao" data-var="descricao" value="${esc(v.descricao)}" maxlength="60" ${dis}>`)}
      ${campo('mensagem', 'Mensagem que a pessoa envia no WhatsApp', `<input class="in" id="tf-mensagem" data-pl="mensagemWhats" value="${esc(p.mensagemWhats)}" maxlength="120" ${dis}>`, 'O código da campanha entra sozinho no fim, para medir o resultado.')}
      ${doAd.length ? doAd.map((a) => `<div class="ach ${a.nivel === 'aviso' ? 'av' : ''}"><b>${a.nivel === 'bloqueia' ? 'Não pode ir ao ar' : 'Atenção'}${a.trecho ? ': “' + esc(a.trecho) + '”' : ''}</b>${esc(a.motivo)} (${esc(a.base)})</div>`).join('') : '<div class="ach ok"><b>Dentro das regras</b>Passou na conferência do CFM e da Meta. Ela ajuda, mas não substitui a avaliação do responsável técnico.</div>'}
      ${!trava && p.variacoes.length > 1 ? `<div>${bt('tira', 'Tirar este anúncio', { v: v.id, c: 'pq lv' })}</div>` : ''}</div></section>
      <div class="fone" role="img" aria-label="Prévia do anúncio">${previa(p, v)}</div></div>
    <div class="acoes" style="justify-content:flex-end">${bt('lista', 'Continuar depois', { c: 'lv' })}${trava ? bt('ir3', 'Continuar', { c: 'p' }) : bt('salva', 'Salvar e conferir')}${!trava ? (p.status === 'rascunho' ? bt('aprovaPlano', 'Aprovar textos', { c: 'p', off: ruins > 0, t: ruins ? 'Corrija os pontos marcados antes' : '' }) : bt('ir3', 'Continuar', { c: 'p' })) : ''}</div>`;
  }
  const previa = (p, v) => `<div class="cb"><i>C</i><div><b>Clinex</b><small>Patrocinado</small></div></div><div class="tx"><span id="pv-texto">${esc(v.texto)}</span>\n\n<span class="rd">${esc(T.d.identificacao.rodape || 'Aqui entra o registro da clínica e o diretor técnico (exigência do CFM).')}</span></div>
    <div class="ar">${ico('img', 30)}${v.imagemHash ? '<b>Imagem enviada</b>' : `<b>Sugestão de imagem</b>${esc(v.arte)}`}</div><div class="pe"><div><b id="pv-titulo">${esc(v.titulo)}</b><small id="pv-descricao">${esc(v.descricao)}</small></div><span>WhatsApp</span></div>`;

  function passo3() {
    const p = T.plano, c = T.d.config, adm = T.d.admin, falta = p.checklist.filter((x) => !x.ok), total = p.briefing.orcamentoDia * p.briefing.dias;
    const origem = location.origin + '/c/' + p.codigo + '?d=wa', semMeta = !T.d.meta.publica;
    const itens = fechado(p) ? [] : p.checklist;
    return `<div class="duas"><section class="card"><h2>${p.status === 'ativo' ? 'No ar' : fechado(p) ? 'Publicada, sem gastar' : 'O que falta para ir ao ar'}</h2>
      ${itens.length ? `<div class="chk" style="margin-top:8px">${itens.map((x) => `<div class="${x.ok ? 'ok' : ''}"><i>${x.ok ? ico('ok', 14) : ''}</i><div><b>${esc(x.texto)}</b>${x.como ? `<p class="sub">${esc(x.como)}</p>` : ''}</div></div>`).join('')}</div>` : `<p class="sub" style="margin-top:6px">${p.status === 'ativo' ? 'A IA acompanha e avisa quando precisar de ajuste.' : 'A campanha está pronta na Meta, pausada. Nada é cobrado até você ativar.'}</p>`}
      ${T.d.meta.publica && !fechado(p) ? `<div style="display:grid;gap:8px;margin-top:14px"><h3>Imagens</h3>${p.variacoes.map((v) => `<div class="cp2" style="padding:8px 0"><div><b>${esc(v.angulo)}</b><p class="sub">${v.imagemHash ? 'Imagem enviada' : esc(v.arte)}</p></div><label class="btn pq">${T.ocupado === 'img' + v.id ? 'Enviando…' : v.imagemHash ? 'Trocar' : 'Escolher'}<input type="file" accept="image/jpeg,image/png" data-img="${esc(v.id)}" hidden></label></div>`).join('')}</div>` : ''}
      <div class="acoes" style="margin-top:16px">${p.status === 'aprovado' ? bt('publica', 'Publicar pausada na Meta', { c: 'p', faz: 'Publicando…', off: falta.length > 0 || !adm, t: !adm ? 'Só um administrador publica' : falta.length ? 'Complete os itens acima' : '' }) : ''}
        ${p.status === 'publicado' || p.status === 'pausado' ? bt('pedeAtivar', 'Ativar campanha', { c: 'p', off: !adm, t: adm ? '' : 'Só um administrador ativa' }) : ''}${p.status === 'ativo' ? bt('pausa', 'Pausar agora', { faz: 'Pausando…' }) : ''}${falta.some((x) => x.id === 'identificacao' || x.id === 'limites') && !fechado(p) ? bt('aba', 'Abrir Regras e limites', { v: 'regras' }) : ''}</div></section>
    <div style="display:grid;gap:18px"><section class="card"><h3>Resumo</h3><div class="lst" style="margin-top:6px"><div class="li"><span>Verba</span><b>${rs(p.briefing.orcamentoDia)} por dia</b></div><div class="li"><span>Duração</span><b>${n0(p.briefing.dias)} dias</b></div><div class="li"><span>Gasto máximo</span><b>${rs(total)}</b></div><div class="li"><span>Público</span><b>${{ todos: 'Todos', feminino: 'Mulheres', masculino: 'Homens' }[p.briefing.genero]}, ${p.briefing.idadeMin} a ${p.briefing.idadeMax} anos, ${p.briefing.raioKm} km</b></div><div class="li"><span>Teto por dia</span><b>${c.tetoDia == null ? 'não definido' : rs(c.tetoDia)}</b></div></div></section>
      ${semMeta && p.codigo ? `<section class="card"><h3>Publicar por fora, agora</h3><p class="sub" style="margin:4px 0 12px">Enquanto a Meta não está conectada, dá para montar o anúncio no Gerenciador com estes textos. Usando este link ou este código, o resultado aparece aqui.</p><div class="lin"><input class="in" readonly value="${esc(origem)}" aria-label="Link rastreado">${bt('copia1', 'Copiar link', { v: origem, c: 'pq' })}</div><div class="acoes" style="margin-top:10px">${bt('copiaTudo', 'Copiar todos os textos', { c: 'pq' })}</div></section>` : ''}
      ${p.palavras.length ? `<section class="card"><h3>Para usar no Google Ads</h3><p class="sub" style="margin:4px 0 8px">${p.palavras.map(esc).join(', ')}</p><p class="sub"><b>Excluir:</b> ${p.negativas.map(esc).join(', ')}</p></section>` : ''}</div></div>
    <div class="acoes" style="justify-content:space-between">${bt('ir2', 'Voltar aos anúncios', { c: 'lv' })}${bt('lista', 'Ver todas as campanhas')}</div>`;
  }
  const criar = () => passos() + (T.passo === 1 || !T.plano ? passo1() : T.passo === 2 ? passo2() : passo3());

  /* ------------------------------------------------------------------ campanhas */
  const ST = { rascunho: ['Rascunho', 'n'], aprovado: ['Textos aprovados', 'b'], publicado: ['Pronta, pausada', 'w'], ativo: ['No ar', 'r'], pausado: ['Pausada', 'w'] };
  function campanhas() {
    const ps = T.d.planos;
    if (!ps.length) return `<section class="card vz"><h2>Nenhuma campanha ainda</h2><p class="sub">Diga o que quer anunciar e a IA escreve os anúncios, o público e a mensagem do WhatsApp.</p>${bt('nova', 'Criar a primeira', { c: 'p' })}</section>`;
    return `<section class="card">${ps.map((p) => { const l = T.d.linhas.find((x) => x.planoId === p.id), st = ST[p.status] || [p.status, 'n']; return `<div class="cp2"><div><b>${esc(p.nome)}</b> <span class="pill ${st[1]}">${st[0]}</span><p class="sub">${esc(p.briefing.servico)} · ${rs(p.briefing.orcamentoDia)} por dia, ${n0(p.briefing.dias)} dias${p.codigo ? ` · código <span class="cod">${esc(p.codigo)}</span>` : ''}</p>${l ? `<p class="sub">${n0(l.pessoas)} conversas, ${n0(l.agendaram)} agendaram, ${rs(l.receita)} recebidos${l.gasto == null ? '' : `, ${rs(l.gasto)} gastos`}</p>` : ''}</div><div class="acoes">${bt('abre', p.status === 'rascunho' ? 'Revisar' : 'Abrir', { v: p.id, c: 'pq' })}${p.status === 'ativo' ? bt('pausa', 'Pausar', { v: p.id, c: 'pq' }) : bt('pedeArq', 'Arquivar', { v: p.id, c: 'pq lv' })}</div></div>`; }).join('')}</section>`;
  }

  /* ------------------------------------------------------------------ regras e limites */
  function regras() {
    const c = T.d.config, adm = T.d.admin, d = adm ? '' : 'disabled', pub = T.d.meta.publica;
    const val = (v) => (v == null ? '' : String(v).replace('.', ','));
    const M = [['desligado', 'Desligada', 'Não analisa e não recomenda.'], ['aprovacao', 'Com aprovação', 'Analisa 4 vezes por dia e propõe. Nada muda sem você.'], ['autonomo', 'Sozinha', 'Pausa e ajusta a verba das campanhas que ela criou, sempre abaixo dos tetos.']];
    const i = c.identificacao;
    return `${adm ? '' : '<div class="fx">Só administradores mudam as regras. Você pode ver como está.</div>'}
    <section class="card"><h2>Como a IA trabalha</h2><div class="ideias" style="margin-top:12px">${M.map(([k, t, s]) => `<button type="button" class="ideia" data-tf="modo" data-v="${k}" aria-pressed="${c.modo === k}" ${d} style="${c.modo === k ? 'border-color:var(--acc);background:var(--acc2)' : ''}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>${pub ? '' : '<p class="sub" style="margin-top:10px">Para trabalhar sozinha, ela precisa da conta da Meta conectada e dos limites abaixo.</p>'}</section>
    <section class="card"><h2>Seus limites</h2><p class="sub" style="margin:4px 0 14px">A IA nunca passa daqui, em nenhum modo.</p><div class="form">
      ${campo('tetoDia', 'Teto por dia (R$)', `<input class="in" id="tf-tetoDia" data-cf="tetoDia" inputmode="decimal" value="${val(c.tetoDia)}" placeholder="Ex.: 100" ${d}>`, 'Soma de todas as campanhas no ar.')}
      ${campo('tetoMes', 'Teto por mês (R$)', `<input class="in" id="tf-tetoMes" data-cf="tetoMes" inputmode="decimal" value="${val(c.tetoMes)}" placeholder="Ex.: 3000" ${d}>`, 'Chegou nele, tudo é pausado.')}
      ${campo('metaAgendamento', 'Quanto aceita pagar por agendamento (R$)', `<input class="in" id="tf-metaAgendamento" data-cf="metaAgendamento" inputmode="decimal" value="${val(c.metaAgendamento)}" placeholder="Ex.: 35" ${d}>`, T.d.resumo.economia.porAgendamento ? `Nos últimos 30 dias, cada agendamento de anúncio já rendeu ${rs(T.d.resumo.economia.porAgendamento)}.` : '')}
      ${campo('passoVerba', 'Quanto pode mudar a verba de uma vez (%)', `<input class="in" id="tf-passoVerba" data-cf="passoVerba" inputmode="numeric" value="${val(c.passoVerba)}" ${d}>`, 'E espera 3 dias entre uma mudança e outra.')}</div></section>
    <section class="card"><h2>Identificação nos anúncios</h2><p class="sub" style="margin:4px 0 14px">O CFM exige em todo material de divulgação (Resolução 2.336/2023, art. 5º). Entra sozinha no fim de cada anúncio.</p><div class="form">
      ${[['clinica', 'Nome da clínica', 'Clínica Clinex'], ['registroCrm', 'Registro da clínica no CRM', 'Ex.: CRM-PA 0000'], ['diretor', 'Diretor técnico', 'Ex.: Dr. Nome Completo'], ['crmDiretor', 'CRM do diretor', 'Ex.: CRM-PA 00000'], ['rqeDiretor', 'RQE do diretor (se tiver)', 'Ex.: RQE 0000']].map(([k, t, ph]) => campo('id-' + k, t, `<input class="in" id="tf-id-${k}" data-id="${k}" value="${esc(i[k])}" placeholder="${ph}" maxlength="100" ${d}>`)).join('')}</div></section>
    <section class="card"><h2>O que ela vigia</h2>${T.d.regras.map((r) => { const x = c.regras[r.id]; return `<div class="reg"><button type="button" class="sw2 ${x.ativa ? 'on' : ''}" data-tf="liga" data-v="${r.id}" role="switch" aria-checked="${x.ativa}" aria-label="${esc(r.nome)}" ${d}></button><div><b>${esc(r.nome)}</b><p class="sub">${esc(r.texto.replace(/\bN\b/g, String(x.valor).replace('.', ',')))}${r.precisaMeta && !T.d.meta.le ? ' <b>Precisa da Meta conectada.</b>' : ''}</p></div><label class="lin sub"><input class="in" type="number" data-rg="${r.id}" value="${x.valor}" min="${r.min}" max="${r.max}" step="any" aria-label="${esc(r.nome)}: valor" ${d}> ${esc(r.unidade)}</label></div>`; }).join('')}</section>
    ${adm ? `<div class="acoes" style="justify-content:flex-end">${bt('salvaCfg', 'Salvar regras e limites', { c: 'p', faz: 'Salvando…' })}</div>` : ''}`;
  }

  /* ------------------------------------------------------------------ conexão */
  function conexao() {
    const m = T.d.meta;
    return `<div class="duas"><section class="card"><h2>${m.publica ? 'Meta conectada' : 'Conectar a conta da Meta'}</h2><p class="sub" style="margin:4px 0 8px">Facebook e Instagram. Com ela, a IA vê o gasto, publica e ajusta as campanhas.</p>
      <div class="chk">${m.variaveis.map((v) => `<div class="${v.ok ? 'ok' : ''}"><i>${v.ok ? ico('ok', 14) : ''}</i><div><b class="cod">${esc(v.nome)}</b><p class="sub" style="margin-top:3px">${esc(v.oque)}</p></div></div>`).join('')}</div>${m.le ? `<div class="acoes" style="margin-top:12px">${bt('testa', 'Testar conexão', { faz: 'Testando…', off: !T.d.admin })}</div>` : ''}</section>
      <section class="card"><h2>Passo a passo</h2><ol style="margin-top:12px"><li>No <b>Gerenciador de Negócios</b> da Meta, abra Configurações e crie um <b>usuário do sistema</b> com perfil de administrador.</li><li>Dê a ele acesso à <b>conta de anúncios</b> e à <b>página</b> da Clinex.</li><li>Gere um <b>token</b> com as permissões da lista ao lado.</li><li>Na Vercel, cadastre as três variáveis e publique de novo. Não mande o token por mensagem.</li><li>Volte aqui e clique em <b>Testar conexão</b>.</li></ol></section></div>
    <section class="card"><h2>O que a IA pode e não pode</h2><div class="chk" style="margin-top:8px">${['Só mexe nas campanhas que ela mesma criou. As que já existem na conta, ela só lê.', 'Toda campanha nasce pausada. Quem ativa é um administrador, vendo o valor.', 'O público é só por lugar, idade e gênero. Nenhum dado de paciente vai para a Meta nem para a IA que escreve.'].map((t) => `<div class="ok"><i>${ico('ok', 14)}</i><div>${t}</div></div>`).join('')}</div></section>`;
  }

  /* ------------------------------------------------------------------ pintura */
  const ABAS = [['comando', 'Comando'], ['campanhas', 'Campanhas'], ['regras', 'Regras e limites'], ['conexao', 'Conexão']];
  function dialogo() {
    const x = T.confirma;
    if (!x) return '';
    return `<div class="dlg" data-tf="fecha"><div role="dialog" aria-modal="true" aria-label="${esc(x.t)}"><h2>${esc(x.t)}</h2><p>${esc(x.s)}</p><div class="acoes" style="justify-content:flex-end">${bt('fecha', 'Cancelar', { c: 'lv' })}${bt(x.a, x.b, { v: x.v, c: 'p' })}</div></div></div>`;
  }
  function pintar() {
    const foco = document.activeElement && raiz.contains(document.activeElement) ? document.activeElement.id : '';
    const topo = `<div class="tit"><div><h1>Automações de tráfego</h1><p class="sub" style="font-size:14.5px">A IA cria, acompanha e ajusta seus anúncios pelo que importa: paciente agendado e atendido.</p></div></div>`;
    if (!T.d) { raiz.innerHTML = topo + (T.erro ? `<section class="card vz"><h2>Não consegui abrir</h2><p class="sub">${esc(T.erro)}</p>${bt('reler', 'Tentar de novo')}</section>` : '<div class="sk"></div><div class="sk"></div>'); return; }
    const na = T.aba === 'criar' ? 'campanhas' : T.aba, q = abertas().length;
    raiz.innerHTML = topo + `<div class="abas" role="tablist">${ABAS.map(([k, t]) => `<button type="button" role="tab" class="aba ${na === k ? 'on' : ''}" aria-selected="${na === k}" data-tf="aba" data-v="${k}">${t}${k === 'comando' && q ? `<span class="qt">${q}</span>` : ''}</button>`).join('')}</div>` + (T.erro ? `<div class="fx">${esc(T.erro)}</div>` : '') + ({ comando, campanhas, regras, conexao, criar }[T.aba])() + dialogo();
    if (foco) { const el = document.getElementById(foco); if (el && raiz.contains(el)) el.focus({ preventScroll: true }); }
  }

  /* ------------------------------------------------------------------ ações */
  const abrirCriar = (b) => { T.aba = 'criar'; T.passo = 1; T.plano = null; T.ver = 0; T.b = { ...NOVO(), ...b }; pintar(); scrollTo(0, 0); };
  const precoDe = (t) => { const m = /R\$ ?([\d.]+(?:,\d{1,2})?)/.exec(t); return m ? m[1].replace(/\./g, '') : ''; };
  const semPreco = (t) => t.replace(/\s*por\s*R\$.*$/i, '').trim();
  const dec = (id) => T.d.decisoes.find((x) => x.id === id);
  const planoTela = () => ({ mensagemWhats: T.plano.mensagemWhats, variacoes: T.plano.variacoes.map((v) => ({ id: v.id, titulo: v.titulo, texto: v.texto, descricao: v.descricao })) });
  const copiar = (t, ok) => (navigator.clipboard ? navigator.clipboard.writeText(t).then(() => avisar(ok), () => avisar('Não consegui copiar.')) : avisar('Não consegui copiar.'));
  async function imagem(arq) {
    const bmp = await createImageBitmap(arq).catch(() => { throw new Error('Não consegui abrir esta imagem. Use JPG ou PNG.'); });
    const k = Math.min(1, 1080 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    if (Math.min(bmp.width, bmp.height) < 500) throw new Error('A imagem é pequena demais. Use pelo menos 600 por 600 pontos.');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.88).split(',')[1];
  }
  const A = {
    reler: () => { T.erro = null; pintar(); ler(); }, fecha: () => { T.confirma = null; pintar(); },
    aba: (v) => { T.aba = v; pintar(); scrollTo(0, 0); }, nova: () => abrirCriar({}), sair: () => A.aba('comando'), lista: () => { A.aba('campanhas'); ler(); },
    analisa: () => agir('analisa', () => api('POST', 'analisar'), (r) => r.pulou || (r.novas ? `${r.novas} ${r.novas === 1 ? 'recomendação nova' : 'recomendações novas'}` : 'Análise feita, nada novo')),
    aprova: (v) => agir('aprova' + v, () => api('POST', 'decisoes/' + v + '/aprovar'), 'Feito'), dispensa: (v) => agir('dispensa' + v, () => api('POST', 'decisoes/' + v + '/dispensar'), 'Dispensado'),
    ideia: (v) => { const x = dec(v); if (x) abrirCriar({ servico: x.sugestao ? x.sugestao.servico : x.alvo }); }, variar: (v) => { const x = dec(v); if (x) A.copia(x.alvo); }, copia: (v) => abrirCriar({ servico: semPreco(v).slice(0, 60), preco: precoDe(v) }),
    conversas: () => { const b = document.querySelector('[data-sub="conversas"]'); if (b) b.click(); },
    uni: (v) => { const u = T.b.unidades; T.b.unidades = u.includes(v) ? u.filter((x) => x !== v) : [...u, v]; pintar(); }, gen: (v) => { T.b.genero = v; pintar(); },
    gera: async () => { if (T.b.servico.trim().length < 3) return avisar('Diga o que vamos anunciar.'); if (!T.b.unidades.length) return avisar('Marque em qual unidade este serviço é atendido.'); const p = await agir('gera', () => api('POST', 'planos', T.b)); if (p) { T.plano = T.d.planos.find((x) => x.id === p.id); if (T.plano) { T.passo = 2; T.ver = 0; pintar(); scrollTo(0, 0); } } },
    ver: (v) => { T.ver = +v; pintar(); }, tira: (v) => { T.plano.variacoes = T.plano.variacoes.filter((x) => x.id !== v); T.ver = 0; A.salva(); },
    salva: () => agir('salva', () => api('PUT', 'planos/' + T.plano.id, planoTela()), 'Salvo e conferido'),
    aprovaPlano: async () => { const id = T.plano.id; const r = await agir('aprovaPlano', async () => { await api('PUT', 'planos/' + id, planoTela()); return api('POST', 'planos/' + id + '/aprovar'); }, 'Textos aprovados'); if (r) { T.passo = 3; pintar(); scrollTo(0, 0); } },
    ir2: () => { T.passo = 2; pintar(); }, ir3: () => { T.passo = 3; pintar(); },
    abre: (v) => { T.plano = T.d.planos.find((x) => x.id === v); T.aba = 'criar'; T.ver = 0; T.passo = T.plano.status === 'rascunho' ? 2 : 3; pintar(); scrollTo(0, 0); },
    publica: () => agir('publica', () => api('POST', 'planos/' + T.plano.id + '/publicar'), 'Publicada na Meta, pausada'),
    pedeAtivar: () => { const b = T.plano.briefing; T.confirma = { t: 'Ativar esta campanha?', s: `A Meta começa a cobrar ${rs(b.orcamentoDia)} por dia, por até ${b.dias} dias (no máximo ${rs(b.orcamentoDia * b.dias)}). Você pode pausar quando quiser.`, a: 'ativa', b: 'Ativar e começar a gastar', v: T.plano.id }; pintar(); },
    ativa: (v) => { T.confirma = null; agir('ativa' + v, () => api('POST', 'planos/' + v + '/ativar'), 'Campanha no ar'); },
    pausa: (v) => { const id = v || T.plano.id; agir('pausa' + (v || ''), () => api('POST', 'planos/' + id + '/pausar'), 'Campanha pausada'); },
    pedeArq: (v) => { const p = T.d.planos.find((x) => x.id === v); T.confirma = { t: 'Arquivar esta campanha?', s: `“${p.nome}” sai da lista e o link dela é encerrado.`, a: 'arquiva', b: 'Arquivar', v }; pintar(); },
    arquiva: (v) => { T.confirma = null; agir('arquiva' + v, () => api('DELETE', 'planos/' + v), 'Arquivada'); },
    copia1: (v) => copiar(v, 'Link copiado'), copiaTudo: () => { const p = T.plano; copiar(p.variacoes.map((v, i) => `ANÚNCIO ${i + 1}: ${v.angulo}\nTítulo: ${v.titulo}\nTexto: ${v.texto}${T.d.identificacao.rodape ? '\n\n' + T.d.identificacao.rodape : ''}\nDescrição: ${v.descricao}\nImagem: ${v.arte}`).join('\n\n') + `\n\nMENSAGEM DO WHATSAPP: ${p.mensagemWhats} (ref: ${p.codigo})`, 'Textos copiados'); },
    modo: (v) => agir('modo' + v, () => api('PUT', 'config', { ...cfgTela(), modo: v }), 'Modo alterado'), liga: (v) => { const x = T.d.config.regras[v]; guardaCfg(); x.ativa = !x.ativa; pintar(); },
    salvaCfg: () => agir('salvaCfg', () => api('PUT', 'config', cfgTela()), 'Regras e limites salvos'), testa: () => agir('testa', () => api('POST', 'meta/testar'), (r) => (r.ativa ? `Conectado: ${r.nome}` : `Conta ${r.nome} encontrada, mas não está ativa na Meta`)),
  };
  function cfgTela() {
    const o = { regras: {}, identificacao: {} }, c = T.d.config;
    raiz.querySelectorAll('[data-cf]').forEach((e) => { o[e.dataset.cf] = e.value.trim(); });
    raiz.querySelectorAll('[data-id]').forEach((e) => { o.identificacao[e.dataset.id] = e.value.trim(); });
    for (const k of Object.keys(c.regras)) { const e = raiz.querySelector(`[data-rg="${k}"]`); o.regras[k] = { ativa: c.regras[k].ativa, valor: e ? e.value : c.regras[k].valor }; }
    return o;
  }
  /* ligar/desligar uma regra repinta a tela: o que já foi digitado nos campos não pode sumir */
  function guardaCfg() {
    const o = cfgTela(), c = T.d.config;
    for (const k of ['tetoDia', 'tetoMes', 'metaAgendamento', 'passoVerba']) if (k in o) c[k] = o[k] === '' ? null : o[k];
    Object.assign(c.identificacao, o.identificacao);
    for (const k of Object.keys(o.regras)) c.regras[k].valor = o.regras[k].valor;
  }
  raiz.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tf]');
    if (!b || b.disabled || (b.classList.contains('dlg') && e.target !== b)) return;
    e.stopPropagation();
    const f = A[b.dataset.tf];
    if (f) f(b.dataset.v);
  });
  raiz.addEventListener('input', (e) => {
    const d = e.target.dataset;
    if (d.b) { T.b[d.b] = e.target.value; const t = raiz.querySelector('#tf-total'); if (t) t.textContent = totalTxt(); }
    if (d.var) { const v = T.plano.variacoes[T.ver] || T.plano.variacoes[0]; v[d.var] = e.target.value; const p = raiz.querySelector('#pv-' + d.var); if (p) p.textContent = e.target.value; }
    if (d.pl) T.plano[d.pl] = e.target.value;
  });
  raiz.addEventListener('change', (e) => {
    const id = e.target.dataset.img, arq = e.target.files && e.target.files[0];
    if (id && arq) agir('img' + id, async () => api('POST', 'planos/' + T.plano.id + '/imagem', { variacao: id, dados: await imagem(arq) }), 'Imagem enviada');
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && T.confirma && raiz.isConnected) A.fecha(); });

  window.CLX_TRAFEGO = { montar(espaco, o) { avisar = o.toast; if (raiz.parentNode !== espaco) espaco.replaceChildren(raiz); if (!T.d && !T.lendo) { pintar(); ler(); } } };
})();
