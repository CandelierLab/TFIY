// What the clicks do on a slide.
import { isShowing, type Does } from '../core/model.ts';
import { layerSteps, setLayers } from './layers.ts';

export interface Step {
  does: Does;
  /** `fade`, `zoom` or `pale`, or the name of a color. */
  what: string;
  /** The click, from 1, then the place among what comes by itself after it: 0 with the click. */
  click: number;
  rank: number;
}

const byTime = (a: Step, b: Step) => a.click - b.click || a.rank - b.rank;

/** The animations of an element, in the order of time: `1.0:appear:fade 3.1:color:crimson`. */
function read(element: HTMLElement): Step[] {
  const said = element.dataset.steps?.split(' ') ?? [];
  const steps = said.map((one): Step => {
    const [when, does, what = ''] = one.split(':') as [string, Does, string?];
    const [click, rank] = when.split('.').map(Number) as [number, number];
    return { does, what, click, rank };
  });
  return steps.sort(byTime);
}

/** What is behind all the slides does not wait for a click. */
const animated = (slide: ParentNode) => [...slide.querySelectorAll<HTMLElement>('[data-steps], .layered')].filter((one) => !one.closest('.recurring'));
const timesOf = (slide: ParentNode) => animated(slide).flatMap((one) => [...read(one), ...(one.matches('.layered') ? layerSteps(one) : [])]);

/** Number of clicks of a slide. */
export const clicksIn = (slide: ParentNode): number => Math.max(0, ...timesOf(slide).map(({ click }) => click));
/** How many things come one after the other, by themselves, after this click. */
const ranksAfter = (slide: ParentNode, click: number): number => Math.max(0, ...timesOf(slide).filter((one) => one.click === click).map(({ rank }) => rank));

/** Shows the slide as it is after `click` clicks. `rank`: how far, among what comes by itself after the last one. `moving`: what just happened is seen happening. */
export function setSteps(slide: HTMLElement, click: number, rank = Infinity, moving = false): void {
  const isDone = (one: Pick<Step, 'click' | 'rank'>) => one.click < click || (one.click === click && one.rank <= rank);
  slide.classList.toggle('moving', moving);
  for (const element of animated(slide)) {
    const steps = read(element);
    const shows = steps.filter(isShowing);
    const at = shows.findLastIndex(isDone);
    const [last, next] = [shows[at], shows[at + 1]];
    // What appears on click is not there before, or it is pale. What changes otherwise is.
    const isPaleBefore = !last && next?.does === 'appear' && next.what === 'pale';
    if (shows.length) {
      const waits = last ? last.does === 'hide' : next!.does === 'appear' && !isPaleBefore;
      element.classList.toggle('waiting', waits);
      element.classList.toggle('faint', isPaleBefore || last?.does === 'dim');
      element.classList.toggle('small-before', waits && next?.does === 'appear' && next.what === 'zoom');
      element.classList.toggle('soft', !!last && (!!last.what || last.does === 'dim' || shows[at - 1]?.does === 'dim'));
    }
    const inks = steps.filter(({ does }) => does === 'color');
    if (inks.length) {
      element.dataset.ink ??= element.style.color;
      const { what } = inks.findLast(isDone) ?? { what: 'normal' };
      element.style.color = what === 'normal' ? element.dataset.ink : what;
    }
    element.classList.toggle('unplayed', isPaleBefore || steps.some((one) => one.does === 'play' && !isDone(one)));
    if (element.matches('.layered')) setLayers(element, layerSteps(element).filter(isDone).length);
  }
}

/** Between two things that come one after the other by themselves, in milliseconds. */
const pause = 600;

/** Shows the slide after a click. When it was just made, what comes by itself follows. `each`: once something has changed. Returns what stops it. */
export function run(slide: HTMLElement, click: number, moving: boolean, each: () => void): () => void {
  let next: ReturnType<typeof setTimeout> | undefined;
  const last = moving ? ranksAfter(slide, click) : 0;
  const set = (rank: number) => {
    setSteps(slide, click, rank, moving);
    each();
    if (rank < last) next = setTimeout(set, pause, rank + 1);
  };
  set(moving ? 0 : Infinity);
  return () => clearTimeout(next);
}
