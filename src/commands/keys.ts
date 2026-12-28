// The keyboard in the lists. What the keys do on the slide is in the preview.
import { send } from './state.ts';
import { moveRow, removeRow, renameRow } from './structure.ts';

export function useKeys(): void {
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || document.querySelector('.menu')) return;
    const active = document.activeElement as HTMLElement | null;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLSelectElement;
    if (event.key === 'Escape') return typing ? active.blur() : send({ type: 'text' });
    const list = !typing && active?.closest<HTMLElement>('.list');
    if (list && inList(event, list, active!)) event.preventDefault();
  });
}

/** Up and down in a list. In the structure, the slide follows, and Alt moves it. */
function inList(event: KeyboardEvent, list: HTMLElement, active: HTMLElement): boolean {
  const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
  const inPlan = list.matches('.plan');
  if (by && event.altKey) return inPlan && moveRow(by);
  if (by) {
    const rows = [...list.querySelectorAll<HTMLElement>('.line > :is(.talk, .section, .page, .item)')];
    const next = rows[rows.findIndex((one) => one.parentElement === active.parentElement) + by];
    next?.focus();
    if (inPlan) next?.click();
    return true;
  }
  if (event.altKey || !inPlan) return false;
  if (event.key === 'Delete') return removeRow();
  if (event.key === 'F2') return renameRow();
  if (event.key !== 'Enter' || !active.matches('.page, .section')) return false;
  send({ type: 'text' });
  return true;
}
