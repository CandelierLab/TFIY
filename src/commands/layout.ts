// The containers of the slide, and what is behind them.
import { fill } from '../i18n.ts';
import type { CellKey } from '../core/edit.ts';
import type { Horizontal, Vertical } from '../core/model.ts';
import { button, choice, field, make, row, stepper, text } from './dom.ts';
import { icon } from './icons.ts';
import type { Frame } from './messages.ts';
import { send, state } from './state.ts';

/** The list of the recurring elements is unfolded. */
let unfolded = false;

const pathsOf = ({ cells }: Frame, path = ''): string[] => (cells.length ? cells.flatMap((one, k) => pathsOf(one, path ? `${path}.${k}` : String(k))) : [path]);
const at = (frame: Frame, path: string): Frame => (path ? path.split('.') : []).reduce((one, k) => one.cells[Number(k)] ?? one, frame);

/** `again` draws the section again. */
export function layoutPanel(again: () => void): HTMLElement[] {
  const { words } = state.texts;
  const { frame, cell, next, placing: { own, used }, slideKind } = state.selection!;
  const leaves = pathsOf(frame);
  const current = at(frame, cell);
  const above = cell ? at(frame, cell.split('.').slice(0, -1).join('.')) : undefined;
  const other = next === 'across' ? 'down' : 'across';
  const way = { across: { icon: 'beside', label: words.splitAcross }, down: { icon: 'stacked', label: words.splitDown } } as const;

  /** The slide, small. The container with the cursor shows where it would be split. */
  const draw = (one: Frame, path: string): HTMLElement => {
    const on = path === cell;
    const select = (event: MouseEvent) => {
      event.stopPropagation();
      send({ type: 'cell', path });
    };
    let part: HTMLElement;
    if (one.cells.length) {
      part = make('div', { class: `part-${one.split}${on ? ' on' : ''}`, click: select }, ...one.cells.map((inner, k) => draw(inner, path ? `${path}.${k}` : String(k))));
    } else {
      part = button({ class: `leaf${on ? ` on next-${next}` : ''}`, label: path ? fill(words.container, leaves.indexOf(path) + 1) : words.wholeSlide, pressed: on, click: select });
      // The keyboard has the same with the arrows of the text.
      part.tabIndex = -1;
    }
    part.style.flexGrow = String(one.share);
    part.classList.toggle('fits', !!one.fit);
    return part;
  };
  const map = make('div', { class: 'map' }, draw(frame, ''));
  map.classList.toggle('tall', state.deck?.plan?.format === '4:3');

  const tools = make(
    'div',
    { class: 'tools' },
    text(current.split || !cell ? words.wholeSlide : fill(words.container, leaves.indexOf(cell) + 1), 'label'),
    button({ class: 'main', title: way[next].label, click: () => send({ type: 'split' }) }, icon(way[next].icon), words.split),
    make(
      'div',
      { class: 'pair' },
      button({ label: way[other].label, click: () => send({ type: 'split', split: other }) }, icon(way[other].icon)),
      button({ label: current.split ? words.join : words.unsplit, disabled: leaves.length < 2, click: () => send({ type: 'merge' }) }, icon('trash')),
    ),
  );

  return [text(words.layout, 'label'), make('div', { class: 'containers' }, map, tools), ...(above ? [sizeOf()] : []), ...placingOf(), ...recurring(again)];

  /** Its part of the container it is in, or only what its content needs. */
  function sizeOf(): HTMLElement {
    const percent = Math.round(current.share * 100);
    const setShare = (value: number) => send({ type: 'share', value: Math.min(95, Math.max(5, value)) });
    const name = above!.split === 'down' ? words.height : words.width;
    const input = field(name, current.fit ? '' : `${percent} %`, '—', (typed) => {
      const value = parseFloat(typed.replace(',', '.'));
      // Not a number: what is written stays.
      if (value > 0) setShare(value);
      else again();
    });
    // The only one that does not fit its content has what is left.
    const only = above!.cells.every((one) => one === current || one.fit);
    const line = stepper(
      name,
      input,
      { label: words.smaller, disabled: current.fit || only || percent <= 5, click: () => setShare(Math.ceil(percent / 5 - 1) * 5) },
      { label: words.larger, disabled: current.fit || only || percent >= 95, click: () => setShare(Math.floor(percent / 5 + 1) * 5) },
    );
    line.append(button({ class: 'fit-content', title: words.fitHelp, pressed: !!current.fit, click: () => (current.fit ? setShare(100 / above!.cells.length) : send({ type: 'share', value: 'fit' })) }, words.fit));
    return line;
  }

  /** Where its content goes, and the room between things. What is around it, or the theme, says it when nothing is chosen. */
  function placingOf(): HTMLElement[] {
    const set = (key: CellKey, value?: string) => send({ type: 'placing', key, ...(value === undefined ? {} : { value }) });
    const pick = (key: 'vertical' | 'horizontal') => (value: string) => set(key, own[key] === value ? undefined : value);
    // The title page and the title of a section are placed as a whole.
    const isTitle = !cell && (slideKind === 'cover' || slideKind === 'section');
    const [least, most] = [0, 400];
    const pixels = (key: 'spacing' | 'margin', name: string, help: string, by: number) => {
      const [written, usual] = [own[key], used[key]].map((value) => (value === undefined ? '' : typeof value === 'number' ? String(value) : value[0] === value[1] ? String(value[0]) : value.join(', ')));
      const numbers = typeof used[key] === 'number' ? [used[key]] : used[key];
      const next = (to: (value: number) => number) => () => {
        const values = (numbers as number[]).map((value) => Math.min(most, Math.max(least, to(value / by) * by)));
        set(key, `${key}=${values.every((value) => value === values[0]) ? values[0] : values.join(',')}`);
      };
      const input = field(name, written!, usual!, (typed) => {
        const values = typed.split(/[\s,;]+/).filter(Boolean).map(Number);
        if (!values.length) set(key);
        else if (values.length <= numbers.length && values.every((value) => value >= least && value <= most)) set(key, `${key}=${values.join(',')}`);
        else again();
      });
      const line = stepper(name, input, { label: `${name} −`, disabled: numbers.every((value) => value <= least), click: next((value) => Math.ceil(value) - 1) }, { label: `${name} +`, disabled: numbers.some((value) => value >= most), click: next((value) => Math.floor(value) + 1) });
      line.title = help;
      return line;
    };
    return [
      choice<Vertical>(
        words.vertical,
        [
          ['top', words.top, icon('alignTop')], ['middle', words.middle, icon('alignMiddle')], ['bottom', words.bottom, icon('alignBottom')],
          ...(isTitle ? [] : ([['spread', words.spread, icon('spread')], ['even', words.even, icon('even')]] as [Vertical, string, HTMLElement][])),
        ],
        own.vertical,
        pick('vertical'),
        used.vertical,
      ),
      choice<Horizontal>(words.cells, [['left', words.left, icon('alignLeft')], ['center', words.center, icon('alignCenter')], ['right', words.right, icon('alignRight')]], own.horizontal, pick('horizontal'), used.horizontal),
      pixels('spacing', words.spacing, words.spacingHelp, 4),
      pixels('margin', words.margin, words.marginHelp, 8),
    ];
  }
}

/** Which recurring elements this slide shows. */
function recurring(again: () => void): HTMLElement[] {
  const { words } = state.texts;
  const { shown, theme } = state.selection!;
  const names = [...new Set(state.deck!.recurring.filter((one) => one.theme === (theme.own ?? theme.inherited)).map((one) => one.name))];
  if (!names.length) return [];
  const said = shown.length === names.length ? words.all : !shown.length ? words.none : fill(words.some, shown.length, names.length);
  const head = button(
    {
      class: 'fold',
      click: () => {
        unfolded = !unfolded;
        again();
      },
    },
    text(said, 'grow'),
    icon(unfolded ? 'down' : 'right'),
  );
  head.ariaLabel = `${words.behind} : ${said}`;
  head.ariaExpanded = String(unfolded);
  if (!unfolded) return [row(words.behind, head)];
  const toggle = (name: string | undefined, label: string, on: boolean | 'mixed') => {
    const one = button({ class: 'toggle', click: () => send({ type: 'without', shown: on !== true, ...(name === undefined ? {} : { name }) }) }, make('span', { class: 'box' }, on && icon(on === 'mixed' ? 'minus' : 'check')), text(label, 'grow'));
    one.role = 'checkbox';
    one.ariaChecked = String(on);
    return one;
  };
  return [
    row(words.behind, head),
    make('div', { class: 'toggles' }, ...(names.length > 1 ? [toggle(undefined, words.all, shown.length === names.length || (shown.length ? 'mixed' : false))] : []), ...names.map((name) => toggle(name, name, shown.includes(name)))),
  ];
}
