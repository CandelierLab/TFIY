// A place where the slides of the page are shown, at any size.
import type { Contents } from '../core/page.ts';
import { inside } from './layers.ts';
import { mount } from './layout.ts';
import { clicksIn, run } from './steps.ts';
import { close, giveControls, playVideos, rewind } from './video.ts';

const talk: Contents = JSON.parse(document.getElementById('talk')!.textContent!);
export const { slides: sources, words } = talk;
for (const [url, content] of Object.entries(talk.files)) inside.set(url, content);
export const [width, height] = document.body.dataset.size!.split('x').map(Number) as [number, number];

/** What is on the screen: a slide, and the clicks made on it. */
export interface Position {
  index: number;
  step: number;
}

/** A slide that is not shown. */
export function contentOf(index: number): DocumentFragment {
  const holder = document.createElement('template');
  holder.innerHTML = sources[index]!.html;
  return holder.content;
}

const counts = new Map<number, number>();
/** Number of clicks of a slide. */
export function clicksOf(index: number): number {
  let count = counts.get(index);
  if (count === undefined) {
    counts.set(index, (count = clicksIn(contentOf(index))));
  }
  return count;
}

/** What the next click shows, or nothing at the end. */
export function after({ index, step }: Position): Position | undefined {
  if (step < clicksOf(index)) return { index, step: step + 1 };
  return index < sources.length - 1 ? { index: index + 1, step: 0 } : undefined;
}

export function before({ index, step }: Position): Position | undefined {
  if (step > 0) return { index, step: step - 1 };
  return index > 0 ? { index: index - 1, step: clicksOf(index - 1) } : undefined;
}

export class Stage {
  readonly element = document.createElement('div');
  readonly #slides = new Map<number, HTMLElement>();
  readonly #muted: boolean;
  current?: HTMLElement;
  /** What comes next by itself does not come any more. */
  #stop = () => {};

  /** `muted`: for the speaker only. */
  constructor(parent: HTMLElement, muted = false) {
    this.#muted = muted;
    this.element.className = 'stage';
    Object.assign(this.element.style, { width: `${width}px`, height: `${height}px` });
    parent.append(this.element);
  }

  #slide(index: number): HTMLElement | undefined {
    const known = this.#slides.get(index);
    if (known || !sources[index]) return known;
    const slide = mount(this.element, sources[index].html);
    slide.classList.add('off');
    if (this.#muted) for (const media of slide.querySelectorAll<HTMLMediaElement>('video, audio')) media.muted = true;
    else giveControls(slide);
    rewind(slide);
    this.#slides.set(index, slide);
    return slide;
  }

  /** `moving`: the last click was just made. Otherwise, everything is already in place. */
  show({ index, step }: Position, moving = false): void {
    this.#stop();
    const slide = this.#slide(index);
    if (!slide) return;
    this.current = slide;
    this.#stop = run(slide, step, moving, () => playVideos(slide));
    for (const [k, one] of this.#slides) {
      one.classList.toggle('off', k !== index);
      if (k !== index) rewind(one);
      // Videos take room in memory: only the neighbors are kept.
      if (Math.abs(k - index) > 2) {
        close(one);
        this.#slides.delete(k);
      }
    }
    // The neighbors are prepared in advance, so that they appear at once.
    if (!this.#muted) setTimeout(() => this.current === slide && [index + 1, index - 1].forEach((k) => this.#slide(k)), 50);
  }

  /** Scales the slide to this room. */
  fit(across: number, down: number): void {
    this.element.style.setProperty('--scale', String(Math.min(across / width, down / height)));
  }
}
