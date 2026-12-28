// Rows that change places: dragged with the mouse, or moved with the arrows.
import { button, make } from './dom.ts';
import { icon } from './icons.ts';

/** Where the focus goes once the rows are drawn again. */
let following: { list: string; at: number } | undefined;

/** The handle of a row. The rows are the children of its list; `move` is called with the new rank. */
export function grip(label: string, move: (to: number) => void): HTMLElement {
  const handle = button({ class: 'grip', label }, icon('grip'));
  const rows = () => [...handle.parentElement!.parentElement!.children].filter((one) => !one.matches('.spot')) as HTMLElement[];
  const rank = () => rows().indexOf(handle.parentElement!);
  const go = (to: number) => {
    if (to < 0 || to >= rows().length || to === rank()) return;
    following = { list: handle.closest('.panel')!.className, at: to };
    move(to);
  };
  handle.addEventListener('keydown', (event) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    go(rank() + by);
  });
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    const row = handle.parentElement!;
    const list = row.parentElement!;
    const mark = make('div', { class: 'spot' });
    /** Before which row it would go. */
    let before: number | undefined;
    const drag = ({ clientY }: PointerEvent) => {
      if (before === undefined && Math.abs(clientY - event.clientY) < 4) return;
      document.body.classList.add('dragging');
      row.classList.add('moved');
      const all = rows();
      const boxes = all.map((one) => one.getBoundingClientRect());
      before = boxes.filter(({ top, height }) => clientY > top + height / 2).length;
      const top = before < all.length ? boxes[before]!.top : boxes.at(-1)!.bottom;
      mark.style.top = `${top - list.getBoundingClientRect().top - 1}px`;
      list.append(mark);
    };
    const drop = (end: Event) => {
      handle.removeEventListener('pointermove', drag);
      handle.removeEventListener('pointerup', drop);
      handle.removeEventListener('pointercancel', drop);
      document.body.classList.remove('dragging');
      row.classList.remove('moved');
      mark.remove();
      if (before !== undefined && end.type === 'pointerup') go(before > rank() ? before - 1 : before);
    };
    handle.addEventListener('pointermove', drag);
    handle.addEventListener('pointerup', drop);
    handle.addEventListener('pointercancel', drop);
  });
  return handle;
}

/** The row that was moved keeps the focus. */
export function follow(): void {
  if (!following) return;
  const { list, at } = following;
  following = undefined;
  document.querySelector(`.${list.split(' ').join('.')}`)?.querySelectorAll<HTMLElement>('.grip')[at]?.focus({ preventScroll: true });
}
