import { paginaModulo } from '../ui/ds.js';
import { performanceCss, performanceJs } from './ui-performance.js';

// Tela do Funil de aquisição (Agente receptivo). Usa os helpers globais do design system (h, ico, modal, barras, kpi2...).
// REGRAS: dentro dos textos não usar crases nem "dollar-chave" (são template literals).

const css = `
#app,#app-geral{display:flex;flex-direction:column;gap:18px;transition:opacity .25s}
#app.carregando,#app-geral.carregando{pointer-events:none}
#app.carregando>:not(.fn-load),#app-geral.carregando>:not(.fn-load){opacity:.45;transition:opacity .2s}
.fn-load{display:flex;flex-direction:column;gap:14px}
.fn-load-cab{display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600;color:var(--ink2)}
.fn-spin{width:18px;height:18px;flex:0 0 18px;border-radius:50%;border:2.5px solid var(--line);border-top-color:var(--acc);animation:fnspin .75s linear infinite}
@keyframes fnspin{to{transform:rotate(360deg)}}
.fn-sk{border-radius:16px;border:1px solid var(--line);background:linear-gradient(100deg,var(--card2) 30%,var(--line) 50%,var(--card2) 70%);background-size:300% 100%;animation:fnsk 1.3s ease-in-out infinite}
@keyframes fnsk{from{background-position:100% 0}to{background-position:0 0}}
.fn-sk-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.fn-sk-kpis .fn-sk{height:96px}
.fn-sk-g{height:280px}.fn-sk-t{height:200px}
.fn-atualizando{position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:9px;padding:9px 16px;border-radius:999px;background:var(--card);border:1px solid var(--line);box-shadow:0 8px 24px rgba(0,0,0,.12);font-size:13px;font-weight:600;color:var(--ink2)}
.fn-visoes{align-self:flex-start}
.fn-meta-l{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:-8px}
.fn-meta-l .meta{margin-top:0}
.fn-vivo{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--mut)}
.fn-vivo:empty{display:none}
.fn-vivo-dot{width:8px;height:8px;border-radius:50%;background:#16a34a;box-shadow:0 0 0 0 rgba(22,163,74,.5);animation:fn-pulso 2s infinite}
@keyframes fn-pulso{0%{box-shadow:0 0 0 0 rgba(22,163,74,.45)}70%{box-shadow:0 0 0 7px rgba(22,163,74,0)}100%{box-shadow:0 0 0 0 rgba(22,163,74,0)}}
@media (prefers-reduced-motion:reduce){.fn-vivo-dot{animation:none}}
.fn-som{all:unset;cursor:pointer;padding:3px 10px;border-radius:999px;border:1px solid var(--line);background:var(--card);font-size:12px;color:var(--ink2)}
.fn-som:hover{border-color:var(--line2)}
.fn-som:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.fn-metricas{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.fn-m{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;min-width:0;cursor:pointer;padding:16px 18px 14px;border:1px solid var(--line);border-top:3px solid var(--tom);border-radius:16px;background:var(--card);box-shadow:var(--shadow);transition:transform .15s,border-color .15s}
.fn-m:hover,.fn-m:focus-visible{transform:translateY(-2px);border-color:var(--line2);border-top-color:var(--tom)}
.fn-m:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.fn-m-r{font-size:12.5px;font-weight:700;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fn-m-v{font:800 32px/1.1 "Segoe UI Variable Display","Segoe UI",system-ui;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--ink);margin-top:2px}
.fn-m-s{font-size:12px;color:var(--mut);line-height:1.35}
.fn-m-dest{font-weight:700;color:var(--tom)}
.fn-m-u{font:700 14px/1 "Segoe UI",system-ui;letter-spacing:0;color:var(--mut)}
.fn-m-ver{margin-top:6px;font-size:12px;font-weight:700;color:var(--tom)}
.t-azul{--tom:#2563eb}.t-verde{--tom:#16a34a}.t-verm{--tom:#dc2626}.t-roxo{--tom:#7c3aed}.t-teal{--tom:#0d9488}
[data-theme="dark"] .t-azul{--tom:#60a5fa}[data-theme="dark"] .t-verde{--tom:#4ade80}[data-theme="dark"] .t-verm{--tom:#f87171}[data-theme="dark"] .t-roxo{--tom:#a78bfa}[data-theme="dark"] .t-teal{--tom:#2dd4bf}
.fn-receitas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fn-rec{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;cursor:pointer;padding:18px 22px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(135deg,color-mix(in srgb,#2563eb 7%,var(--card)),var(--card) 70%);box-shadow:var(--shadow);transition:transform .15s}
.fn-rec.efetivada{background:linear-gradient(135deg,color-mix(in srgb,#16a34a 9%,var(--card)),var(--card) 70%)}
.fn-rec:hover,.fn-rec:focus-visible{transform:translateY(-2px)}
.fn-rec:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.fn-rec-r{font-size:13px;font-weight:700;color:var(--ink2)}
.fn-rec-v{font:800 34px/1.1 "Segoe UI Variable Display","Segoe UI",system-ui;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--ink)}
.fn-rec-s{font-size:12.5px;color:var(--mut)}
/* No-show dentro da Projeção de receita (pedido de 15/12/2026): quanto do agendado virou falta e quanto a equipe ainda tem que recuperar */
.fn-ns{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;padding:10px 14px;border-radius:14px;background:color-mix(in srgb,#dc2626 7%,var(--card));border:1px solid color-mix(in srgb,#dc2626 24%,transparent);transition:background .15s}
.fn-ns:hover{background:color-mix(in srgb,#dc2626 12%,var(--card))}
.fn-ns-l{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:13px;color:var(--ink)}
.fn-ns-l b{font-size:15px;font-variant-numeric:tabular-nums}
.fn-ns-l small{color:var(--mut);font-size:12px}
.fn-ns-tag{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:99px;background:#dc2626;color:#fff;font-size:11px;font-weight:800;letter-spacing:.03em;text-transform:uppercase}
.fn-ns-a{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:800;color:#b91c1c;white-space:nowrap}
.fn-ns-a b{font-size:14px;font-variant-numeric:tabular-nums}
[data-theme="dark"] .fn-ns-a{color:#f87171}
.fn-ns.ok{background:transparent;border-style:dashed;border-color:var(--line)}.fn-ns.ok .fn-ns-l{color:var(--mut)}
.fn-rec-barra{display:block;height:6px;margin-top:8px;border-radius:99px;background:color-mix(in srgb,var(--ink) 8%,transparent);overflow:hidden}
.fn-rec-barra i{display:block;height:100%;border-radius:99px;background:#16a34a}
[data-theme="dark"] .fn-rec-barra i{background:#4ade80}
@media (max-width:1180px){.fn-metricas{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:700px){.fn-metricas,.fn-receitas{grid-template-columns:repeat(2,minmax(0,1fr))}.fn-m-v{font-size:26px}.fn-rec-v{font-size:26px}}
@media (max-width:460px){.fn-receitas{grid-template-columns:1fr}}
.fn-motivos{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 10px;font-size:12px}
.fn-motivo{all:unset;cursor:pointer;display:inline-flex;align-items:baseline;gap:4px;padding:3px 10px;border-radius:999px;border:1px solid var(--line);background:var(--card2);color:var(--ink2);white-space:nowrap}
.fn-motivo:hover{border-color:var(--line2)}
.fn-motivo:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.fn-motivo.on{background:var(--ink);color:var(--card);border-color:var(--ink)}
.fn-motivo.on b,.fn-motivo.on em{color:inherit}
.fn-motivo b{color:#b91c1c}[data-theme="dark"] .fn-motivo b{color:#f87171}
.fn-motivo em{font-style:normal;color:var(--mut);margin-left:2px}
.fn-quem{align-self:flex-start;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:700;background:var(--card2);border:1px solid var(--line)}
.fn-quem.paciente{color:#b45309;border-color:color-mix(in srgb,#f59e0b 40%,transparent);background:color-mix(in srgb,#f59e0b 10%,transparent)}
.fn-quem.amanda{color:#1d4ed8}.fn-quem.equipe{color:#7c3aed}
[data-theme="dark"] .fn-quem.paciente{color:#fbbf24}[data-theme="dark"] .fn-quem.amanda{color:#93c5fd}[data-theme="dark"] .fn-quem.equipe{color:#c4b5fd}
.fn-ult{font-size:12.5px;color:var(--ink2);font-style:italic}
.fn-tab-anuncios th{font-size:11px}
.fn-tab-anuncios th.dir,.fn-tab-anuncios td.dir{text-align:right}
.fn-tab-anuncios td{padding-top:13px;padding-bottom:13px}
.fn-linha:hover td{background:color-mix(in srgb,var(--acc) 4%,transparent)}
.fn-anuncio{display:flex;flex-direction:column;gap:5px;min-width:270px}
.fn-anuncio>b{font-size:14px}
.fn-anuncio-s{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fn-anuncio-s small{font-size:12px;color:var(--mut);white-space:nowrap}
.fn-selo{padding:1px 8px;border-radius:6px;font-size:10.5px;font-weight:800;letter-spacing:.03em;color:#fff;background:#1e3a8a;white-space:nowrap}
[data-theme="dark"] .fn-selo{background:#3b5bdb}
.fn-n{font:800 15px/1 "Segoe UI Variable Display","Segoe UI",system-ui;font-variant-numeric:tabular-nums}
.fn-n.azul{color:#1d4ed8}.fn-n.verde{color:#15803d}.fn-n.verm{color:#b91c1c}
[data-theme="dark"] .fn-n.azul{color:#60a5fa}[data-theme="dark"] .fn-n.verde{color:#4ade80}[data-theme="dark"] .fn-n.verm{color:#f87171}
.fn-zero{color:color-mix(in srgb,var(--mut) 60%,transparent);font-variant-numeric:tabular-nums}
.fn-ag-n{display:block;font-size:11px;color:var(--mut);margin-top:2px}
.fn-rs{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.fn-conv{display:flex;align-items:center;gap:8px;min-width:110px}
.fn-conv b{min-width:34px;font-variant-numeric:tabular-nums}
.fn-conv-t{flex:1;height:6px;border-radius:99px;background:color-mix(in srgb,var(--ink) 8%,transparent);overflow:hidden}
.fn-conv-t i{display:block;height:100%;border-radius:99px}
.fn-conv.alta i{background:#16a34a}.fn-conv.media i{background:#f59e0b}.fn-conv.baixa i{background:#dc2626}
.fn-conv.alta b{color:#15803d}.fn-conv.baixa b{color:#b91c1c}
[data-theme="dark"] .fn-conv.alta b{color:#4ade80}[data-theme="dark"] .fn-conv.baixa b{color:#f87171}
.fn-seta{width:18px;color:var(--mut);font-size:20px;text-align:center}
.fn-total td{background:var(--card2)}
.fn-logo{display:inline-flex;flex:none;border-radius:50%;background:var(--line)}
.fn-logo svg{width:100%;height:100%;display:block}
.fn-logo:not(.vazio){background:none}
.fn-canal{display:inline-flex;align-items:center;gap:6px}
.fn-orig{display:inline-flex;gap:10px;align-items:center}
.fn-orig-i{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--ink2)}
.fn-canais{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:0 0 14px}
.fn-canal-c{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card2)}
.fn-canal-c.zero{opacity:.55}
.fn-canal-t{display:flex;flex-direction:column;gap:1px;min-width:0}
.fn-canal-n{font-size:12px;font-weight:700;letter-spacing:.02em;color:var(--mut)}
.fn-canal-v{font-size:13px;color:var(--ink2)}
.fn-canal-v b{font:800 20px/1.1 "Segoe UI Variable Display","Segoe UI",system-ui;color:var(--ink);margin-right:2px}
.fn-canal-ag{font-size:12px;font-weight:700;color:#15803d}
[data-theme="dark"] .fn-canal-ag{color:#4ade80}
.fn-pessoas td{vertical-align:top;padding-top:14px;padding-bottom:14px}
.fn-pessoas th.dir,.fn-pessoas td.dir{text-align:right}
.fn-p{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:13px;line-height:1.35}
.fn-p-nome{font-size:13.5px}
.fn-p-tel{font:600 12.5px ui-monospace,Consolas,monospace;color:var(--ink2);white-space:nowrap}
.fn-p-mut{font-size:12px;color:var(--mut)}
.fn-sit{align-self:flex-start;display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap}
.fn-sit::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.fn-sit.ok{color:#15803d;background:color-mix(in srgb,#16a34a 12%,transparent)}
.fn-sit.nao{color:#b91c1c;background:color-mix(in srgb,#dc2626 10%,transparent)}
[data-theme="dark"] .fn-sit.ok{color:#4ade80}[data-theme="dark"] .fn-sit.nao{color:#f87171}
.fn-sit.ns{color:#fff;background:#dc2626}.fn-sit.ns::before{background:#fff}
.fn-sit.crm{color:#4338ca;background:color-mix(in srgb,#6366f1 12%,transparent)}.fn-sit.crm::before{background:var(--cor,currentColor)}
[data-theme="dark"] .fn-sit.crm{color:#a5b4fc}
.fn-cons{gap:4px}
.fn-p-cad{font:600 11px ui-monospace,Consolas,monospace;color:#6366f1;white-space:nowrap}
.fn-ag-item{display:flex;flex-direction:column;gap:1px;padding-left:2px}
.fn-ag-item b{font-weight:650}
.fn-ag-item small{font-size:12px;color:var(--ink2)}
.fn-ag-extra{margin-top:4px;padding:4px 0 4px 8px;border-left:3px solid var(--line, #d9dee8)}
.fn-ag-extra b{font-weight:600;color:var(--ink2)}
.fn-kpi-btn{all:unset;display:block;cursor:pointer;border-radius:16px;min-width:0}
.fn-kpi-btn:hover .kpi2,.fn-kpi-btn:focus-visible .kpi2{border-color:var(--line2);box-shadow:var(--shadow)}
.fn-kpi-btn:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.fn-periodo{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.fn-data{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--ink2)}
.fn-data .in{width:auto;padding:7px 10px}
.fn-barra{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.c-azul{color:#1d4ed8}.c-verde{color:#15803d}.c-verm{color:#b91c1c}
[data-theme="dark"] .c-azul{color:#60a5fa}[data-theme="dark"] .c-verde{color:#4ade80}[data-theme="dark"] .c-verm{color:#f87171}
.fn-total td{border-top:2px solid var(--line2)}
#avisos{display:flex;flex-direction:column;gap:8px}#avisos:empty{display:none}#avisos .faixa{margin:0}#fn-aviso-atual:empty{display:none}#fn-aviso-atual .faixa{margin:0 0 12px}
.meta{font-size:12.5px;color:var(--mut);margin-top:-8px}
.fn-dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}
.fn-nome b{display:block}.fn-nome small{color:var(--mut);font-size:12px}
.fn-cod{font:600 12.5px ui-monospace,Consolas,monospace;background:var(--card2);border:1px solid var(--line);border-radius:8px;padding:8px 10px;word-break:break-all;flex:1;min-width:0}
.fn-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fn-link{display:flex;flex-direction:column;gap:6px;border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:var(--card)}
.fn-link>span{font-size:12.5px;font-weight:700;color:var(--ink2)}.fn-link small{color:var(--mut);font-size:12px;line-height:1.45}
.fn-link .fn-l{display:flex;gap:8px;align-items:center}
.fn-det{display:flex;flex-direction:column;gap:6px;margin-top:10px;font-size:12.5px;color:var(--ink2)}
.fn-det div{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline}.fn-det b{color:var(--ink)}.fn-det em{font-style:normal;color:var(--mut)}
.fn-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.fn-sec{display:flex;flex-direction:column;gap:10px;margin-bottom:22px}
.fn-sec>h3{font:800 15px "Segoe UI Variable Display","Segoe UI",system-ui;letter-spacing:-.01em}
.fn-sec>p{font-size:12.5px;color:var(--mut);margin-top:-6px}
.fn-ag{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;font-size:13px;display:flex;flex-direction:column;gap:4px}
.fn-ag small{color:var(--mut)}
.fn-sql{font:12px ui-monospace,Consolas,monospace;color:var(--ink2)}
.fn-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.fn-kpis .kpi-v{font-size:24px}
.fn-barras .bar-row{grid-template-columns:minmax(110px,36%) minmax(0,1fr) 96px}
/* Funil geral em forma de funil: paleta validada (claro e escuro), número dentro da faixa em tinta própria do tema */
:root{--fu1:#1fa9c9;--fu2:#8f7bff;--fu3:#e8742f;--fu4:#1cb27a;--fu-t:#0b1220}
@media (prefers-color-scheme: light){:root:not([data-theme="dark"]){--fu1:#0097b8;--fu2:#6a4ff0;--fu3:#e0501c;--fu4:#0a9d67;--fu-t:#fff}}
:root[data-theme="light"]{--fu1:#0097b8;--fu2:#6a4ff0;--fu3:#e0501c;--fu4:#0a9d67;--fu-t:#fff}
.fu{display:flex;flex-direction:column;gap:4px}.fu-svg{display:block;overflow:visible}
.fu-faixa{cursor:pointer;outline:none}.fu-faixa polygon{transition:filter .15s}.fu-faixa:hover polygon{filter:brightness(1.08)}.fu-faixa:focus-visible polygon{stroke:var(--ink);stroke-width:2}
.fu-v{fill:var(--fu-t);font-weight:800;font-size:19px;pointer-events:none}
.fu-r{fill:var(--ink);font-size:13.5px;font-weight:600}.fu-c{fill:var(--mut);font-size:13px}.fu-cb{fill:var(--ink);font-weight:800}
.fu-lig{stroke:var(--line2);stroke-width:1;stroke-dasharray:3 3}.fu-pt{fill:var(--mut)}
.fu-tot{margin:4px 0 0;text-align:center;color:var(--mut);font-size:13px}.fu-tot b{color:var(--ink);font-size:15px}
.fn-barras.valor .bar-row{grid-template-columns:minmax(110px,36%) minmax(0,1fr) 150px}
.fn-nome{min-width:170px}
@media (max-width:760px){.fn-links,.fn-g2{grid-template-columns:1fr}}
`;

const refresh = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>';
const main = `
<main id="main"><div class="tela">
  <header class="tela-h">
    <div><h1>Funil de aquisição</h1><p>Quem veio dos anúncios até a consulta: mensagem, agendamento, pagamento e atendimento pelo médico. Visão geral de todos os anúncios e a performance de cada um.</p></div>
    <div class="tela-ac">
      <button class="btn" id="btn-atualizar" type="button" aria-label="Atualizar">${refresh}<span>Atualizar</span></button>
      <button class="btn pri" id="btn-nova" type="button">+ Nova campanha</button>
    </div>
  </header>
  <div class="seg fn-visoes" role="group" aria-label="Visão">
    <button type="button" data-visao="geral" aria-pressed="true">Visão geral (anúncios)</button>
  </div>
  <div class="fn-periodo" role="group" aria-label="Período analisado">
    <div class="seg" id="per-atalhos">
      <button type="button" data-per="hoje">Hoje</button>
      <button type="button" data-per="7">7 dias</button>
      <button type="button" data-per="30">30 dias</button>
      <button type="button" data-per="mes">Este mês</button>
      <button type="button" data-per="mesant">Mês passado</button>
    </div>
    <label class="fn-data">De <input class="in" type="date" id="per-de"></label>
    <label class="fn-data">Até <input class="in" type="date" id="per-ate"></label>
    <button class="btn" type="button" id="per-aplicar">Aplicar</button>
  </div>
  <div class="fn-meta-l"><div class="meta" id="meta" aria-live="polite"></div><div class="fn-vivo" id="fn-vivo"></div></div>
  <div id="avisos"></div>
  <div id="fn-aviso-atual" aria-live="polite"></div>
  <div id="app-geral"></div>
  <div id="app"></div>
</div></main>`;

export const paginaFunil = paginaModulo({ titulo: 'Funil de aquisição', modulo: 'receptivo', ativo: 'funil', main, css: css + performanceCss, scripts: ['/painel/receptivo/funil/app.js'] });
/** A mesma tela dentro do CRM V2 (Canais de aquisição > Funil de aquisição): sem o menu lateral e o topo do painel, tema vindo da V2. */
export const paginaFunilEmbutida = paginaModulo({ titulo: 'Funil de aquisição', modulo: 'receptivo', ativo: 'funil', main, agente: false, bodyClass: 'emb',
  css: css + performanceCss + '.app{display:block}.side,.topo{display:none!important}body::before,body::after{display:none!important}html,body,.app,.corpo,main{background:transparent!important;background-image:none!important}', scripts: ['/painel/receptivo/funil/embed.js', '/painel/receptivo/funil/app.js'] });
export const funilEmbedJs = "(function(){function ap(t){document.documentElement.setAttribute('data-theme',t)}var m=/[?&]tema=(dark|light)/.exec(location.search);if(m){ap(m[1]);document.addEventListener('DOMContentLoaded',function(){ap(m[1])})}window.addEventListener('message',function(e){if(e.origin===location.origin&&e.data&&e.data.clinexEmbed==='tema')ap(e.data.dark?'dark':'light')});var ab=false;function av(m){try{parent.postMessage(m,location.origin)}catch(e){}}document.addEventListener('DOMContentLoaded',function(){new MutationObserver(function(){var a=!!document.querySelector('.m-fundo,.gaveta-fundo');if(a!==ab){ab=a;av({clinexEmbed:'modal',aberto:a})}}).observe(document.body,{childList:true,subtree:true});var ul=0;function alt(){var x=Math.ceil(document.documentElement.scrollHeight);if(Math.abs(x-ul)>4){ul=x;av({clinexEmbed:'altura',h:x})}}new ResizeObserver(alt).observe(document.body);alt()});})();";

export const funilClienteJs = String.raw`(function () {
'use strict';
var FN = { d: null, aberta: null };
var R2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
var N0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
var N1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
function reais(v) { return v === null || v === undefined ? '–' : R2.format(v); }
function inteiro(v) { return v === null || v === undefined ? '–' : N0.format(v); }
function porc(a, b) { return b > 0 ? N1.format(a / b * 100) + '%' : '–'; }
/* Enxugamento v4 (17/12/2026): no filtro Hoje aparecia "1 de 0" e conversão de 100%. Cada etapa conta no dia em que aconteceu, então quem
   pagou ou foi atendido hoje pode ter escrito antes: sem base no período (ou base menor que a etapa), não há taxa. */
function porcEtapa(a, b) { return b > 0 && a <= b ? porc(a, b) : '–'; }
function vezes(v) { return v === null || v === undefined ? '–' : N1.format(v) + 'x'; }
function hojeISO() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(new Date()); }
var CANAL = { meta: 'Meta (Facebook/Instagram)', google: 'Google', tiktok: 'TikTok', outro: 'Outro' };
var STATUS = { ativa: ['Ativa', 'var(--ok)'], pausada: ['Pausada', 'var(--warn)'], encerrada: ['Encerrada', 'var(--mut)'] };
var ETAPA = { conversa: ['Só conversou', 'var(--mut)'], cancelou: ['Agendou e cancelou', 'var(--bad)'], agendou: ['Agendou', 'var(--g2)'], pagou: ['Pagou', 'var(--g3)'], atendido: ['Atendido', 'var(--ok)'] };
function marca(par) { return h('span', { class: 'pill' }, [h('i', { class: 'fn-dot', style: 'background:' + par[1], 'aria-hidden': 'true' }), par[0]]); }

function api(metodo, url, corpo) {
  return fetch(url, { method: metodo, credentials: 'same-origin', cache: 'no-store', headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.mensagem || ('O servidor respondeu ' + r.status)); return j; }); });
}
function copiar(t) {
  var ok = function () { aviso('Copiado.', 'ok'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copie:', t); });
  else prompt('Copie:', t);
}
function acharCampanha(id) { return (FN.d && FN.d.campanhas || []).filter(function (x) { return x.campanha.id === id; })[0]; }

/* indicador de carregamento: na 1a carga um esqueleto da tela; com a tela já desenhada, um aviso flutuante "Atualizando…" */
function textoCarga() { return PER.de === PER.ate ? (PER.de === ymdBelem(new Date()) ? 'Carregando o funil de hoje…' : 'Carregando o funil do dia…') : 'Carregando o funil do período…'; }
function mostrarCarga(app, texto) {
  app.classList.add('carregando');
  [].forEach.call(document.querySelectorAll('.fn-atualizando span:last-child'), function (x) { x.textContent = texto || 'Atualizando…'; });
  var temConteudo = [].some.call(app.children, function (c) { return !c.classList.contains('fn-load'); });
  if (!temConteudo) {
    if (!app.querySelector('.fn-load')) app.appendChild(h('div', { class: 'fn-load', role: 'status' }, [
      h('div', { class: 'fn-load-cab' }, [h('span', { class: 'fn-spin' }), h('span', { text: textoCarga() })]),
      h('div', { class: 'fn-sk-kpis' }, [h('div', { class: 'fn-sk' }), h('div', { class: 'fn-sk' }), h('div', { class: 'fn-sk' }), h('div', { class: 'fn-sk' })]),
      h('div', { class: 'fn-sk fn-sk-g' }), h('div', { class: 'fn-sk fn-sk-t' }),
    ]));
  } else if (!document.querySelector('.fn-atualizando')) {
    document.body.appendChild(h('div', { class: 'fn-atualizando', role: 'status' }, [h('span', { class: 'fn-spin' }), h('span', { text: texto || 'Atualizando…' })]));
  }
}
function tirarCarga(app) {
  app.classList.remove('carregando');
  [].forEach.call(document.querySelectorAll('.fn-atualizando'), function (x) { x.remove(); });
  [].forEach.call(app.querySelectorAll('.fn-load'), function (x) { x.remove(); });
}
var SEQ_CAMP = 0;
function carregar() {
  var meta = document.getElementById('meta'), app = document.getElementById('app'), seq = ++SEQ_CAMP;
  mostrarCarga(app, textoCarga());
  return api('GET', '/painel/receptivo/funil/dados.json?' + qsPeriodo())
    .then(function (d) { if (seq !== SEQ_CAMP) return; FN.d = d; tirarCarga(app); if (VIVO_VISAO() === 'site') desenharSite(); else desenhar(); })
    .catch(function (e) { if (seq !== SEQ_CAMP) return; if (FN.d) aviso('Não consegui atualizar agora: ' + e.message + '. Os números na tela são da última atualização.', 'erro'); else meta.textContent = 'Não consegui carregar: ' + e.message; })
    .then(function () { if (seq === SEQ_CAMP) tirarCarga(app); });
}

/* ------------------------------------------------------------------ lista */
function faixaSql(d) {
  if (d.aviso === 'semBanco') return h('div', { class: 'faixa' }, [ico('alert', 16), h('span', { text: 'O painel está sem o Supabase configurado: o funil de aquisição precisa dele para guardar as campanhas.' })]);
  return h('div', { class: 'faixa' }, [ico('alert', 16), h('div', null, [
    h('b', { text: 'Falta criar as tabelas do funil no Supabase do painel. ' }),
    h('span', { text: 'Rode uma vez no SQL Editor o arquivo docs/supabase-aquisicao.sql do clinex-agents (faltam: ' + (d.faltam || []).join(', ') + ').' })
  ])]);
}
function totais(lista) {
  var t = { investimento: 0, cliques: 0, leads: 0, agendaram: 0, pagaram: 0, atendidos: 0, receita: 0 };
  lista.forEach(function (x) { var m = x.metricas; for (var k in t) t[k] += m[k] || 0; });
  return t;
}
function desenhar() {
  var d = FN.d, app = limpar(document.getElementById('app')), avisos = limpar(document.getElementById('avisos')), meta = document.getElementById('meta');
  if (d.aviso) { avisos.appendChild(faixaSql(d)); meta.textContent = ''; return; }
  if (d.clinilink && !d.clinilink.ok) avisos.appendChild(h('div', { class: 'faixa' }, [ico('alert', 16), h('span', { text: 'O Clinilink não respondeu agora (' + (d.clinilink.erro || 'erro') + '): agendou, pagou e atendido aparecem zerados até ele voltar.' })]));
  meta.textContent = d.campanhas.length + ' ' + plural(d.campanhas.length, 'campanha', 'campanhas') + ' · resultados das conversas de ' + textoPeriodo(PER.de, PER.ate) + ' · atualizado às ' + qHora(d.clinilink ? d.clinilink.atualizadoEm : new Date().toISOString());
  if (!d.campanhas.length) {
    app.appendChild(h('section', { class: 'cartao' }, vazio('Nenhuma campanha ainda.', 'Crie a primeira em "+ Nova campanha": o painel gera o link do anúncio e a mensagem com o código da campanha.')));
    return;
  }
  var t = totais(d.campanhas);
  app.appendChild(h('div', { class: 'kpis fn-kpis' }, [
    kpi2({ rotulo: 'Investimento', valor: reais(t.investimento), sub: 'soma das campanhas' }),
    kpi2({ rotulo: 'Leads no WhatsApp', valor: inteiro(t.leads), sub: 'custo por lead ' + (t.leads ? reais(t.investimento / t.leads) : '–') }),
    kpi2({ rotulo: 'Agendaram', valor: inteiro(t.agendaram), sub: porc(t.agendaram, t.leads) + ' dos leads' }),
    kpi2({ rotulo: 'Pagaram', valor: inteiro(t.pagaram), sub: porc(t.pagaram, t.leads) + ' dos leads' }),
    kpi2({ rotulo: 'Atendidos', valor: inteiro(t.atendidos), sub: porc(t.atendidos, t.leads) + ' dos leads' }),
    kpi2({ rotulo: 'Receita', valor: reais(t.receita), sub: 'retorno ' + (t.investimento ? vezes(t.receita / t.investimento) : '–') })
  ]));
  var linhas = d.campanhas.map(function (x) {
    var c = x.campanha, m = x.metricas;
    var tr = h('tr', { class: 'clic', tabindex: '0', onclick: function () { abrirCampanha(c.id); }, onkeydown: function (e) { if (e.key === 'Enter') abrirCampanha(c.id); } }, [
      h('td', null, h('div', { class: 'fn-nome' }, [h('b', { text: c.nome }), h('small', { text: c.codigo + ' · ' + (CANAL[c.canal] || c.canal).split(' (')[0] + ' · desde ' + dBRfull(c.inicio) })])),
      h('td', null, marca(STATUS[c.status] || [c.status, 'var(--mut)'])),
      h('td', { class: 'num', text: reais(m.investimento) }),
      h('td', { class: 'num', text: inteiro(m.cliques) }),
      h('td', { class: 'num', text: inteiro(m.leads) }),
      h('td', { class: 'num', text: inteiro(m.agendaram) }),
      h('td', { class: 'num', text: inteiro(m.pagaram) }),
      h('td', { class: 'num', text: inteiro(m.atendidos) }),
      h('td', { class: 'num', text: reais(m.receita) }),
      h('td', { class: 'num', text: reais(m.cpl) }),
      h('td', { class: 'num', text: vezes(m.roas) })
    ]);
    return tr;
  });
  var tabela = h('div', { class: 'tbl-w' }, h('table', { class: 'tbl' }, [
    h('thead', null, h('tr', null, ['Campanha', 'Situação', 'Investimento', 'Cliques', 'Leads', 'Agendaram', 'Pagaram', 'Atendidos', 'Receita', 'Custo/lead', 'Retorno'].map(function (x) { return h('th', { scope: 'col', text: x }); }))),
    h('tbody', null, linhas)
  ]));
  app.appendChild(h('div', { class: 'g12' }, blocoCartao('Campanhas', 'Clique numa campanha para ver o funil, os leads e os links do anúncio.', tabela, 12)));
}

/* ------------------------------------------------------------------ site clinex.com.br (vinda da V2 em 05/12) */
function desenharSite() {
  var d = FN.d, app = limpar(document.getElementById('app')), avisos = limpar(document.getElementById('avisos')), meta = document.getElementById('meta');
  if (d.aviso) { avisos.appendChild(faixaSql(d)); meta.textContent = ''; return; }
  meta.textContent = 'Quem chegou ao site pelos links rastreados das campanhas · ' + textoPeriodo(PER.de, PER.ate) + ' · atualizado às ' + qHora(new Date().toISOString());
  var L = d.campanhas || [], t = {};
  ['cliques', 'cliquesSite', 'visitasSite', 'cliquesSiteParaWhats', 'leadsSite', 'leads', 'agendaram'].forEach(function (k) { t[k] = L.reduce(function (s, x) { return s + (Number(x.metricas[k]) || 0); }, 0); });
  app.appendChild(h('div', { class: 'kpis fn-kpis' }, [
    kpi2({ rotulo: 'Cliques no anúncio', valor: inteiro(t.cliques), sub: 'nos links das campanhas' }),
    kpi2({ rotulo: 'Foram para o site', valor: inteiro(t.cliquesSite), sub: porc(t.cliquesSite, t.cliques) + ' dos cliques' }),
    kpi2({ rotulo: 'Visitas registradas', valor: inteiro(t.visitasSite), sub: 'o rastreador do site registrou' }),
    kpi2({ rotulo: 'Do site para o WhatsApp', valor: inteiro(t.cliquesSiteParaWhats), sub: porc(t.cliquesSiteParaWhats, t.visitasSite) + ' das visitas' }),
    kpi2({ rotulo: 'Leads pelo site', valor: inteiro(t.leadsSite), sub: porc(t.leadsSite, t.leads) + ' de todos os leads' }),
    kpi2({ rotulo: 'Agendaram', valor: inteiro(t.agendaram), sub: 'todas as origens' })
  ]));
  if (!L.length) { app.appendChild(h('section', { class: 'cartao' }, vazio('Nenhuma campanha ainda.', 'O site só é medido pelos links rastreados das campanhas.'))); return; }
  var linhas = L.map(function (x) {
    var c = x.campanha, m = x.metricas;
    return h('tr', { class: 'clic', tabindex: '0', onclick: function () { abrirCampanha(c.id); }, onkeydown: function (e) { if (e.key === 'Enter') abrirCampanha(c.id); } }, [
      h('td', null, h('div', { class: 'fn-nome' }, [h('b', { text: c.nome }), h('small', { text: c.codigo })])),
      h('td', { class: 'num', text: inteiro(m.cliques) }), h('td', { class: 'num', text: inteiro(m.cliquesSite) }), h('td', { class: 'num', text: inteiro(m.visitasSite) }),
      h('td', { class: 'num', text: inteiro(m.cliquesSiteParaWhats) }), h('td', { class: 'num', text: inteiro(m.leadsSite) }), h('td', { class: 'num', text: inteiro(m.leads) }), h('td', { class: 'num', text: inteiro(m.agendaram) })
    ]);
  });
  var tabela = h('div', { class: 'tbl-w' }, h('table', { class: 'tbl' }, [
    h('thead', null, h('tr', null, ['Campanha', 'Cliques', 'Para o site', 'Visitas', 'Site → WhatsApp', 'Leads pelo site', 'Leads (total)', 'Agendaram'].map(function (x) { return h('th', { scope: 'col', text: x }); }))),
    h('tbody', null, linhas)
  ]));
  app.appendChild(h('div', { class: 'g12' }, blocoCartao('Por campanha', 'Visitantes, páginas mais vistas, dispositivos e cidades do site inteiro não são medidos hoje: o rastreador só registra quem chega pelos links das campanhas.', tabela, 12)));
}

/* ------------------------------------------------------------------ detalhe da campanha */
function graficoFunil(x) {
  var p = x.passos;
  var linhas = p.map(function (s, i) {
    var ant = i > 0 ? p[i - 1].n : null;
    var dicaLinhas = [{ valor: inteiro(s.n), rotulo: i === 0 ? 'cliques' : 'pessoas' }];
    if (i > 0) dicaLinhas.push({ valor: porc(s.n, ant), rotulo: 'da etapa anterior' });
    (s.partes || []).slice(0, 6).forEach(function (pt) { dicaLinhas.push({ valor: inteiro(pt.n), rotulo: pt.rotulo }); });
    return { rotulo: (i + 1) + '. ' + s.rotulo, valor: s.n, texto: inteiro(s.n), extra: i === 0 ? '' : porc(s.n, ant), dica: { titulo: s.rotulo, linhas: dicaLinhas, nota: s.sub || null } };
  });
  var det = h('div', { class: 'fn-det' }, p.filter(function (s) { return (s.partes && s.partes.length && s.id !== 'pagou' && s.id !== 'atendido') || s.sub; }).map(function (s) {
    return h('div', null, [h('b', { text: s.rotulo + ':' }),
      h('span', { text: (s.id !== 'pagou' && s.id !== 'atendido' ? (s.partes || []) : []).map(function (pt) { return pt.rotulo + ' ' + inteiro(pt.n); }).join(' · ') }),
      s.sub ? h('em', { text: s.sub }) : null]);
  }));
  return [h('div', { class: 'fn-barras' }, barras(linhas, { alta: true, cor: 'var(--g1)' })), det];
}
function quebra(partes, vazioTxt, comValor) {
  if (!partes || !partes.length) return vazio(vazioTxt);
  return h('div', { class: 'fn-barras' + (comValor ? ' valor' : '') }, barras(partes.map(function (pt) { return { rotulo: pt.rotulo, valor: pt.n, texto: inteiro(pt.n), extra: comValor ? reais(pt.valor) : '', dica: { titulo: pt.rotulo, linhas: [{ valor: inteiro(pt.n), rotulo: comValor ? 'O.S. pagas' : 'pacientes' }].concat(comValor ? [{ valor: reais(pt.valor), rotulo: 'recebido' }] : []) } }; }), { cor: 'var(--g1)' }));
}
function blocoLink(titulo, texto, ajuda) {
  return h('div', { class: 'fn-link' }, [h('span', { text: titulo }), h('div', { class: 'fn-l' }, [h('code', { class: 'fn-cod', text: texto }), botao('Copiar', '', function () { copiar(texto); }, 'copy')]), ajuda ? h('small', { text: ajuda }) : null]);
}
function tabelaLeads(leads) {
  if (!leads.length) return vazio('Nenhum lead ainda.', 'O lead aparece quando a pessoa chega no WhatsApp com o código da campanha na mensagem.');
  return h('div', { class: 'tbl-w' }, h('table', { class: 'tbl peq' }, [
    h('thead', null, h('tr', null, ['Chegou', 'Contato', 'Telefone', 'Veio por', 'Etapa', 'Médico', 'Operadora', 'Receita'].map(function (x) { return h('th', { scope: 'col', text: x }); }))),
    h('tbody', null, leads.map(function (l) {
      return h('tr', { class: 'clic', tabindex: '0', onclick: function () { abrirLead(l); }, onkeydown: function (e) { if (e.key === 'Enter') abrirLead(l); } }, [
        h('td', { class: 'num', text: qDiaHora(l.quando) }),
        h('td', null, h('div', { class: 'fn-nome' }, [h('b', { text: l.paciente || l.contato || 'Sem nome' }), l.paciente && l.contato && l.contato !== l.paciente ? h('small', { text: 'WhatsApp: ' + l.contato }) : null])),
        h('td', { class: 'num', text: l.telefone }),
        h('td', { text: l.origem === 'site' ? 'Site' : 'Anúncio' }),
        h('td', null, marca(ETAPA[l.etapa] || [l.etapa, 'var(--mut)'])),
        h('td', { text: l.medicos.join(', ') || '–' }),
        h('td', { text: l.operadoras.join(', ') || '–' }),
        h('td', { class: 'num', text: l.receita ? reais(l.receita) : '–' })
      ]);
    }))
  ]));
}
function abrirLead(l) {
  var corpo = [h('p', { class: 'texto', text: 'Chegou em ' + qDiaHora(l.quando) + ' pelo ' + (l.origem === 'site' ? 'site' : 'anúncio') + (l.por === 'frase' ? ' (reconhecido pela frase do anúncio)' : '') + '. Telefone ' + l.telefone + '.' })];
  if (!l.agendamentos.length) corpo.push(vazio('Ainda sem agendamento no Clinilink.', 'Conta como agendado quando aparece um agendamento criado depois que a pessoa chegou (até 60 dias).'));
  l.agendamentos.forEach(function (a) {
    corpo.push(h('div', { class: 'fn-ag' }, [
      h('b', { text: (a.procedimentos.join(', ') || 'Agendamento') + ' · ' + qDiaHora(a.dataHora) }),
      h('span', { text: (a.profissional ? a.profissional + (a.especialidade ? ' - ' + a.especialidade : '') : 'Sem profissional') + (a.unidade ? ' · ' + a.unidade : '') + ' · situação: ' + a.status + (a.pelaAmanda ? ' · agendado pela Amanda' : '') }),
      a.os.length ? a.os.map(function (o) { return h('small', { text: 'O.S. ' + o.numero + ': ' + o.status + (o.valorPago ? ' · pago ' + reais(o.valorPago) : '') + (o.operadora ? ' · operadora do caixa: ' + o.operadora : '') + (o.pagaEm ? ' · em ' + qDiaHora(o.pagaEm) : '') }); }) : h('small', { text: 'Sem O.S. ainda.' })
    ]));
  });
  modal({ titulo: l.paciente || l.contato || 'Lead', sub: (ETAPA[l.etapa] || [l.etapa])[0], largura: 640, corpo: corpo });
}
function mudarStatus(c, status, m) {
  api('PUT', '/painel/receptivo/funil/campanhas/' + c.id, { status: status })
    .then(function () { aviso('Campanha ' + (STATUS[status] || [status])[0].toLowerCase() + '.', 'ok'); m.fechar(); return carregar(); })
    .then(function () { abrirCampanha(c.id); })
    .catch(function (e) { aviso(e.message, 'erro'); });
}
function abrirCampanha(id) {
  var x = acharCampanha(id); if (!x) return;
  var c = x.campanha, mt = x.metricas, cfg = FN.d.config;
  var corpo = [
    h('div', { class: 'kpis fn-kpis' }, [
      kpi2({ rotulo: 'Investimento', valor: reais(mt.investimento) }),
      kpi2({ rotulo: 'Custo por lead', valor: reais(mt.cpl) }),
      kpi2({ rotulo: 'Custo por agendamento', valor: reais(mt.custoAgendamento) }),
      kpi2({ rotulo: 'Custo por paciente que pagou', valor: reais(mt.cac) }),
      kpi2({ rotulo: 'Receita', valor: reais(mt.receita), sub: 'retorno ' + vezes(mt.roas) })
    ]),
    h('section', { class: 'fn-sec' }, [h('h3', { text: 'Funil da campanha' }), h('p', { text: 'Cada barra é uma etapa; à direita, quantos passaram da etapa anterior. Passe o mouse para ver o detalhe.' })].concat(graficoFunil(x))),
    h('div', { class: 'fn-g2 fn-sec' }, [
      h('div', null, [h('h3', { text: 'Pagou na clínica, por operadora do caixa', style: 'font:800 15px system-ui;margin-bottom:8px' }), quebra((x.passos[4] || {}).partes, 'Nenhuma O.S. paga ainda.', true)]),
      h('div', null, [h('h3', { text: 'Atendido, por médico e especialidade', style: 'font:800 15px system-ui;margin-bottom:8px' }), quebra((x.passos[5] || {}).partes, 'Nenhum atendimento ainda.', false)])
    ]),
    h('section', { class: 'fn-sec' }, [h('h3', { text: 'Leads (' + x.leads.length + ')' }), h('p', { text: 'Quem chegou no WhatsApp com o código desta campanha. Clique para ver os agendamentos e as O.S.' }), tabelaLeads(x.leads)]),
    h('section', { class: 'fn-sec' }, [h('h3', { text: 'Links e mensagem do anúncio' }), h('p', { text: 'Use estes links no anúncio: é por eles que o clique, o site e o WhatsApp ficam ligados à campanha.' }),
      h('div', { class: 'fn-links' }, [
        blocoLink('Anúncio que leva ao SITE', x.links.site, 'Abre ' + (c.urlSite || cfg.site) + ' marcado com a campanha; os botões de WhatsApp do site levam o código junto.'),
        blocoLink('Anúncio que leva direto ao WHATSAPP', x.links.whatsapp, 'Abre o WhatsApp da Clinex (' + cfg.numeroWhatsApp + ') com a mensagem pronta e o código.'),
        blocoLink('Mensagem pronta (anúncio de mensagem do Meta, sem link)', x.links.mensagemAnuncio, 'Cole como mensagem pré-preenchida no gerenciador de anúncios: o código no fim liga a conversa à campanha. Informe os cliques do gerenciador em Editar.'),
        blocoLink('Script do site (já instalado no site da Clinex)', '<script src="' + cfg.base + '/c/site.js" defer></script>', 'Vai uma vez em todas as páginas do site: confirma a visita e passa o código para os botões de WhatsApp.')
      ])])
  ];
  var rodape = [botao('Editar', '', function () { m.fechar(); formCampanha(c); }, 'edit')];
  if (c.status !== 'ativa') rodape.push(botao('Reativar', '', function () { mudarStatus(c, 'ativa', m); }));
  if (c.status === 'ativa') rodape.push(botao('Pausar', '', function () { mudarStatus(c, 'pausada', m); }));
  if (c.status !== 'encerrada') rodape.push(botao('Encerrar', 'perigo', function () { confirmar({ titulo: 'Encerrar a campanha?', texto: 'Os links continuam funcionando e o histórico fica guardado; ela só sai das ativas.', sim: 'Encerrar', perigo: true, aoSim: function () { mudarStatus(c, 'encerrada', m); } }); }));
  var m = modal({ gaveta: true, largura: 1040, corpo: corpo, rodape: rodape, aoFechar: function () { FN.aberta = null; },
    cabecalho: [h('h2', { text: c.nome }), h('p', null, [marca(STATUS[c.status] || [c.status, 'var(--mut)']), ' ', h('span', { class: 'pill', text: 'Código ' + c.codigo }), ' ', h('span', { class: 'pill', text: CANAL[c.canal] || c.canal }), ' ', 'de ' + dBRfull(c.inicio) + (c.fim ? ' até ' + dBRfull(c.fim) : ' (sem data de fim)')])] });
  FN.aberta = c.id;
}

/* ------------------------------------------------------------------ criar / editar */
function formCampanha(c) {
  var editar = !!c; c = c || {};
  var cfg = FN.d && FN.d.config || {};
  function entrada(tipo, valor, extra) { var el = h('input', Object.assign({ class: 'in', type: tipo }, extra || {})); el.value = valor === undefined || valor === null ? '' : valor; return el; }
  function caixa(valor, linhas, extra) { var el = h('textarea', Object.assign({ class: 'in', rows: linhas }, extra || {})); el.value = valor || ''; return el; }
  var canal = h('select', { class: 'in' }, Object.keys(CANAL).map(function (k) { return h('option', { value: k, text: CANAL[k] }); }));
  canal.value = c.canal || 'meta';
  var f = {
    nome: entrada('text', c.nome, { maxlength: 60, autofocus: true, placeholder: 'Ex.: Check-up Novembro Instagram' }),
    codigo: entrada('text', c.codigo, { maxlength: 12, placeholder: 'gerado pelo nome', disabled: editar ? true : null, style: 'text-transform:uppercase' }),
    inicio: entrada('date', c.inicio || hojeISO()),
    fim: entrada('date', c.fim),
    investimento: entrada('number', c.investimento, { min: 0, step: '0.01', placeholder: '0,00' }),
    cliquesInformados: entrada('number', c.cliquesInformados, { min: 0, step: '1', placeholder: '0' }),
    urlSite: entrada('url', c.urlSite, { placeholder: cfg.site || 'https://' }),
    mensagem: caixa(c.mensagem, 2, { maxlength: 200, placeholder: cfg.mensagemPadrao || '' }),
    frases: caixa((c.frases || []).join('\n'), 2, { placeholder: 'Ex.: Quero o check-up completo por R$ 99' }),
    observacao: caixa(c.observacao, 2, { maxlength: 500 })
  };
  function salvar() {
    var corpo = { nome: f.nome.value, canal: canal.value, inicio: f.inicio.value, fim: f.fim.value, investimento: f.investimento.value, cliquesInformados: f.cliquesInformados.value, urlSite: f.urlSite.value, mensagem: f.mensagem.value, frases: f.frases.value, observacao: f.observacao.value };
    if (!editar) corpo.codigo = f.codigo.value;
    btn.disabled = true;
    api(editar ? 'PUT' : 'POST', '/painel/receptivo/funil/campanhas' + (editar ? '/' + c.id : ''), corpo)
      .then(function (r) { aviso(editar ? 'Campanha salva.' : 'Campanha criada. Use os links dela no anúncio.', 'ok'); m.fechar(); return carregar().then(function () { abrirCampanha(r.campanha.id); }); })
      .catch(function (e) { aviso(e.message, 'erro'); btn.disabled = false; });
  }
  var btn = botao(editar ? 'Salvar' : 'Criar campanha', 'pri', salvar);
  var m = modal({
    titulo: editar ? 'Editar campanha' : 'Nova campanha', sub: editar ? 'O código não muda: ele já está nos anúncios publicados.' : 'Depois de criar, o painel mostra os links e a mensagem para colocar no anúncio.', largura: 760,
    corpo: [
      h('div', { class: 'grade-f' }, [
        campo('Nome da campanha', f.nome), campo('Canal', canal),
        campo('Código', f.codigo, editar ? 'Fixo depois de criado.' : 'Vai no fim da mensagem do WhatsApp: (ref: CÓDIGO). Vazio = gerado pelo nome.'),
        campo('Investimento no anúncio (R$)', f.investimento, 'Pode atualizar ao longo da campanha.'),
        campo('Início', f.inicio), campo('Fim (opcional)', f.fim),
        campo('Cliques informados pelo gerenciador', f.cliquesInformados, 'Só para anúncio que abre o WhatsApp direto, sem o nosso link.'),
        campo('Página do site', f.urlSite, 'Para onde vai o anúncio de site. Vazio = página inicial.')
      ]),
      campo('Mensagem que já vem escrita no WhatsApp', f.mensagem, 'O código é acrescentado no fim automaticamente.'),
      campo('Frases da mensagem pronta do anúncio (uma por linha, opcional)', f.frases, 'Para anúncio de mensagem do Meta sem o código: uma frase (12 letras ou mais) que identifica a campanha.'),
      campo('Observação', f.observacao)
    ],
    rodape: [botao('Cancelar', '', function () { m.fechar(); }), btn]
  });
}

/* ------------------------------------------------------------------ PERÍODO analisado (vale para as duas visões) */
function ymdBelem(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Belem' }).format(d); }
function menosDias(ymd, n) { var d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }
function periodoDoAtalho(a) {
  var hoje = ymdBelem(new Date()), y = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  if (a === 'hoje') return { de: hoje, ate: hoje };
  if (a === '7') return { de: menosDias(hoje, 6), ate: hoje };
  if (a === '30') return { de: menosDias(hoje, 29), ate: hoje };
  if (a === 'mes') return { de: hoje.slice(0, 8) + '01', ate: hoje };
  var ym = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
  return { de: ym + '-01', ate: menosDias(hoje.slice(0, 8) + '01', 1) };
}
/* a tela sempre abre em "Hoje" (pedido do usuário 07/12/2026): é o que mais se olha e é a consulta mais rápida ao Clinilink */
var ph = periodoDoAtalho('hoje');
var PER = { atalho: 'hoje', de: ph.de, ate: ph.ate };
function qsPeriodo() { return 'desde=' + PER.de + '&ate=' + PER.ate; }
function marcarPeriodo() {
  document.querySelectorAll('[data-per]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-per') === PER.atalho ? 'true' : 'false'); });
  document.getElementById('per-de').value = PER.de; document.getElementById('per-ate').value = PER.ate;
  document.getElementById('per-ate').max = ymdBelem(new Date()); document.getElementById('per-de').max = ymdBelem(new Date());
}
function usarPeriodo(p) {
  if (!p.de || !p.ate) { aviso('Escolha as duas datas.', 'erro'); return; }
  if (p.de > p.ate) { aviso('A data inicial precisa ser antes da final.', 'erro'); return; }
  PER = p;
  marcarPeriodo();
  return VISAO === 'geral' ? carregarGeral() : carregar();
}
document.querySelectorAll('[data-per]').forEach(function (b) { b.addEventListener('click', function () { var a = b.getAttribute('data-per'), p = periodoDoAtalho(a); usarPeriodo({ atalho: a, de: p.de, ate: p.ate }); }); });
document.getElementById('per-aplicar').addEventListener('click', function () { usarPeriodo({ atalho: 'custom', de: document.getElementById('per-de').value, ate: document.getElementById('per-ate').value }); });
function textoPeriodo(de, ate) { return de === ate ? dBRfull(de) : dBRfull(de) + ' a ' + dBRfull(ate); }

/* ------------------------------------------------------------------ VISÃO GERAL: todas as conversas que vieram de anúncio da Meta */
var GER = { d: null };
var ORIGEM = { facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp (Status)' };
function cor(cls, txt) { return h('b', { class: cls, text: txt }); }
/* logo da rede social de origem (SVG fixo, sem dado do usuário) */
var LOGO_REDE = {
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M13.4 19.5v-6.3h2.1l.32-2.45H13.4V9.2c0-.71.2-1.19 1.22-1.19h1.3V5.82a17 17 0 0 0-1.9-.1c-1.88 0-3.17 1.15-3.17 3.26v1.8H8.73v2.45h2.12v6.27z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="fn-ig" cx="30%" cy="107%" r="150%"><stop offset="0" stop-color="#fdf497"/><stop offset=".05" stop-color="#fdf497"/><stop offset=".45" stop-color="#fd5949"/><stop offset=".6" stop-color="#d6249f"/><stop offset=".9" stop-color="#285AEB"/></radialGradient></defs><rect width="24" height="24" rx="6.5" fill="url(#fn-ig)"/><rect x="5.6" y="5.6" width="12.8" height="12.8" rx="3.8" fill="none" stroke="#fff" stroke-width="1.7"/><circle cx="12" cy="12" r="3.1" fill="none" stroke="#fff" stroke-width="1.7"/><circle cx="16.1" cy="7.9" r=".95" fill="#fff"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#25D366"/><path fill="#fff" d="M12 5.4a6.6 6.6 0 0 0-5.66 10l-.94 3.3 3.4-.9A6.6 6.6 0 1 0 12 5.4zm3.5 9.05c-.15.42-.86.8-1.2.84-.31.04-.7.06-2.26-.56-1.9-.78-3.12-2.73-3.21-2.85-.1-.13-.77-1.03-.77-1.96s.49-1.4.66-1.59c.17-.19.38-.24.5-.24h.37c.12 0 .28-.04.43.33l.6 1.45c.05.1.08.22.01.36l-.21.34-.32.35c-.1.1-.21.22-.09.43.12.2.54.9 1.17 1.46.8.72 1.48.94 1.69 1.04.2.1.33.09.45-.05l.66-.78c.15-.2.3-.17.49-.1l1.37.66c.2.1.34.15.39.23.05.09.05.5-.1.93z"/></svg>'
};
var NOME_REDE = { facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp' };
function logoRede(o, tam) {
  var el = h('span', { class: 'fn-logo', style: 'width:' + (tam || 16) + 'px;height:' + (tam || 16) + 'px' });
  if (LOGO_REDE[o]) el.innerHTML = LOGO_REDE[o]; else el.classList.add('vazio');
  return el;
}
/* linha "logo + nome do canal" usada nas tabelas de pessoas */
function canal(o) {
  return h('span', { class: 'fn-canal' }, [logoRede(o, 15), h('span', { text: ORIGEM[o] || o || 'origem não informada' })]);
}
/* resumo por canal de origem: logo, nome, quantos mandaram mensagem e quantos agendaram */
function resumoCanais(leads) {
  var c = {};
  leads.forEach(function (l) {
    var o = l.origem || 'outro';
    c[o] = c[o] || { msg: 0, ag: 0 };
    if (!l.noPeriodo || l.noPeriodo.mensagem) c[o].msg++;
    if (l.noPeriodo && l.noPeriodo.agendou) c[o].ag++;
  });
  var ordem = ['facebook', 'instagram', 'whatsapp'].concat(Object.keys(c).filter(function (o) { return !NOME_REDE[o]; }));
  return h('div', { class: 'fn-canais', role: 'list', 'aria-label': 'Canal de origem' }, ordem.map(function (o) {
    var v = c[o] || { msg: 0, ag: 0 };
    if (!NOME_REDE[o] && !v.msg && !v.ag) return null;
    return h('div', { class: 'fn-canal-c' + (v.msg || v.ag ? '' : ' zero'), role: 'listitem' }, [
      logoRede(o, 30),
      h('div', { class: 'fn-canal-t' }, [
        h('span', { class: 'fn-canal-n', text: NOME_REDE[o] || (o === 'outro' ? 'Sem origem' : o) }),
        h('span', { class: 'fn-canal-v' }, [h('b', { text: inteiro(v.msg) }), ' ' + (v.msg === 1 ? 'mensagem' : 'mensagens')]),
        h('small', { class: v.ag ? 'fn-canal-ag' : 'fn-p-mut', text: v.ag ? inteiro(v.ag) + ' agendou' + (v.ag > 1 ? '' : '') + ' · ' + porc(v.ag, v.msg || v.ag) : 'nenhum agendamento' })
      ])
    ]);
  }));
}

/* ------------------------------------------------------------------ AO VIVO: atualiza sozinho e toca um sininho quando entra agendamento novo */
var VIVO = { conhecidos: null, chavePeriodo: '', som: true, ctx: null, carregando: false, seq: 0, nova: null };
try { VIVO.som = localStorage.getItem('fn-som') !== 'nao'; } catch (e) {}
/* o navegador só deixa tocar som depois de um clique na página: o 1º clique libera o áudio */
document.addEventListener('pointerdown', function () { try { if (!VIVO.ctx) VIVO.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (VIVO.ctx.state === 'suspended') VIVO.ctx.resume(); } catch (e) {} }, { once: false, passive: true });
function sininho() {
  if (!VIVO.som) return;
  try {
    var ctx = VIVO.ctx || (VIVO.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === 'suspended') ctx.resume();
    [[1318.5, 0], [1760, 0.13]].forEach(function (n) {
      var o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + n[1];
      o.type = 'sine'; o.frequency.setValueAtTime(n[0], t0);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + 0.95);
    });
  } catch (e) {}
}
function chavesAgendados(d) {
  var k = {};
  (d.leads || []).forEach(function (l) { if (l.noPeriodo && l.noPeriodo.agendou) k[(l.atendimento || l.telefone) + ':' + (l.agendamentos || 1)] = l; });
  return k;
}
function avisarNovos(d) {
  var atual = chavesAgendados(d), per = d.desde + '|' + d.ate;
  if (VIVO.conhecidos && VIVO.chavePeriodo === per) {
    var novos = Object.keys(atual).filter(function (k) { return !VIVO.conhecidos[k]; }).map(function (k) { return atual[k]; });
    if (novos.length) {
      sininho();
      novos.slice(0, 3).forEach(function (l) {
        var oque = l.confirmacoes && l.confirmacoes.length ? (l.confirmacoes[l.confirmacoes.length - 1].servico || '').split(' - ')[0] : l.agendamento ? (l.agendamento.servico || '').split(' - ')[0] : '';
        aviso('🔔 Novo agendamento: ' + (l.contato || l.telefone) + (oque ? ' — ' + capitaliza(oque) : '') + ' (' + l.titulo + ')', 'ok');
      });
      if (novos.length > 3) aviso('🔔 + ' + (novos.length - 3) + ' agendamento(s) novo(s)', 'ok');
      document.title = '(' + novos.length + ') Funil de aquisição';
      setTimeout(function () { document.title = 'Clinex · Funil de aquisição'; }, 15000);
    }
  }
  VIVO.conhecidos = atual; VIVO.chavePeriodo = per;
}
function marcarVivo(d) {
  var el = document.getElementById('fn-vivo'); if (!el) return;
  limpar(el);
  el.appendChild(h('span', { class: 'fn-vivo-dot', 'aria-hidden': 'true' }));
  el.appendChild(h('span', { text: 'Ao vivo · atualizado às ' + qHora(d.geradoEm) }));
  el.appendChild(h('button', { type: 'button', class: 'fn-som', title: VIVO.som ? 'Desligar o som de novo agendamento' : 'Ligar o som de novo agendamento', 'aria-pressed': VIVO.som ? 'true' : 'false', text: VIVO.som ? '🔔 som ligado' : '🔕 som desligado', onclick: function () { VIVO.som = !VIVO.som; try { localStorage.setItem('fn-som', VIVO.som ? 'sim' : 'nao'); } catch (e) {} if (VIVO.som) sininho(); marcarVivo(d); } }));
}
var CACHE_GERAL = 'fn-geral-v1';
function lerCacheGeral(chave) { try { var c = JSON.parse(localStorage.getItem(CACHE_GERAL) || '{}'); return c[chave] || null; } catch (e) { return null; } }
function gravarCacheGeral(chave, d) {
  try {
    var c = JSON.parse(localStorage.getItem(CACHE_GERAL) || '{}');
    c[chave] = { em: Date.now(), d: d };
    Object.keys(c).sort(function (a, b) { return c[b].em - c[a].em; }).slice(3).forEach(function (k) { delete c[k]; });
    var txt = JSON.stringify(c);
    if (txt.length > 1200000) { var so = {}; so[chave] = c[chave]; txt = JSON.stringify(so); }
    if (txt.length <= 1200000) localStorage.setItem(CACHE_GERAL, txt); else localStorage.removeItem(CACHE_GERAL);
  } catch (e) {}
}
function chaveGer(d) { return d ? d.desde + '|' + d.ate : ''; }
function avisoAtual(txt) {
  var el = document.getElementById('fn-aviso-atual'); if (!el) return;
  limpar(el);
  if (txt) el.appendChild(h('div', { class: 'faixa' }, [ico('alert', 16), h('span', { text: txt })]));
}
function carregarGeral(silencioso) {
  var meta = document.getElementById('meta'), app = document.getElementById('app-geral');
  // a atualização automática não atropela um pedido em andamento; o pedido do usuário sempre vale (o anterior é ignorado)
  if (silencioso && VIVO.carregando) return Promise.resolve();
  var seq = ++VIVO.seq, chave = PER.de + '|' + PER.ate;
  VIVO.carregando = true; clearTimeout(VIVO.nova);
  if (!silencioso) {
    var c = lerCacheGeral(chave);
    if (chaveGer(GER.d) !== chave) {
      avisoAtual('');
      if (c) { GER.d = c.d; desenharGeral(); marcarVivo(c.d); } else { limpar(app); meta.textContent = ''; }
    }
    mostrarCarga(app, textoCarga());
  }
  var y = window.scrollY;
  return api('GET', '/painel/receptivo/funil/geral.json?' + qsPeriodo())
    .then(function (d) {
      if (seq !== VIVO.seq) return;
      GER.d = d; gravarCacheGeral(chave, d); tirarCarga(app); desenharGeral(); marcarVivo(d); avisarNovos(d);
      if (silencioso) window.scrollTo(0, y);
    })
    .catch(function (e) {
      if (seq !== VIVO.seq) return;
      tirarCarga(app);
      if (chaveGer(GER.d) === chave) { avisoAtual('Não consegui atualizar agora (' + e.message + '). Os números abaixo são da última atualização; tento de novo em 30 s.'); return; }
      meta.textContent = '';
      limpar(app).appendChild(h('div', { class: 'faixa' }, [ico('alert', 16), h('span', { text: 'O banco de dados está lento e o funil ainda não carregou (' + e.message + '). Tento de novo sozinho em 15 s.' })]));
      VIVO.nova = setTimeout(function () { if (VIVO_VISAO() === 'geral') carregarGeral(); }, 15000);
    })
    .then(function () { if (seq === VIVO.seq) { VIVO.carregando = false; tirarCarga(app); } });
}
/* a cada 30 s, só com a aba visível, na visão geral e sem nenhuma lista aberta */
setInterval(function () {
  if (document.visibilityState !== 'visible' || VIVO_VISAO() !== 'geral' || (typeof pilha !== 'undefined' && pilha.length)) return;
  carregarGeral(true);
}, 30000);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && VIVO_VISAO() === 'geral' && !(typeof pilha !== 'undefined' && pilha.length)) carregarGeral(true); });
function VIVO_VISAO() { return typeof VISAO === 'undefined' ? 'geral' : VISAO; }
function desenharGeral() {
  var d = GER.d, app = limpar(document.getElementById('app-geral')), meta = document.getElementById('meta');
  if (d.aviso) { app.appendChild(h('div', { class: 'faixa' }, [ico('alert', 16), h('span', { text: 'O painel está sem o Supabase configurado.' })])); meta.textContent = ''; return; }
  meta.textContent = textoPeriodo(d.desde, d.ate) + ' · cada etapa conta no dia em que aconteceu · atualizado às ' + qHora(d.geradoEm);
  avisoAtual(d.avisoAtualizacao || '');
  meta.title = 'Mensagem no dia em que chegou, agendamento no dia em que foi agendado, pagamento no dia do pagamento, consulta no dia da consulta.';
  // o aviso de "consulta completa do Clinilink não respondeu" não aparece mais na tela (pedido em 05/12): o funil usa o caminho alternativo
  // em silêncio; o motivo continua em d.avisoClinilink para diagnóstico.
  if (d.avisoClinilink) console.warn('[funil] ' + d.avisoClinilink);
  var t = d.total;
  if (!t.pessoas && !t.agendaram && !t.pagaram && !t.atendidos) { app.appendChild(h('section', { class: 'cartao' }, vazio('Nenhuma conversa de anúncio neste período.', 'Toda conversa que chega pelo anúncio da Meta (Facebook, Instagram, Status) aparece aqui com a etiqueta AD da Inovstar.'))); return; }
  // cada card abre a lista de quem entra nele (nome, número, anúncio e o que agendou)
  // MÉTRICAS: 5 etapas do funil numa linha (cor no topo, "Ver quem" abre a lista) + 2 cards largos de receita
  function metrica(o) {
    return h('button', { type: 'button', class: 'fn-m ' + o.tom, onclick: function () { abrirMetrica(o.chave, o.rotulo); } }, [
      h('span', { class: 'fn-m-r', text: o.rotulo }),
      h('b', { class: 'fn-m-v' }, [o.valor, o.unidade ? h('small', { class: 'fn-m-u', text: ' ' + o.unidade }) : null]),
      h('span', { class: 'fn-m-s', text: o.sub }),
      o.sub2 ? h('span', { class: 'fn-m-s fn-m-dest', text: o.sub2 }) : null,
      h('span', { class: 'fn-m-ver', text: 'Ver quem →' })
    ]);
  }
  app.appendChild(h('div', { class: 'fn-metricas' }, [
    metrica({ tom: 't-azul', rotulo: 'Mandaram mensagem', valor: inteiro(t.pessoas), sub: 'vieram do anúncio', chave: 'mensagem' }),
    // o número grande é o de AGENDAMENTOS (uma conversa pode agendar mais de um paciente); embaixo, as conversas e a conversão
    metrica({ tom: 't-verde', rotulo: 'Agendaram', valor: inteiro(t.agendamentos || t.agendaram), unidade: (t.agendamentos || t.agendaram) === 1 ? 'agendamento' : 'agendamentos', sub: inteiro(t.agendaram) + ' ' + (t.agendaram === 1 ? 'conversa agendou' : 'conversas agendaram'), sub2: t.pessoas && t.agendaram <= t.pessoas ? porc(t.agendaram, t.pessoas) + ' de conversão (' + inteiro(t.agendaram) + ' de ' + inteiro(t.pessoas) + ')' : '', chave: 'agendou' }),
    metrica({ tom: 't-verm', rotulo: 'Não agendaram', valor: inteiro(t.naoAgendaram), sub: t.pessoas ? porcEtapa(t.naoAgendaram, t.pessoas) + ' das conversas' : 'das conversas do período', chave: 'naoAgendou' }),
    metrica({ tom: 't-roxo', rotulo: 'Pagaram na clínica', valor: inteiro(t.pagaram), sub: 'no dia do pagamento', chave: 'pagou' }),
    metrica({ tom: 't-teal', rotulo: 'Atendidos pelo médico', valor: inteiro(t.atendidos), sub: 'no dia da consulta', chave: 'atendido' })
  ]));
  var efetivo = t.projecao > 0 ? Math.min(100, t.receita / t.projecao * 100) : 0;
  var ns = noShowsDaProjecao(d.leads || []);
  app.appendChild(h('div', { class: 'fn-receitas' }, [
    h('button', { type: 'button', class: 'fn-rec', onclick: function (e) { if (ns.n && e.target.closest && e.target.closest('.fn-ns')) return abrirNoShows(ns); abrirMetrica('agendou', 'Projeção de receita'); } }, [
      h('span', { class: 'fn-rec-r', text: 'Projeção de receita' }),
      h('b', { class: 'fn-rec-v', text: reais(t.projecao) }),
      h('span', { class: 'fn-rec-s', text: 'valor do que foi agendado no período · ' + inteiro(t.agendamentos || t.agendaram) + ' agendamento(s)' }),
      ns.n ? h('span', { class: 'fn-ns', title: 'Ver os pacientes que faltaram' }, [
        h('span', { class: 'fn-ns-l' }, [h('span', { class: 'fn-ns-tag', text: 'No-show' }), h('b', { text: reais(ns.v) }), h('small', { text: inteiro(ns.n) + (ns.n === 1 ? ' paciente faltou' : ' pacientes faltaram') + (t.projecao > 0 ? ' · ' + N0.format(Math.min(100, ns.v / t.projecao * 100)) + '% da projeção' : '') })]),
        ns.nA ? h('span', { class: 'fn-ns-a' }, [h('b', { text: reais(ns.vA) }), h('span', { text: 'para a equipe recuperar (' + inteiro(ns.nA) + ') →' })]) : h('span', { class: 'fn-ns-a', text: 'todos já remarcaram →' })
      ]) : h('span', { class: 'fn-ns ok' }, h('span', { class: 'fn-ns-l', text: 'Nenhum no-show entre os agendados do período' }))
    ]),
    h('button', { type: 'button', class: 'fn-rec efetivada', onclick: function () { abrirMetrica('pagou', 'Receita efetivada'); } }, [
      h('span', { class: 'fn-rec-r', text: 'Receita efetivada' }),
      h('b', { class: 'fn-rec-v', text: reais(t.receita) }),
      h('span', { class: 'fn-rec-s', text: 'faturado no Clinilink no período · ' + (t.projecao > 0 ? N0.format(efetivo) + '% da projeção' : 'sem projeção no período') }),
      h('span', { class: 'fn-rec-barra', 'aria-hidden': 'true' }, h('i', { style: 'width:' + efetivo.toFixed(1) + '%' }))
    ])
  ]));
  // etapa 2 mostra os AGENDAMENTOS (uma conversa pode agendar 2 serviços: consulta + exame), como o card; a conversão segue por conversa
  var nAg = t.agendamentos || t.agendaram;
  var passos = [
    ['1. Vieram do anúncio e mandaram mensagem', t.pessoas, 'pessoas'],
    ['2. Agendamentos (' + inteiro(t.agendaram) + (t.agendaram === 1 ? ' conversa)' : ' conversas)'), nAg, nAg === 1 ? 'agendamento' : 'agendamentos', porcEtapa(t.agendaram, t.pessoas), [{ valor: inteiro(t.agendaram), rotulo: t.agendaram === 1 ? 'conversa agendou' : 'conversas agendaram' }, { valor: porcEtapa(t.agendaram, t.pessoas), rotulo: 'das conversas agendaram' }]],
    ['3. Pagaram na clínica', t.pagaram, 'pagaram', (t.agendaram ? porcEtapa(t.pagaram, t.agendaram) : ''), [{ valor: porcEtapa(t.pagaram, t.agendaram), rotulo: 'das conversas que agendaram' }]],
    ['4. Atendidos pelo médico', t.atendidos, 'atendidos', (t.pagaram ? porcEtapa(t.atendidos, t.pagaram) : ''), [{ valor: porcEtapa(t.atendidos, t.pagaram), rotulo: 'de quem pagou' }]]
  ];
  var linhasFunil = passos.map(function (p) {
    return { rotulo: p[0], valor: p[1], texto: inteiro(p[1]), extra: p[3] || '', conv: p[4] ? p[4][p[4].length - 1] : null, dica: { titulo: p[0], linhas: [{ valor: inteiro(p[1]), rotulo: p[2] }].concat(p[4] || []), nota: 'Clique para ver quem' } };
  });
  app.appendChild(h('div', { class: 'g12' }, blocoCartao('Funil geral dos anúncios', 'Cada etapa conta no dia em que aconteceu no período escolhido (quem agendou hoje pode ter escrito antes). Não agendaram: ' + inteiro(t.naoAgendaram) + ' das conversas do período.',
    funilForma(linhasFunil, t.pessoas ? { taxa: porcEtapa(t.atendidos, t.pessoas), texto: inteiro(t.atendidos) + ' de ' + inteiro(t.pessoas) + ' que mandaram mensagem foram atendidos pelo médico' } : { taxa: '–', texto: 'nenhuma mensagem nova de anúncio no período; quem agendou, pagou ou foi atendido escreveu antes' }), 12)));

  // PERFORMANCE DOS ANÚNCIOS (ui-performance.ts, pedido de 09/12/2026): substitui a tabela "Por anúncio". Visões Funil/Receita/Custo/
  // Qualidade, por anúncio ou por etiqueta, destaques, sinal, comparação com o período anterior, investimento, CSV e os gráficos.
  pfBloco(d).forEach(function (el) { if (el) app.appendChild(el); });
}
/* Funil geral dos anúncios em forma de funil (pedido de 15/12/2026, como a imagem de referência): uma faixa por etapa, largura pelo
   número (piso de 20% para a etapa pequena continuar legível), nome à esquerda, conversão da etapa à direita e a conversão total
   embaixo. Cores: paleta própria validada no claro e no escuro (--fu1..--fu4), sempre com o nome escrito ao lado. Clique abre quem.
   Tela estreita: volta às barras. */
var FU_CHAVES = ['mensagem', 'agendou', 'pagou', 'atendido'];
function funilForma(linhas, total) {
  var desenho = responsivo(function (W) {
    var maxL = Math.max.apply(null, linhas.map(function (l) { return l.rotulo.length; })), maxC = Math.max.apply(null, linhas.map(function (l) { return l.conv ? (l.conv.valor + ' ' + l.conv.rotulo).length : 13; }));
    var lado = Math.max(maxL * 7.1, maxC * 6.6) + 44, FW = Math.min(620, Math.round(W * 0.5), Math.round(W - 2 * lado));
    if (FW < 220) return h('div', { class: 'fn-barras' }, barras(linhas, { alta: true, cor: 'var(--g1)' }));
    var n = linhas.length, BH = 62, GAP = 4, TOP = 4, cx = Math.round(W / 2), H = TOP + n * BH + (n - 1) * GAP + 4;
    var max = Math.max.apply(null, linhas.map(function (l) { return l.valor; }).concat([1]));
    var larg = function (v) { return FW * (0.2 + 0.8 * Math.max(0, v) / max); };
    var esqX = cx - FW / 2 - 30, dirX = cx + FW / 2 + 30, g = [];
    linhas.forEach(function (l, i) {
      var y0 = TOP + i * (BH + GAP), y1 = y0 + BH, ym = y0 + BH / 2, wt = larg(l.valor), wb = i < n - 1 ? larg(linhas[i + 1].valor) : wt * 0.8, wm = (wt + wb) / 2;
      var pts = [[cx - wt / 2, y0], [cx + wt / 2, y0], [cx + wb / 2, y1], [cx - wb / 2, y1]].map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
      var nome = l.rotulo.replace(/^\d+\.\s*/, '');
      var faixa = sv('g', { class: 'fu-faixa', role: 'button', 'aria-label': l.rotulo + ': ' + l.texto + (l.conv ? ', ' + l.conv.valor + ' ' + l.conv.rotulo : '') + '. Ver quem', onclick: function () { abrirMetrica(FU_CHAVES[i], nome); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirMetrica(FU_CHAVES[i], nome); } } }, [
        sv('polygon', { points: pts, style: 'fill:var(--fu' + (i + 1) + ')' }),
        sv('text', { x: cx, y: ym, class: 'fu-v', 'text-anchor': 'middle', 'dominant-baseline': 'central', text: l.texto })
      ]);
      ligarTip(faixa, function () { return l.dica; });
      g.push(sv('line', { x1: esqX + 8, y1: ym, x2: cx - wm / 2 - 5, y2: ym, class: 'fu-lig' }), sv('circle', { cx: cx - wm / 2 - 5, cy: ym, r: 2.5, class: 'fu-pt' }),
        sv('text', { x: esqX, y: ym, class: 'fu-r', 'text-anchor': 'end', 'dominant-baseline': 'central', text: l.rotulo }),
        sv('line', { x1: cx + wm / 2 + 5, y1: ym, x2: dirX - 8, y2: ym, class: 'fu-lig' }), sv('circle', { cx: cx + wm / 2 + 5, cy: ym, r: 2.5, class: 'fu-pt' }),
        sv('text', { x: dirX, y: ym, class: 'fu-c', 'dominant-baseline': 'central' }, l.conv ? [sv('tspan', { class: 'fu-cb', text: l.conv.valor }), sv('tspan', { text: ' ' + l.conv.rotulo })] : [sv('tspan', { text: 'início do funil' })]),
        faixa);
    });
    return sv('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, class: 'fu-svg', role: 'group', 'aria-label': 'Funil geral dos anúncios' }, g);
  }, 270);
  return h('div', { class: 'fu' }, [desenho, h('p', { class: 'fu-tot' }, [h('span', { text: 'Conversão total: ' }), h('b', { text: total.taxa }), h('span', { text: ' · ' + total.texto })])]);
}
var METRICA = { mensagem: 'mandaram mensagem', agendou: 'agendaram', naoAgendou: 'não agendaram', pagou: 'pagaram', atendido: 'foram atendidos' };
function textoAgendou(l) {
  if (!l.agendou) return 'Não';
  // mais de um agendamento na mesma conversa (a pessoa agendou para ela e para outro paciente)
  if (l.confirmacoes && l.confirmacoes.length > 1) {
    return l.confirmacoes.length + ' agendamentos: ' + l.confirmacoes.map(function (c) {
      return (c.paciente ? c.paciente.split(' ').slice(0, 2).join(' ') + ' — ' : '') + (c.servico || '').split(' - ')[0].slice(0, 40) + (c.data ? ' (' + c.data.slice(0, 5) + ')' : '');
    }).join('; ') + ' (confirmados por ' + l.confirmacoes[0].quem + ')';
  }
  var oque = l.confirmacao ? ((l.confirmacao.servico || '').slice(0, 60) + (l.confirmacao.data ? ' · consulta ' + l.confirmacao.data : ''))
    : l.agendamento ? ((l.agendamento.servico || '').slice(0, 60) + ' · consulta ' + qDia(l.agendamento.data)) : '';
  var quem = l.confirmacao ? ' (confirmado por ' + l.confirmacao.quem + ')' : ' (Clinilink)';
  return 'Sim · ' + oque + quem;
}
/* nomes do Clinilink vêm em MAIÚSCULAS: "CONSULTA DERMATOLOGISTA - TAISSA COSTA" -> "Consulta Dermatologista - Taissa Costa" */
function capitaliza(t) {
  return String(t || '').toLowerCase().replace(/(^|[\s(\/-])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); })
    .replace(/\b(De|Da|Do|Das|Dos|E|Com|Em|Por|Para)\b/g, function (m) { return m.toLowerCase(); }).replace(/\bUsg\b/g, 'USG').replace(/\bPccu\b/g, 'PCCU');
}
function nomeCurto(n) { var p = String(n || '').trim().split(/\s+/); return capitaliza(p.length > 2 ? p[0] + ' ' + p[1] : p.join(' ')); }
function etiquetaSit(ok, texto) { return h('span', { class: 'fn-sit ' + (ok ? 'ok' : 'nao'), text: texto }); }
function blocoAgendou(l) {
  if (!l.agendou) return h('div', { class: 'fn-p' }, [etiquetaSit(false, 'Não agendou'), l.motivo ? h('small', { class: 'fn-p-mut', text: l.motivo }) : null]);
  var lista = l.confirmacoes && l.confirmacoes.length ? l.confirmacoes : l.agendamento ? [{ servico: l.agendamento.servico, data: l.agendamento.data ? qDia(l.agendamento.data) : '', quem: 'Clinilink', paciente: '' }] : [];
  var quem = l.confirmacoes && l.confirmacoes.length ? 'confirmado por ' + capitaliza(l.confirmacoes[0].quem) : 'achado no Clinilink';
  // agendamentos que contam no cartão e não vieram nas confirmações (ex.: retorno marcado pela equipe depois da consulta): aparecem aqui,
  // identificados, para a lista bater com o número do cartão (pedido do usuário 02/12/2026)
  var extras = (l.outrosAgendamentos || []).slice(0, Math.max(0, (l.agendamentos || 0) - lista.length));
  var total = lista.length + extras.length;
  return h('div', { class: 'fn-p' }, [
    etiquetaSit(true, total > 1 ? total + ' agendamentos' : 'Agendou')
  ].concat(lista.map(function (c) {
    // vários itens (coleta de exames): "HEMOGRAMA - COLETA, GLICEMIA - COLETA" -> "Hemograma, Glicemia" (sem profissional)
    var varios = /,/.test(c.servico || '');
    var serv = varios ? capitaliza((c.servico || '').replace(/\s+-\s+[^,]+/g, '')).slice(0, 90) : capitaliza((c.servico || '').split(' - ')[0]);
    var prof = varios ? '' : (c.servico || '').split(' - ')[1];
    return h('div', { class: 'fn-ag-item' }, [
      h('b', { text: (lista.length > 1 && c.paciente ? nomeCurto(c.paciente) + ': ' : '') + serv }),
      h('small', { text: [prof ? capitaliza(prof) : '', c.data ? 'consulta ' + String(c.data).slice(0, 5) : ''].filter(Boolean).join(' · ') })
    ]);
  })).concat(extras.map(function (a) {
    var serv = capitaliza(String(a.servico || '').replace(/\s*-?\s*\(?retorno\)?\s*/i, ' ').trim());
    return h('div', { class: 'fn-ag-item fn-ag-extra' }, [
      h('b', { text: '+ ' + (a.retorno ? 'Retorno: ' : '') + serv }),
      h('small', { text: [a.profissional ? capitaliza(a.profissional) : '', a.data ? 'consulta ' + qDia(a.data) : '', a.retorno || !a.valor ? 'sem custo' : reais(a.valor), a.retorno ? 'marcado pela equipe no Clinilink' : 'achado no Clinilink'].filter(Boolean).join(' · ') })
    ]);
  })).concat([h('small', { class: 'fn-p-mut', text: quem + (l.agendadoEm ? ' em ' + qDiaHora(l.agendadoEm) + (l.agendadoEmAprox ? ' (aprox.)' : '') : '') })]));
}
/* Consulta: Atendido e/ou No-show (faltou no Clinilink), com a coluna do paciente no funil No-show do CRM (pedido de 15/12/2026) */
// o agendamento foi achado pelo NOME do paciente: o cadastro no Clinilink tem outro telefone (caso Jackson, 15/12/2026)
function telCadastro(l) {
  return l.telCadastro ? h('small', { class: 'fn-p-cad', title: 'O cadastro do paciente no Clinilink tem outro telefone. O agendamento foi achado pelo nome do paciente na confirmação e o dia da consulta.', text: 'Clinilink: ' + l.telCadastro }) : null;
}
function blocoConsulta(l) {
  var partes = [];
  if (l.atendido) partes.push(etiquetaSit(true, 'Atendido' + (l.atendidoEm ? ' ' + qDia(l.atendidoEm) : '')), l.agendamento && l.agendamento.profissional ? h('small', { class: 'fn-p-mut', text: nomeCurto(l.agendamento.profissional) }) : null);
  (l.faltas || []).forEach(function (f) {
    partes.push(h('span', { class: 'fn-sit ns', title: 'Faltou à consulta de ' + qDia(f.data) + (f.servico ? ' (' + capitaliza(String(f.servico).split(' - ')[0]) + ')' : '') + ' no Clinilink', text: 'No-show ' + qDia(f.data) }));
    if (f.crm) {
      var tag = h('span', { class: 'fn-sit crm', title: 'O paciente está no funil No-show do CRM, na coluna ' + f.crm.coluna, text: 'CRM No-show · ' + f.crm.coluna });
      if (f.crm.cor) tag.style.setProperty('--cor', f.crm.cor);
      partes.push(tag, h('small', { class: 'fn-p-mut', text: 'na coluna desde ' + qDia(f.crm.desde) }));
    } else if (f.crm === null) partes.push(h('small', { class: 'fn-p-mut', text: 'ainda não está no CRM de No-show' }));
  });
  return partes.length ? h('div', { class: 'fn-p fn-cons' }, partes) : h('span', { class: 'fn-p-mut', text: '—' });
}
function tabelaPessoas(leads) {
  if (!leads.length) return vazio('Ninguém nesta lista no período.');
  return h('div', { class: 'tbl-w' }, h('table', { class: 'tbl fn-pessoas' }, [
    h('thead', null, h('tr', null, [['Pessoa'], ['Anúncio'], ['Agendamento'], ['Valor', 'dir'], ['Pagamento'], ['Consulta']].map(function (x) { return h('th', { scope: 'col', class: x[1] || null, text: x[0] }); }))),
    h('tbody', null, leads.map(function (l) {
      return h('tr', null, [
        h('td', null, h('div', { class: 'fn-p' }, [h('b', { class: 'fn-p-nome', text: l.contato || '—' }), h('span', { class: 'fn-p-tel', text: l.telefone }), telCadastro(l), h('small', { class: 'fn-p-mut', text: 'chegou ' + qDiaHora(l.quando) })])),
        h('td', null, h('div', { class: 'fn-p' }, [h('span', { text: l.titulo }), h('small', { class: 'fn-p-mut' }, canal(l.origem))])),
        h('td', null, blocoAgendou(l)),
        h('td', { class: 'num dir' }, l.valorAgendado ? h('b', { text: reais(l.valorAgendado) }) : h('span', { class: 'fn-p-mut', text: '—' })),
        h('td', null, l.pagou ? h('div', { class: 'fn-p' }, [etiquetaSit(true, 'Pago' + (l.pagoEm ? ' ' + qDia(l.pagoEm) : '')), l.valorPago ? h('b', { text: reais(l.valorPago) }) : null, l.operadora ? h('small', { class: 'fn-p-mut', text: 'caixa: ' + nomeCurto(l.operadora) }) : null]) : l.quitadoNaoConfirmado ? h('div', { class: 'fn-p', title: 'O agendamento está quitado na agenda do Clinilink, mas a consulta completa (O.S. e pagamento) não respondeu para este telefone agora: não entra na receita até confirmar.' }, [etiquetaSit(false, 'Quitado na agenda'), h('small', { class: 'fn-p-mut', text: 'pagamento não confirmado' })]) : h('span', { class: 'fn-p-mut', text: '—' })),
        h('td', null, blocoConsulta(l))
      ]);
    }))
  ]));
}
/* última mensagem da conversa: quem falou (Paciente / Amanda / Equipe: nome), o trecho e a hora */
function blocoUltima(u) {
  if (!u) return h('span', { class: 'fn-p-mut', text: 'ainda não conferida (até 10 min)' });
  var quem = u.de === 'paciente' ? 'Paciente' : u.de === 'amanda' ? 'Amanda (IA)' : 'Equipe' + (u.nome ? ': ' + u.nome : '');
  return h('div', { class: 'fn-p' }, [
    h('span', { class: 'fn-quem ' + u.de, text: quem }),
    h('span', { class: 'fn-ult', text: '“' + u.texto.replace(/\s+/g, ' ').slice(0, 110) + (u.texto.length > 110 ? '…' : '') + '”' }),
    h('small', { class: 'fn-p-mut', text: qDiaHora(u.em) })
  ]);
}
/* quem não agendou: Pessoa | Anúncio | Motivo | Última mensagem, com o resumo dos motivos no topo */
function categoriaMotivo(m) {
  m = m || '';
  if (/SEM RESPOSTA|encerrado sem resposta/i.test(m)) return 'Sem resposta nossa';
  if (/depois que a Amanda/i.test(m)) return 'Parou após a Amanda';
  if (/depois da equipe/i.test(m)) return 'Parou após a equipe';
  if (/Amanda se despediu/i.test(m)) return 'Amanda se despediu';
  if (/falha t[eé]cnica/i.test(m)) return 'Falha técnica da IA';
  if (/^Passou para a equipe/i.test(m)) return 'Passou para a equipe';
  if (/Atendida direto/i.test(m)) return 'Só a equipe atendeu';
  return 'Outros';
}
function tabelaNaoAgendou(leads) {
  if (!leads.length) return vazio('Ninguém nesta lista no período.');
  // motivos AGRUPADOS em poucas categorias curtas (o detalhe fica na linha); clicar filtra a tabela
  var cont = {}, linhas = [], chips = [];
  leads.forEach(function (l) { var c = categoriaMotivo(l.motivo); cont[c] = (cont[c] || 0) + 1; });
  function filtrar(cat, btn) {
    chips.forEach(function (b) { b.classList.toggle('on', b === btn); b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
    linhas.forEach(function (tr) { tr.style.display = !cat || tr.getAttribute('data-cat') === cat ? '' : 'none'; });
  }
  function chip(cat, n) {
    var b = h('button', { type: 'button', class: 'fn-motivo' + (cat ? '' : ' on'), 'aria-pressed': cat ? 'false' : 'true', onclick: function () { filtrar(cat, b); } }, [h('b', { text: String(n) }), ' ' + (cat || 'Todos'), cat ? h('em', { text: porc(n, leads.length) }) : null]);
    chips.push(b); return b;
  }
  var resumo = h('div', { class: 'fn-motivos', role: 'group', 'aria-label': 'Filtrar por motivo' }, [chip('', leads.length)].concat(Object.keys(cont).sort(function (a, b) { return cont[b] - cont[a]; }).map(function (c) { return chip(c, cont[c]); })));
  var tabela = h('div', { class: 'tbl-w' }, h('table', { class: 'tbl fn-pessoas' }, [
    h('thead', null, h('tr', null, ['Pessoa', 'Anúncio', 'Motivo', 'Última mensagem'].map(function (x) { return h('th', { scope: 'col', text: x }); }))),
    h('tbody', null, leads.map(function (l) {
      var tr = h('tr', { 'data-cat': categoriaMotivo(l.motivo) }, [
        h('td', null, h('div', { class: 'fn-p' }, [h('b', { class: 'fn-p-nome', text: l.contato || '—' }), h('span', { class: 'fn-p-tel', text: l.telefone }), telCadastro(l), h('small', { class: 'fn-p-mut', text: 'chegou ' + qDiaHora(l.quando) })])),
        h('td', null, h('div', { class: 'fn-p' }, [h('span', { text: l.titulo }), h('small', { class: 'fn-p-mut' }, canal(l.origem))])),
        h('td', null, h('div', { class: 'fn-p' }, [etiquetaSit(false, 'Não agendou'), h('span', { text: l.motivo || '—' })])),
        h('td', null, blocoUltima(l.ultima))
      ]);
      linhas.push(tr); return tr;
    }))
  ]));
  return [resumo, tabela];
}
/* no-show entre quem agendou no período: valor das consultas em que faltou; "a recuperar" = ainda não remarcou nem foi dado como perdido (no CRM de No-show fora de
   Agendado, Recuperado e Perdido, e sem atendimento depois da falta) */
function noShowsDaProjecao(leads) {
  var r = { n: 0, v: 0, nA: 0, vA: 0, leads: [], atacar: {} };
  leads.forEach(function (l, i) {
    if (!l.noPeriodo || !l.noPeriodo.agendou || !l.faltas || !l.faltas.length) return;
    var atacar = false;
    l.faltas.forEach(function (f) {
      var v = Number(f.valor) || 0, col = f.crm && f.crm.coluna || '';
      var remarcou = /agendado|recuperado|perdido/i.test(col) || (l.atendido && l.atendidoEm && l.atendidoEm > f.data);
      r.v += v; if (!remarcou) { r.vA += v; atacar = true; }
    });
    r.n++; r.leads.push(l); if (atacar) { r.nA++; r.atacar[i] = true; }
  });
  // quem a equipe ainda tem que atacar vem primeiro
  r.leads.sort(function (a, b) { var x = r.leads.indexOf(a), y = r.leads.indexOf(b); return (pendente(b) - pendente(a)) || (x - y); });
  function pendente(l) { return l.faltas.some(function (f) { var col = f.crm && f.crm.coluna || ''; return !(/agendado|recuperado|perdido/i.test(col) || (l.atendido && l.atendidoEm && l.atendidoEm > f.data)); }) ? 1 : 0; }
  return r;
}
function abrirNoShows(ns) {
  modal({ titulo: 'No-show da projeção de receita', sub: inteiro(ns.n) + (ns.n === 1 ? ' paciente agendou e faltou' : ' pacientes agendaram e faltaram') + ' · ' + reais(ns.v) + (ns.nA ? ' · ' + reais(ns.vA) + ' para a equipe recuperar (' + inteiro(ns.nA) + ')' : ' · todos já remarcaram'), largura: 1200, gaveta: true, corpo: tabelaPessoas(ns.leads) });
}
function abrirMetrica(chave, rotulo) {
  var leads = (GER.d.leads || []).filter(function (l) { return l.noPeriodo && l.noPeriodo[chave]; });
  if (chave === 'naoAgendou') { modal({ titulo: rotulo, sub: inteiro(leads.length) + ' pessoa(s) que escreveram em ' + textoPeriodo(GER.d.desde, GER.d.ate) + ' e não agendaram', largura: 1000, gaveta: true, corpo: tabelaNaoAgendou(leads) }); return; }
  // agendaram: diz também quantos AGENDAMENTOS (o cartão mostra os dois números; uma pessoa pode ter mais de um, ex.: consulta + retorno)
  var nAg = 0, nRet = 0;
  if (chave === 'agendou') leads.forEach(function (l) { nAg += l.agendamentos || 0; (l.outrosAgendamentos || []).forEach(function (a) { if (a.retorno) nRet++; }); });
  var extraSub = chave === 'agendou' && nAg > leads.length ? ' · ' + inteiro(nAg) + ' agendamentos' + (nRet ? ' (' + nRet + (nRet > 1 ? ' retornos' : ' retorno') + ')' : '') : '';
  modal({ titulo: rotulo, sub: inteiro(leads.length) + ' pessoa(s) que ' + METRICA[chave] + ' em ' + textoPeriodo(GER.d.desde, GER.d.ate) + extraSub, largura: 1200, gaveta: true, corpo: tabelaPessoas(leads) });
}
function abrirAnuncio(a) {
  var leads = (GER.d.leads || []).filter(function (l) { return l.titulo === a.titulo; });
  modal({ titulo: a.titulo, sub: inteiro(a.pessoas) + ' mandaram mensagem · ' + inteiro(a.agendaram) + ' agendaram no período · ' + (a.etiqueta || 'sem etiqueta'), largura: 1200, gaveta: true, corpo: [pfResumoAnuncio(a), resumoCanais(leads), tabelaPessoas(leads)] });
}

${performanceJs}
/* ------------------------------------------------------------------ troca de visão */
var VISAO = 'geral';
/* Enxugamento v4 (17/12/2026): sem as visões Por campanha e Site clinex.com.br; fica só a visão geral dos anúncios */
function mostrarVisao(v) {
  VISAO = v; try { localStorage.setItem('fn-visao', v); } catch (e) {}
  document.querySelectorAll('[data-visao]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-visao') === v ? 'true' : 'false'); });
  document.getElementById('app-geral').style.display = v === 'geral' ? '' : 'none';
  document.getElementById('app').style.display = v === 'geral' ? 'none' : '';
  document.getElementById('avisos').style.display = v === 'geral' ? 'none' : '';
  document.getElementById('btn-nova').style.display = v === 'campanhas' ? '' : 'none';
  return v === 'geral' ? carregarGeral() : carregar();
}
document.querySelectorAll('[data-visao]').forEach(function (b) { b.addEventListener('click', function () { mostrarVisao(b.getAttribute('data-visao')); }); });
document.getElementById('btn-atualizar').addEventListener('click', function () { return VISAO === 'geral' ? carregarGeral() : carregar(); });
document.getElementById('btn-nova').addEventListener('click', function () { if (FN.d && FN.d.aviso) { aviso('Antes, crie as tabelas do funil no Supabase (veja o aviso).', 'erro'); return; } formCampanha(null); });
marcarPeriodo();
mostrarVisao(VISAO);
})();
`;
