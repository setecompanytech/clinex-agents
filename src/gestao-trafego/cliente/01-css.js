  /* ------------------------------------------------------------------ estilo (usa as variáveis de cor da V2: claro e escuro) */
  const estilo = document.createElement('style');
  estilo.id = 'gt-css';
  estilo.textContent = `
.gt{display:block;--meta:light-dark(#2c63c9,#7aaaff);--google:light-dark(#d9480f,#ff9254)}
.gt *{box-sizing:border-box}
.gt-ic{flex:none;display:block}
.gt-logo{width:100%;height:100%;display:block}
.gt-plat{display:inline-block;width:var(--s);height:var(--s);flex:none;vertical-align:middle}
.gt-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.gt-top{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px}
.gt-tt{display:flex;gap:12px;align-items:center}
.gt-tt h1{font-size:clamp(22px,2.6vw,29px);letter-spacing:-.03em;margin:0;line-height:1.15}
.gt-crumb{font-size:12.5px;color:var(--mut);margin-bottom:4px}.gt-crumb span{margin:0 4px}.gt-crumb b{color:var(--ink)}
.gt-sub{color:var(--mut);margin:4px 0 0;font-size:13.5px}
.gt-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.gt-demo{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--warnb);color:var(--warn);border:1px solid color-mix(in srgb,var(--warn) 30%,transparent);border-radius:12px;padding:9px 14px;font-size:13px;font-weight:600;margin-bottom:14px}
.gt-demo>b{font-weight:800;letter-spacing:.05em;text-transform:uppercase;font-size:11.5px}
.gt-demo .gt-btn{background:transparent;border-color:color-mix(in srgb,var(--warn) 40%,transparent);color:var(--warn)}
.gt-tabs{display:flex;gap:2px;overflow-x:auto;border-bottom:1px solid var(--line);margin-bottom:18px;scrollbar-width:thin}
.gt-tab{flex:none;display:inline-flex;align-items:center;gap:7px;border:0;background:none;padding:10px 12px;font:inherit;font-weight:700;font-size:13.5px;color:var(--mut);border-bottom:2px solid transparent;white-space:nowrap;cursor:pointer;margin-bottom:-1px}
.gt-tab:hover{color:var(--ink)}
.gt-tab[aria-selected=true]{color:var(--acc);border-bottom-color:var(--acc)}
.gt-cnt{font-size:11px;background:var(--panel2);border-radius:99px;padding:0 7px;color:var(--mut);font-weight:800}
.gt-btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:10px;padding:7px 12px;font:inherit;font-weight:700;font-size:13px;white-space:nowrap;cursor:pointer;min-height:34px}
.gt-btn:hover{border-color:var(--acc);color:var(--acc)}
.gt-btn:disabled{opacity:.5;cursor:not-allowed}
.gt-btn.pri{background:var(--acc);border-color:var(--acc);color:#fff}.gt-btn.pri:hover{filter:brightness(1.08);color:#fff}
.gt-btn.sm{padding:4px 9px;font-size:12px;min-height:28px;border-radius:8px}
.gt-btn.ghost{background:none;border-color:transparent}.gt-btn.ghost:hover{background:var(--panel2)}
.gt-btn.on{background:var(--acc2);border-color:color-mix(in srgb,var(--acc) 40%,transparent);color:var(--acc)}
.gt-seg{display:inline-flex;background:var(--panel2);border:1px solid var(--line);border-radius:11px;padding:3px;gap:2px;flex-wrap:wrap}
.gt-seg button{border:0;background:none;padding:5px 11px;border-radius:8px;font:inherit;font-weight:700;font-size:12.5px;color:var(--mut);cursor:pointer;white-space:nowrap}
.gt-seg button[aria-pressed=true]{background:var(--panel);color:var(--ink);box-shadow:0 1px 3px rgb(0 0 0/.12)}
.gt-selw{position:relative;display:inline-flex}
.gt-sel,.gt-in{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;min-height:34px;max-width:100%}
.gt-in:focus,.gt-sel:focus{outline:2px solid var(--acc);outline-offset:1px}
textarea.gt-in{width:100%;resize:vertical;min-height:72px;line-height:1.45}
.gt-busca{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--panel);border-radius:10px;padding:0 10px;min-height:34px;color:var(--mut)}
.gt-busca input{border:0;background:none;color:var(--ink);font:inherit;font-size:13px;outline:0;min-width:190px;padding:7px 0}
.gt-card{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:18px 20px;min-width:0}
.gt-card>h3,.gt-ch h3{margin:0;font-size:16px;letter-spacing:-.01em}
.gt-ch{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.gt-ch p{margin:3px 0 0;color:var(--mut);font-size:13px}
.gt-g{display:grid;gap:16px;margin-bottom:16px}
.gt-g2{grid-template-columns:repeat(2,minmax(0,1fr))}.gt-g3{grid-template-columns:repeat(3,minmax(0,1fr))}.gt-g21{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}.gt-g12{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}
.gt-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.gt-kpi{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:13px 15px 10px;display:grid;gap:2px;position:relative;overflow:hidden}
.gt-kpi .l{font-size:12px;font-weight:700;color:var(--mut);display:flex;justify-content:space-between;gap:8px}
.gt-kpi .v{font-size:24px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.2}
.gt-kpi .s{font-size:12px;color:var(--mut);display:flex;gap:8px;align-items:center;justify-content:space-between;min-height:18px}
.gt-spk{width:100%;height:28px;display:block;margin-top:4px;overflow:visible}
.gt-d{font-size:11.5px;font-weight:800;white-space:nowrap}.gt-d.b{color:var(--ok)}.gt-d.r{color:var(--acc)}.gt-d.n{color:var(--mut)}
.gt-pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:800;border-radius:99px;padding:2px 9px;white-space:nowrap;line-height:1.5}
.gt-pill.ok{background:var(--okb);color:var(--ok)}.gt-pill.warn{background:var(--warnb);color:var(--warn)}.gt-pill.err{background:var(--acc2);color:var(--acc)}
.gt-pill.mut{background:color-mix(in srgb,var(--mut) 16%,transparent);color:var(--mut)}.gt-pill.info{background:color-mix(in srgb,var(--rec) 16%,transparent);color:var(--rec)}
.gt-pill.meta{background:color-mix(in srgb,var(--meta) 15%,transparent);color:var(--meta)}.gt-pill.google{background:color-mix(in srgb,var(--google) 15%,transparent);color:var(--google)}
.gt-tw{overflow:auto;border:1px solid var(--line);border-radius:14px;max-height:72vh;background:var(--panel)}
.gt-t{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.gt-t th{position:sticky;top:0;z-index:2;background:var(--panel2);text-align:right;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--mut);padding:9px 10px;border-bottom:1px solid var(--line);white-space:nowrap;font-weight:800}
.gt-t td{text-align:right;padding:9px 10px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;white-space:nowrap;background:var(--panel)}
.gt-t th.e,.gt-t td.e{text-align:left}
.gt-t tbody tr:last-child td{border-bottom:0}
.gt-t tbody tr:hover td{background:color-mix(in srgb,var(--panel2) 70%,var(--panel))}
.gt-t tr.sel td{background:color-mix(in srgb,var(--acc) 7%,var(--panel))}
.gt-t tr.tot td{font-weight:800;background:var(--panel2);position:sticky;bottom:0;z-index:1;border-top:1px solid var(--line)}
.gt-t tr.sub td{font-size:12.5px;color:var(--mut);background:color-mix(in srgb,var(--panel2) 45%,var(--panel))}
.gt-t tr.sub td.nm{padding-left:58px}
.gt-t tr.clk{cursor:pointer}
.gt-t .fx{position:sticky;left:0;z-index:1}.gt-t th.fx{z-index:3}
.gt-t .fx2{position:sticky;left:36px;z-index:1;box-shadow:1px 0 0 var(--line)}.gt-t th.fx2{z-index:3}
.gt-t .ck{width:36px;padding-right:0;text-align:left}
.gt-t .nm{min-width:320px;max-width:420px;white-space:normal;text-align:left}
.gt-ord{border:0;background:none;font:inherit;color:inherit;text-transform:inherit;letter-spacing:inherit;cursor:pointer;padding:0;display:inline-flex;gap:4px;align-items:center}
.gt-ord.on{color:var(--ink)}
.gt-nm{display:flex;gap:10px;align-items:flex-start}
.gt-nm .gt-plat{margin-top:2px}
.gt-nmb{border:0;background:none;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer;display:block;font-weight:700;font-size:13.5px;line-height:1.3}
.gt-nmb:hover{color:var(--acc);text-decoration:underline}
.gt-nm small{display:block;color:var(--mut);font-size:11.5px;margin-top:2px}
.gt-tg{position:relative;width:34px;height:20px;border-radius:99px;border:0;background:color-mix(in srgb,var(--mut) 35%,transparent);cursor:pointer;flex:none;transition:background .15s;padding:0;margin-top:1px}
.gt-tg::after{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgb(0 0 0/.3)}
.gt-tg[aria-pressed=true]{background:var(--meta)}.gt-tg[aria-pressed=true]::after{transform:translateX(14px)}
.gt-tg:disabled{opacity:.45;cursor:not-allowed}
.gt-veic{display:inline-flex;align-items:flex-start;gap:6px;font-size:12.5px;font-weight:700;text-align:left}
.gt-veic i{width:8px;height:8px;border-radius:50%;flex:none;margin-top:5px}
.gt-veic.ok i{background:var(--ok)}.gt-veic.warn i{background:var(--warn)}.gt-veic.err i{background:var(--acc)}.gt-veic.mut i{background:var(--mut)}.gt-veic.info i{background:var(--rec)}
.gt-veic small{display:block;color:var(--mut);font-weight:600;font-size:11px}
.gt-orc{border:1px dashed transparent;background:none;font:inherit;color:inherit;border-radius:7px;padding:2px 6px;cursor:pointer;font-variant-numeric:tabular-nums;text-align:right}
.gt-orc:hover{border-color:var(--line);background:var(--panel2)}
.gt-orc small{display:block;color:var(--mut);font-size:11px}
.gt-orcin{width:100px;text-align:right}
.gt-bom{color:var(--ok);font-weight:800}.gt-ruim{color:var(--acc);font-weight:800}.gt-z{color:var(--mut);opacity:.75}
.gt-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.gt-esp{flex:1}
.gt-niveis{display:flex;border:1px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:12px;background:var(--panel)}
.gt-niv{flex:1;display:flex;align-items:center;gap:9px;border:0;border-right:1px solid var(--line);background:none;padding:10px 14px;font:inherit;font-weight:700;font-size:13.5px;color:var(--mut);cursor:pointer;text-align:left}
.gt-niv:last-child{border-right:0}
.gt-niv[aria-selected=true]{background:var(--acc2);color:var(--acc)}
.gt-niv small{display:block;font-weight:600;font-size:11.5px;color:var(--mut)}
.gt-massa{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--acc2);border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);color:var(--acc);border-radius:12px;padding:8px 12px;margin-bottom:12px;font-weight:700;font-size:13px}
.gt-hb{display:grid;grid-template-columns:minmax(110px,180px) minmax(0,1fr) auto;gap:10px;align-items:center;font-size:13px;padding:4px 0}
.gt-hb>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gt-hb .tr{height:12px;border-radius:99px;background:var(--panel2);overflow:hidden}
.gt-hb .tr i{display:block;height:100%;border-radius:99px;min-width:2px}
.gt-hb b{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.gt-hb b small{color:var(--mut);font-weight:600;margin-left:6px}
.gt-fun{display:grid;gap:6px}
.gt-fr{display:grid;grid-template-columns:120px minmax(0,1fr) 104px;gap:10px;align-items:center;font-size:13px}
.gt-fr .tr{height:28px;border-radius:8px;background:var(--panel2);overflow:hidden;position:relative}
.gt-fr .tr i{display:block;height:100%;border-radius:8px;background:linear-gradient(90deg,color-mix(in srgb,var(--rec) 45%,transparent),var(--rec))}
.gt-fr .tr em{position:absolute;left:10px;top:50%;transform:translateY(-50%);font-style:normal;font-weight:800;font-size:12.5px;color:var(--ink)}
.gt-fr b{text-align:right;font-size:12px;color:var(--mut);font-weight:700}
.gt-heat{display:grid;grid-template-columns:34px repeat(24,minmax(0,1fr));gap:2px;font-size:10.5px;color:var(--mut);align-items:center}
.gt-heat i{display:block;height:20px;border-radius:4px;background:var(--rec)}
.gt-heat span{text-align:center}
.gt-rec{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}
.gt-rec:first-child{border-top:0;padding-top:2px}
.gt-rec>.ic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center}
.gt-rec>.ic.ok{background:var(--okb);color:var(--ok)}.gt-rec>.ic.warn{background:var(--warnb);color:var(--warn)}.gt-rec>.ic.err{background:var(--acc2);color:var(--acc)}.gt-rec>.ic.info{background:color-mix(in srgb,var(--rec) 15%,transparent);color:var(--rec)}
.gt-rec b{display:block;font-size:13.5px}.gt-rec p{margin:2px 0 0;color:var(--mut);font-size:12.5px}
.gt-rec .ac{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.gt-imp{font-size:11.5px;font-weight:800;color:var(--ok)}
.gt-ritmo{height:14px;border-radius:99px;background:var(--panel2);position:relative;margin:12px 0 8px}
.gt-ritmo i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:var(--meta)}
.gt-ritmo i.p{background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--meta) 45%,transparent) 0 6px,color-mix(in srgb,var(--meta) 22%,transparent) 6px 12px)}
.gt-ritmo em{position:absolute;top:-5px;bottom:-5px;width:2px;background:var(--ink);border-radius:2px}
.gt-leg{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--mut)}.gt-leg span{display:inline-flex;align-items:center;gap:6px}.gt-leg i{width:10px;height:10px;border-radius:3px;display:inline-block}
.gt-cvw{position:relative;width:100%}
.gt-mini{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.gt-mini>div{background:var(--panel2);border-radius:12px;padding:10px 12px}
.gt-mini span{display:block;font-size:11.5px;color:var(--mut);font-weight:700}
.gt-mini b{font-size:18px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.gt-mask{position:fixed;inset:0;background:rgb(8 10 18/.45);z-index:60;animation:gtf .15s ease}
.gt-gav{position:fixed;top:0;right:0;bottom:0;width:min(780px,100vw);background:var(--bg);border-left:1px solid var(--line);z-index:61;display:flex;flex-direction:column;box-shadow:-20px 0 60px rgb(0 0 0/.2);animation:gts .2s ease}
.gt-gav-h{display:flex;gap:12px;align-items:flex-start;padding:18px 20px 0;background:var(--panel)}
.gt-gav-h>div{flex:1}
.gt-gav-h h2{margin:0;font-size:19px;letter-spacing:-.02em;line-height:1.25}
.gt-gav-h p{margin:3px 0 0;color:var(--mut);font-size:12.5px}
.gt-gav-t{background:var(--panel);padding:8px 20px 0;border-bottom:1px solid var(--line)}
.gt-gav-t .gt-tabs{margin:0;border:0}
.gt-gav-b{flex:1;overflow:auto;padding:16px 20px 30px;display:grid;gap:14px;align-content:start}
.gt-modal{position:fixed;z-index:62;left:50%;top:50%;transform:translate(-50%,-50%);width:min(var(--w,720px),calc(100vw - 24px));max-height:calc(100vh - 40px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:0 30px 80px rgb(0 0 0/.3);animation:gtf .15s ease}
.gt-modal-h{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:18px 20px 10px;position:sticky;top:0;background:var(--panel);z-index:1}
.gt-modal-h h2{margin:0;font-size:19px}.gt-modal-h p{margin:3px 0 0;color:var(--mut);font-size:13px}
.gt-modal-b{padding:6px 20px 16px;display:grid;gap:14px}
.gt-modal-f{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px 18px;border-top:1px solid var(--line);position:sticky;bottom:0;background:var(--panel);flex-wrap:wrap}
.gt-x{border:0;background:var(--panel2);color:var(--ink);width:34px;height:34px;border-radius:10px;display:grid;place-items:center;cursor:pointer;flex:none}
@keyframes gtf{from{opacity:0}to{opacity:1}}@keyframes gts{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
.gt-form{display:grid;gap:12px}
.gt-f{display:grid;gap:5px;align-content:start}.gt-f>span{font-size:12.5px;font-weight:700;color:var(--mut)}
.gt-f2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.gt-f3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.gt-passos{display:flex;gap:6px;flex-wrap:wrap}
.gt-passo{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;color:var(--mut);padding:5px 10px 5px 6px;border-radius:99px;background:var(--panel2)}
.gt-passo i{font-style:normal;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;background:var(--line);color:var(--ink);font-size:11px}
.gt-passo.on{background:var(--acc2);color:var(--acc)}.gt-passo.on i{background:var(--acc);color:#fff}
.gt-passo.feito i{background:var(--ok);color:#fff}
.gt-opc{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.gt-op{border:1.5px solid var(--line);background:var(--panel);border-radius:14px;padding:12px;text-align:left;cursor:pointer;font:inherit;color:var(--ink);display:grid;gap:4px;align-content:start}
.gt-op[aria-pressed=true]{border-color:var(--acc);background:var(--acc2)}
.gt-op b{font-size:13.5px;display:flex;align-items:center;gap:8px}.gt-op small{color:var(--mut);font-size:12px}
.gt-alerta{display:flex;gap:10px;align-items:flex-start;border-radius:12px;padding:10px 12px;font-size:13px;background:var(--warnb);color:var(--warn)}
.gt-alerta.ok{background:var(--okb);color:var(--ok)}.gt-alerta.err{background:var(--acc2);color:var(--acc)}.gt-alerta.info{background:color-mix(in srgb,var(--rec) 12%,transparent);color:var(--ink)}
.gt-alerta p{margin:0}.gt-alerta b{display:block}
.gt-prevs{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}
.gt-ig{width:290px;background:#fff;color:#111;border:1px solid #dbdbdb;border-radius:12px;overflow:hidden;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;flex:none}
.gt-ig-h{display:flex;align-items:center;gap:8px;padding:9px 10px}
.gt-ig-h i{width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#e11d3f,#ff7a59);display:grid;place-items:center;color:#fff;font-style:normal;font-weight:800;font-size:11px}
.gt-ig-h b{font-size:13px}.gt-ig-h small{display:block;color:#737373;font-size:11px}
.gt-arte{aspect-ratio:1;display:grid;align-content:end;padding:16px;color:#fff;position:relative;overflow:hidden}
.gt-arte::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 80% 15%,rgb(255 255 255/.28),transparent 45%)}
.gt-arte b{position:relative;font-size:20px;line-height:1.15;letter-spacing:-.02em;text-shadow:0 2px 12px rgb(0 0 0/.25)}
.gt-arte>span{position:relative;display:inline-block;margin-top:8px;background:#fff;color:#111;font-weight:800;border-radius:8px;padding:4px 9px;font-size:13px;justify-self:start}
.gt-arte .play{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);width:52px;height:52px;border-radius:50%;background:rgb(0 0 0/.45);display:grid;place-items:center}
.gt-arte .play::after{content:"";border-left:16px solid #fff;border-top:10px solid transparent;border-bottom:10px solid transparent;margin-left:4px}
.gt-arte .car{position:absolute;right:10px;top:10px;background:rgb(0 0 0/.5);color:#fff;font-size:11px;border-radius:99px;padding:2px 8px}
.gt-ig-cta{display:flex;justify-content:space-between;align-items:center;padding:10px;background:#f2f4f7;font-weight:700;color:#0a66c2;border-bottom:1px solid #eee}
.gt-ig-tx{padding:9px 10px 12px;line-height:1.4}.gt-ig-tx b{margin-right:5px}
.gt-st{width:190px;aspect-ratio:9/16;border-radius:16px;overflow:hidden;position:relative;color:#fff;display:grid;align-content:space-between;padding:14px;font-family:system-ui,sans-serif;flex:none}
.gt-st .bar{height:3px;background:rgb(255 255 255/.55);border-radius:2px}
.gt-st b{font-size:18px;line-height:1.2;text-shadow:0 2px 10px rgb(0 0 0/.3)}
.gt-st>span{background:#fff;color:#111;border-radius:99px;padding:8px 12px;text-align:center;font-weight:800;font-size:13px}
.gt-gs{width:min(540px,100%);background:#fff;color:#202124;border:1px solid #dadce0;border-radius:12px;padding:14px 16px;font-family:arial,sans-serif;font-size:14px}
.gt-gs .u{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:12px}
.gt-gs .u i{width:26px;height:26px;border-radius:50%;background:#e11d3f;display:grid;place-items:center;color:#fff;font-style:normal;font-weight:800;font-size:10px}
.gt-gs .u span{font-size:12px;color:#4d5156;display:block}
.gt-gs h4{margin:4px 0 3px;color:#1a0dab;font-size:19px;font-weight:400;line-height:1.3}
.gt-gs p{margin:0;color:#4d5156;line-height:1.5;font-size:13.5px}
.gt-gs .sl{display:flex;gap:16px;flex-wrap:wrap;margin-top:8px;color:#1a0dab;font-size:13.5px}
.gt-cris{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:14px}
.gt-cri{border:1px solid var(--line);border-radius:16px;overflow:hidden;background:var(--panel);display:grid;cursor:pointer;text-align:left;font:inherit;color:var(--ink);padding:0;align-content:start}
.gt-cri:hover{border-color:var(--acc)}
.gt-cri .gt-arte{aspect-ratio:16/10;padding:12px}.gt-cri .gt-arte b{font-size:16px}
.gt-cri-b{padding:10px 12px 12px;display:grid;gap:7px}
.gt-cri-b>b{font-size:13.5px;line-height:1.3}
.gt-cri-m{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;font-size:11px;color:var(--mut)}
.gt-cri-m strong{display:block;color:var(--ink);font-size:13.5px;font-variant-numeric:tabular-nums}
.gt-fad{height:6px;border-radius:99px;background:var(--panel2);overflow:hidden}.gt-fad i{display:block;height:100%;border-radius:99px}
.gt-kb{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(250px,1fr);gap:12px;overflow-x:auto;padding-bottom:10px;align-items:start}
.gt-col{background:var(--panel2);border:1px solid var(--line);border-radius:16px;padding:10px;display:grid;gap:8px;align-content:start;min-height:220px}
.gt-col.alvo{outline:2px dashed var(--acc);outline-offset:-2px}
.gt-col-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:2px 4px 4px}
.gt-col-h b{font-size:13px;display:flex;align-items:center;gap:7px}.gt-col-h b i{width:9px;height:9px;border-radius:3px;display:inline-block}
.gt-col-h small{font-size:11.5px;color:var(--mut);font-weight:700;text-align:right}
.gt-lc{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 11px;display:grid;gap:6px;cursor:grab;text-align:left;font:inherit;color:var(--ink);width:100%}
.gt-lc:hover{border-color:color-mix(in srgb,var(--acc) 45%,var(--line))}
.gt-lc.arr{opacity:.45}
.gt-lc-t{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.gt-lc-t b{font-size:13.5px;line-height:1.25}
.gt-lc small{font-size:11.5px;color:var(--mut);display:flex;gap:6px;align-items:center;min-width:0}
.gt-lc small>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.gt-lc-r>span{display:inline-flex;gap:4px;align-items:center;white-space:nowrap}
.gt-lc-r{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px}
.gt-av{width:24px;height:24px;border-radius:50%;display:inline-grid;place-items:center;font-size:10px;font-weight:800;color:#fff;flex:none}
.gt-score{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800}.gt-score i{width:8px;height:8px;border-radius:50%;display:inline-block}
.gt-sla{color:var(--acc);font-weight:800;font-size:11px;display:inline-flex;gap:3px;align-items:center;white-space:nowrap}
.gt-tl{list-style:none;margin:0;padding:0;display:grid}
.gt-tl li{display:grid;grid-template-columns:26px minmax(0,1fr);gap:10px;padding:0 0 14px;position:relative}
.gt-tl li::before{content:"";position:absolute;left:12px;top:26px;bottom:2px;width:2px;background:var(--line)}
.gt-tl li:last-child::before{display:none}
.gt-tl li>i{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--panel2);color:var(--mut)}
.gt-tl li.ok>i{background:var(--okb);color:var(--ok)}.gt-tl li.err>i{background:var(--acc2);color:var(--acc)}.gt-tl li.fut>i{border:1.5px dashed var(--line);background:none}
.gt-tl b{font-size:13.5px;display:block}.gt-tl small{color:var(--mut);font-size:12px}
.gt-nota{background:var(--panel2);border-radius:12px;padding:9px 11px;font-size:13px;display:grid;gap:3px}.gt-nota small{color:var(--mut);font-size:11.5px}
.gt-dl{display:grid;grid-template-columns:150px minmax(0,1fr);gap:7px 12px;font-size:13px;margin:0}.gt-dl dt{color:var(--mut);font-weight:700}.gt-dl dd{margin:0;overflow-wrap:anywhere}
.gt-vazio{display:grid;justify-items:center;gap:6px;text-align:center;padding:34px 16px;color:var(--mut)}.gt-vazio b{color:var(--ink);font-size:15px}.gt-vazio p{margin:0;max-width:520px;font-size:13px}
.gt-chips{display:flex;flex-wrap:wrap;gap:6px}
.gt-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--panel2);border-radius:99px;padding:4px 6px 4px 11px;font-size:12.5px;font-weight:700}
.gt-chip button{border:0;background:none;color:var(--mut);cursor:pointer;display:grid;place-items:center;padding:2px;border-radius:50%}
.gt-chip button:hover{color:var(--acc)}
.gt-qs{display:inline-grid;place-items:center;min-width:28px;height:22px;border-radius:7px;font-weight:800;font-size:12px;padding:0 4px}
.gt-kw{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px}
.gt-pre{white-space:pre-wrap;background:var(--panel2);border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.55;margin:0;font-family:inherit}
.gt-ab{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.gt-ab>div{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:grid;gap:2px}.gt-ab>div.ven{border-color:var(--ok);background:color-mix(in srgb,var(--ok) 6%,transparent)}
.gt-ab b{font-size:13px}.gt-ab strong{font-size:20px;letter-spacing:-.02em}.gt-ab small{color:var(--mut);font-size:12px}
.gt-conf{height:8px;border-radius:99px;background:var(--panel2);overflow:hidden;margin:10px 0 4px}.gt-conf i{display:block;height:100%;background:var(--ok);border-radius:99px}
.gt-con-h{display:flex;gap:12px;align-items:center;margin-bottom:12px}
.gt-con-h .gt-plat{--s:42px}
.gt-con-h h3{margin:0;font-size:18px}
.gt-var-l{list-style:none;margin:0;padding:0;display:grid;gap:7px}
.gt-var-l li{display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;font-size:12.5px;align-items:start}
.gt-var-l code{font-weight:800;font-size:12px;background:var(--panel2);border-radius:6px;padding:1px 6px}
.gt-var-l .s{color:var(--ok)}.gt-var-l .n{color:var(--acc)}.gt-var-l .o{color:var(--mut)}
.gt-var-l small{display:block;color:var(--mut)}
.gt-ol{margin:0;padding-left:20px;display:grid;gap:6px;font-size:13px}
.gt-res{border-radius:12px;background:var(--panel2);padding:10px 12px;font-size:13px}
.gt-dica{font-size:12px;color:var(--mut);margin:8px 0 0}
.gt-hm td.hc{font-weight:700;text-align:center}
@media (max-width:1180px){.gt-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.gt-g2,.gt-g3,.gt-g21,.gt-g12{grid-template-columns:1fr}}
@media (max-width:700px){.gt-kpi .v{font-size:20px}.gt-niveis{flex-direction:column}.gt-niv{border-right:0;border-bottom:1px solid var(--line)}.gt-f2,.gt-f3{grid-template-columns:1fr}.gt-t .nm{min-width:190px}.gt-busca input{min-width:110px}.gt-hb{grid-template-columns:96px minmax(0,1fr) auto}.gt-fr{grid-template-columns:92px minmax(0,1fr) 84px}.gt-dl{grid-template-columns:110px minmax(0,1fr)}.gt-gav-b,.gt-gav-h{padding-left:14px;padding-right:14px}.gt-heat{grid-template-columns:26px repeat(24,minmax(0,1fr))}.gt-heat span{font-size:7.5px}.gt-rec{grid-template-columns:auto minmax(0,1fr)}.gt-rec .ac{grid-column:1/-1;justify-content:flex-start}.gt-ab{grid-template-columns:1fr}}
`;
  if (!document.getElementById('gt-css')) document.head.appendChild(estilo);
