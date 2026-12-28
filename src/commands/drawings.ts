// Small drawings of the slides.
import { sizes, type Format } from '../core/model.ts';
import { mount } from '../engine/layout.ts';
import { still } from '../engine/video.ts';
import { make } from './dom.ts';
import { drawings } from './state.ts';

/** Width of the small slides, in pixels. */
const small = 58;
/** What they show. */
const contents = new WeakMap<Element, number | string>();
const seen = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      const key = contents.get(target)!;
      const html = typeof key === 'string' ? key : drawings.get(key);
      if (html) for (const video of mount(target.firstElementChild as HTMLElement, html).querySelectorAll('video')) void still(video);
    }
  },
  { rootMargin: '200px' },
);

/** Small slides are drawn when they come into view, and kept as long as their slide does not change. */
export class Drawings {
  #kept = new Map<string, HTMLElement[]>();
  #next = new Map<string, HTMLElement[]>();

  /** `key`: the one of a drawing received, or its HTML. */
  get(format: Format, key: number | string): HTMLElement {
    const id = `${key} ${format}`;
    let one = this.#kept.get(id)?.pop();
    if (!one) {
      const [width, height] = sizes[format];
      const scale = small / sizes['16:9'][0];
      const stage = make('div', { class: 'stage' });
      Object.assign(stage.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
      one = make('div', { class: 'small' }, stage);
      Object.assign(one.style, { width: `${width * scale}px`, height: `${height * scale}px` });
      contents.set(one, key);
      one.inert = true;
      seen.observe(one);
    }
    this.#next.set(id, [...(this.#next.get(id) ?? []), one]);
    return one;
  }

  /** The list is complete: what was not asked for is forgotten. */
  done(): void {
    this.#kept = this.#next;
    this.#next = new Map();
  }
}
