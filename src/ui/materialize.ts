/**
 * Estilo Materialize em toda a plataforma (pedido de 22/12/2026): cantos de 2 px, sombras de profundidade (z-depth) e botão principal
 * reto, sem gradiente. O bloco é gerado a partir do CSS de cada página (uma vez, quando o módulo carrega): todo seletor com canto
 * arredondado de componente (3 a 40 px, ou pílula de 99px/999px) passa a 2 px. Círculos (50%, avatar, bolinha, chave, spinner) e os
 * balões de conversa ficam como estão. A moldura e o CRM V2 (src/crm/v2/operacao.html) têm o mesmo bloco, já pronto no HTML.
 */
const CIRCULO = /(^|[\s.#>+~_-])(dot|av|avatar|knob|sw|switch|toggle|tgl|spin|spinner|bolinha|circ|power|ring|radio|led|pulse|pul|ponto|ball|legdot|cor|bullet|tl\b)/i;
const CONVERSA = /(^|[\s.#>_-])wa-|bolha|bubble|whats/i;

/** Seletores que levam o canto de 2 px. */
export function seletoresMaterialize(css: string): string[] {
  const sels = new Set<string>();
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(limpo))) {
    const sel = m[1].trim(), corpo = m[2];
    if (!sel || sel.startsWith('@') || /^(from|to|\d+%)/.test(sel)) continue;
    const r = /border-radius:\s*([^;!}]+)/.exec(corpo);
    if (!r) continue;
    const v = r[1].trim();
    const px = /^(\d+(?:\.\d+)?)px$/.exec(v), pilula = /^(99|999|9999|100)px$|^(2em|1em|20px)$/.test(v);
    const larg = /width:\s*(\d+)px/.exec(corpo), alt = /height:\s*(\d+)px/.exec(corpo);
    const circulo = v === '50%' || v === '100%' || (!!larg && !!alt && larg[1] === alt[1] && +larg[1] <= 44 && (pilula || (!!px && +px[1] * 2 >= +larg[1])));
    if (circulo) continue;
    for (const s of sel.split(',').map((x) => x.trim()).filter(Boolean)) {
      if (CIRCULO.test(s) || CONVERSA.test(s) || /::?-webkit-scrollbar|::?(before|after)/.test(s)) continue;
      if (pilula || (px && +px[1] >= 3 && +px[1] <= 40) || /^\d+px \d+px/.test(v)) sels.add(s);
    }
  }
  return [...sels];
}

const ZD1 = '0 2px 2px 0 rgba(0,0,0,.14),0 3px 1px -2px rgba(0,0,0,.12),0 1px 5px 0 rgba(0,0,0,.2)';
const ZD2 = '0 4px 5px 0 rgba(0,0,0,.14),0 1px 10px 0 rgba(0,0,0,.12),0 2px 4px -1px rgba(0,0,0,.3)';

/** O <style> do Materialize para uma página do design system (src/ui/design.ts): vai depois do CSS da própria página. */
export function materializar(css: string): string {
  const sels = seletoresMaterialize(css);
  return `<style id="mtz">
:root,:root[data-theme]{--acc2:var(--acc);--glow:${ZD1};--zd1:${ZD1};--zd2:${ZD2}}
${sels.length ? sels.join(',\n') + '{border-radius:2px}' : ''}
.card{box-shadow:var(--zd1)}
.btn.pri{background:var(--acc);box-shadow:var(--zd1);text-transform:uppercase;letter-spacing:.04em}
.btn.pri:hover:not(:disabled){box-shadow:var(--zd2)}
</style>`;
}
