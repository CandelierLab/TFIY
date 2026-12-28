// Pictures whose layers appear or disappear on click.

/** What happens at once: names of layers to show or to hide. */
type LayerStep = Pick<import('../core/model.ts').LayerStep, 'show' | 'hide' | 'click' | 'rank'>;

/** In the order of time. */
export const layerSteps = (host: HTMLElement): (LayerStep & { does: 'layers'; what: '' })[] =>
  (JSON.parse(host.dataset.layers!) as LayerStep[]).sort((a, b) => a.click - b.click || a.rank - b.rank).map((one) => ({ ...one, does: 'layers', what: '' }));

/** Pictures put inside the page, by address: a page on a USB stick cannot read them. */
export const inside = new Map<string, string>();
const read = async (url: string): Promise<string> => inside.get(url) ?? (await fetch(url)).text();

/** Draws the picture. Its names and its styles stay inside, so that two pictures do not mix. */
export async function fill(host: HTMLElement): Promise<void> {
  const svg = new DOMParser().parseFromString(await read(host.dataset.src!), 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') return;
  svg.querySelectorAll('script').forEach((one) => one.remove());
  const [w, h] = ['width', 'height'].map((name) => parseFloat(svg.getAttribute(name) ?? ''));
  if (!svg.hasAttribute('viewBox') && w && h) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  const style = document.createElement('style');
  style.textContent = `
    div { all: initial; visibility: inherit; display: block; width: 100%; height: 100%; }
    div > svg { display: block; }
    .tfiy-layer { display: inline !important; transition: opacity 0.4s, visibility 0.4s; }
    .tfiy-off { opacity: 0 !important; visibility: hidden !important; }
    .tfiy-off * { visibility: hidden !important; }
    :host-context(.pale) :is(.tfiy-off, .tfiy-off *) { visibility: visible !important; }
    :host-context(.pale) .tfiy-off { opacity: 0.18 !important; }
    @media (prefers-reduced-motion: reduce) { .tfiy-layer { transition: none; } }`;
  const holder = document.createElement('div');
  holder.append(document.importNode(svg, true));
  (host.shadowRoot ?? host.attachShadow({ mode: 'open' })).replaceChildren(style, holder);
  apply(host);
}

/** The picture after `done` of its steps; after all of them when nothing is said. */
export function setLayers(host: HTMLElement, done: number): void {
  if (host.dataset.done === String(done)) return;
  host.dataset.done = String(done);
  apply(host);
}

function apply(host: HTMLElement): void {
  const { shadowRoot } = host;
  if (!shadowRoot) return;
  const steps = layerSteps(host);
  const done = Number(host.dataset.done ?? steps.length);
  // A layer that is shown on click is hidden before.
  const visible = new Map<string, boolean>();
  for (const { show, hide } of steps) {
    for (const [names, first] of [[show, false], [hide, true]] as const) for (const name of names) if (!visible.has(name)) visible.set(name, first);
  }
  for (const { show, hide } of steps.slice(0, done)) {
    show.forEach((name) => visible.set(name, true));
    hide.forEach((name) => visible.set(name, false));
  }
  for (const [name, on] of visible) {
    for (const element of find(shadowRoot, name)) {
      element.classList.add('tfiy-layer');
      element.classList.toggle('tfiy-off', !on);
    }
  }
}

/** The elements with this name in Inkscape, or this id. */
function find(root: ShadowRoot, name: string): Element[] {
  const all = [...root.querySelectorAll('svg *')];
  const named = all.filter((one) => one.getAttribute('inkscape:label') === name);
  return named.length ? named : all.filter((one) => one.id === name);
}
