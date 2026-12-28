// What a theme puts behind its slides.
import { bodies, button, make, menu, text } from './dom.ts';
import { icon, type IconName } from './icons.ts';
import type { FromCommands } from './messages.ts';
import { send, state } from './state.ts';

export function drawRecurring(): void {
  const { words, kinds } = state.texts;
  const body = bodies.recurring;
  if (!state.deck?.plan || !state.themes) return body.replaceChildren();
  const { chosen } = state.themes;
  const element = state.selection?.element;
  const add = (what: Extract<FromCommands, { type: 'addRecurring' }>['what'], name: string, label?: string) => button({ class: 'object', label, click: () => send({ type: 'addRecurring', what }) }, icon(what === 'line' ? 'horizontal' : what), name);
  const rows = state.deck.recurring.filter((one) => one.theme === chosen).map(({ name, kind, drawing }, k) => {
    const act = (action: 'go' | 'draw' | 'rename' | 'remove') => () => send({ type: 'recurring', name, action });
    const actions = (event: MouseEvent) => menu(event, [...(drawing ? [[words.draw, act('draw')] as [string, () => void]] : []), [words.rename, act('rename')], [words.remove, act('remove')]]);
    const sign: IconName = kind === 'picture' || kind === 'video' || kind === 'table' || kind === 'math' || kind === 'html' ? kind : kind === 'list' ? 'bullets' : kind === 'line' ? 'horizontal' : 'text';
    const head = button({ class: 'item', click: act('go') }, icon(sign), text(name, 'grow'));
    head.addEventListener('contextmenu', actions);
    head.addEventListener('dblclick', act('rename'));
    const line = make('div', { class: `line${element?.theme === chosen && element.name === name ? ' current' : ''}` }, head, button({ class: 'dots', label: `${words.actions} : ${name}`, click: actions }, icon('dots')));
    line.dataset.element = String(k);
    return line;
  });
  body.replaceChildren(
    make('div', { class: 'three' }, add('svg', words.blankDrawing, words.blankDrawingHelp), add('picture', kinds.picture), add('text', kinds.text), add('line', kinds.line), add('html', kinds.html)),
    ...(rows.length ? [make('div', { class: 'list' }, ...rows)] : []),
    make('p', { class: 'help' }, rows.length ? words.recurringHelp : `${words.noRecurring} ${words.recurringHelp}`),
  );
}
