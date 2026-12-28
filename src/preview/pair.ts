// The two slides of a theme, one above the other: the title slide, then the normal one. A click chooses the one whose style is changed.
import { sizes, type Format } from '../core/model.ts';
import type { LookName } from '../core/themes.ts';
import { mount } from '../engine/layout.ts';
import type { Labels } from './messages.ts';

const find = (id: string) => document.getElementById(id)!;
const frames: Record<LookName, HTMLElement> = { title: find('frame'), normal: find('second') };
const stage = frames.normal.firstElementChild as HTMLElement;

let format: Format = '16:9';
let shown = '';
/** The one whose style is changed, when the theme can be. */
let changing: LookName | undefined;

/** The first slide is drawn in its usual place. Without `sample`, it is alone. */
export function drawPair(html: string, now: Format, sample: { changing?: LookName } | undefined, { samples }: Labels): void {
  changing = sample?.changing;
  document.body.classList.toggle('pair', !!sample);
  document.body.classList.toggle('choosing', !!changing);
  for (const look of ['title', 'normal'] as const) {
    const name = find(`${look}-name`);
    name.hidden = !sample;
    name.textContent = samples[look];
    for (const one of [name, frames[look]]) one.classList.toggle('chosen', look === changing);
  }
  frames.normal.hidden = !sample;
  if (!sample) return;
  if (now !== format || !shown) fit((format = now));
  if (html === shown) return;
  shown = html;
  const old = [...stage.children];
  mount(stage, html);
  old.forEach((one) => one.remove());
}

function fit(format: Format): void {
  const [width, height] = sizes[format];
  document.body.style.setProperty('--ratio', String(width / height));
  const scale = frames.normal.clientWidth / width;
  frames.normal.style.height = `${height * scale}px`;
  Object.assign(stage.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
}

export function usePair(choose: (look: LookName) => void): void {
  for (const look of ['title', 'normal'] as const) for (const one of [frames[look], find(`${look}-name`)]) one.addEventListener('click', () => changing && changing !== look && choose(look));
  new ResizeObserver(() => fit(format)).observe(frames.normal);
}
