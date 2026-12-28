// From one slide to another: at once, or with a transition of the browser.
import { contentOf, sources, type Stage } from './stage.ts';

/** What can move from a slide to the next one. */
const movable = '.behind, h2, h3, p, li, table, .math, .html, .rule, .pictures > *';
/** The same thing on two slides: the same file, or the same text, whatever happens to its words. */
const keyOf = (one: HTMLElement) => one.tagName + (one.matches('.rule') ? String(one.matches('.upright')) : one.getAttribute('src') ?? one.dataset.src ?? textOf(one));
function textOf(one: HTMLElement): string {
  const copy = one.cloneNode(true) as HTMLElement;
  for (const part of copy.querySelectorAll('[data-line], .step')) for (const { name } of [...part.attributes]) part.removeAttribute(name);
  return copy.innerHTML;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Ends the transition under way. */
let hurry: (() => void) | undefined;

/** `draw` puts the slide of the moment in place. It can be called again. */
export function change(stage: Stage, from: number, to: number, draw: () => void): void {
  if (hurry) {
    hurry();
    return draw();
  }
  // Back and forth between two slides, it is the same one.
  const effect = sources[Math.max(from, to)]!.transition;
  if (from === to || effect === 'none' || calm.matches || !('startViewTransition' in document)) return draw();
  const root = document.documentElement;
  const names = new Map<string, string>();
  const named: HTMLElement[] = [];
  const mark = (one: HTMLElement, name: string) => {
    one.style.viewTransitionName = name;
    named.push(one);
  };
  const clear = () => named.splice(0).forEach((one) => (one.style.viewTransitionName = ''));
  // The bar grows, whatever the slides do.
  const markBar = () => {
    const bar = stage.current!.querySelector<HTMLElement>('.progress');
    if (bar) mark(bar, 'progress');
  };
  markBar();
  if (effect === 'morph') {
    const wanted = new Set([...contentOf(to).querySelectorAll<HTMLElement>(movable)].map(keyOf));
    for (const one of stage.current!.querySelectorAll<HTMLElement>(movable)) {
      const key = keyOf(one);
      if (!wanted.delete(key)) continue;
      names.set(key, `shared-${names.size}`);
      mark(one, names.get(key)!);
    }
  }
  root.dataset.change = `${effect}${to < from ? ' back' : ''}`;
  const now = document.startViewTransition(() => {
    clear();
    draw();
    if (hurry !== mine) return;
    markBar();
    for (const one of names.size ? stage.current!.querySelectorAll<HTMLElement>(movable) : []) {
      const name = names.get(keyOf(one));
      if (name && names.delete(keyOf(one))) mark(one, name);
    }
  });
  const end = () => {
    clear();
    delete root.dataset.change;
    hurry = undefined;
  };
  const mine = (hurry = () => {
    end();
    now.skipTransition();
  });
  now.finished.finally(() => hurry === mine && end());
  // Skipped: nothing is wrong.
  now.ready.catch(() => {});
}
