// All the slides at once, to go to any of them.
import type { Talk } from './present.ts';
import { small } from './small.ts';
import { sources } from './stage.ts';

export function overview(talk: Talk): void {
  const over = document.createElement('div');
  over.className = 'over overview';
  let grid: HTMLElement | undefined;
  let last: string | undefined;
  const buttons = sources.map(({ section }, index) => {
    if (!grid || section !== last) {
      const title = document.createElement('h2');
      title.textContent = section;
      grid = document.createElement('div');
      grid.className = 'grid';
      over.append(...(section ? [title] : []), grid);
      last = section;
    }
    const button = document.createElement('button');
    const number = document.createElement('span');
    number.textContent = String(index + 1);
    button.append(small(index, 240), number);
    button.ariaCurrent = String(index === talk.position.index);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      close();
      talk.go({ index, step: 0 });
    });
    grid.append(button);
    return button;
  });
  const close = () => {
    over.remove();
    removeEventListener('keydown', move, true);
  };
  const move = (event: KeyboardEvent) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const row = Math.max(1, buttons.filter((one) => one.offsetTop === buttons[0]!.offsetTop && one.parentElement === buttons[0]!.parentElement).length);
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row, PageDown: 1, PageUp: -1 }[event.key];
    if (by) buttons[Math.min(Math.max(at + by, 0), buttons.length - 1)]!.focus();
    else if (event.key === 'Escape' || event.key.toLowerCase() === 'o') close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  addEventListener('keydown', move, true);
  over.addEventListener('click', close);
  document.body.append(over);
  buttons[talk.position.index]?.focus();
  buttons[talk.position.index]?.scrollIntoView({ block: 'center' });
}
