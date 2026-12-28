// Dragging slides and sections into the structure.
import type { Drop } from '../core/edit.ts';
import { make } from './dom.ts';
import type { Plan } from './messages.ts';

/** A row of the structure: where something goes when it is dropped after it, and its section. */
interface Spot {
  row: HTMLElement;
  drop: Drop;
  section: number;
}
export const planList = make('div', { class: 'list plan' });
export const plan: { places: Spot[] } = { places: [] };

/** First and last slides of a section, the last one not included. */
export const rangeOf = ({ sections, slides }: Plan, index: number): [number, number] => [index < 0 ? 0 : sections[index]!.first, sections[index + 1]?.first ?? slides.length];

export interface Load {
  /** Only between sections. */
  whole?: boolean;
  /** `place` is undefined before everything. */
  drop: (place: Spot | undefined) => void;
}

/** Makes something that can be dropped in the plan. */
export function grab(handle: HTMLElement, name: string, load: () => Load): void {
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const { clientX, clientY, pointerId } = event;
    // At once: a fast mouse leaves the row before the drag has started.
    handle.setPointerCapture(pointerId);
    let ghost: HTMLElement | undefined;
    let what: Load;
    let place: Spot | undefined | null = null;
    const mark = make('div', { class: 'spot' });
    let scroll = 0;
    let over: HTMLElement | null | undefined;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => scroll && (planList.scrollTop += scroll), 16);
    const move = (now: PointerEvent) => {
      const { places } = plan;
      if (!ghost) {
        if (Math.hypot(now.clientX - clientX, now.clientY - clientY) < 5) return;
        ghost = make('div', { class: 'ghost' }, name);
        document.body.append(ghost);
        document.body.classList.add('dragging');
        what = load();
      }
      ghost.style.transform = `translate(${now.clientX + 12}px, ${now.clientY + 8}px)`;
      // Staying over a tab opens it.
      const tab = document.elementFromPoint(now.clientX, now.clientY)?.closest<HTMLElement>('[role=tab]');
      if (tab !== over) {
        clearTimeout(wait);
        over = tab;
        if (tab) wait = setTimeout(() => tab.click(), 350);
      }
      const area = planList.getBoundingClientRect();
      const inside = planList.offsetParent && now.clientY > area.top - 12 && now.clientY < area.bottom + 12;
      scroll = !inside ? 0 : now.clientY < area.top + 20 ? -8 : now.clientY > area.bottom - 20 ? 8 : 0;
      mark.remove();
      place = null;
      if (!inside || !places.length) return;
      // Between two rows, or between two sections.
      const edges = places.map(({ row }) => row.getBoundingClientRect());
      let at = edges.findLastIndex(({ top, height }) => now.clientY > top + height / 2);
      if (what.whole) {
        const section = places[at]?.section ?? -1;
        at = at < 0 ? -1 : places.findLastIndex((one) => one.section === section);
      }
      place = places[at];
      planList.append(mark);
      mark.style.top = `${(at < 0 ? edges[0]!.top : edges[at]!.bottom) - area.top + planList.scrollTop - 1}px`;
    };
    const stop = (now: Event) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      clearInterval(timer);
      clearTimeout(wait);
      mark.remove();
      if (!ghost) return;
      ghost.remove();
      document.body.classList.remove('dragging');
      // The click that ends the drag is not a click.
      const ignore = (click: Event) => click.stopImmediatePropagation();
      handle.addEventListener('click', ignore, true);
      setTimeout(() => handle.removeEventListener('click', ignore, true));
      if (now.type === 'pointerup' && place !== null) what.drop(place);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  });
}
