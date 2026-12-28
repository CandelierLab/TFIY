// What changes the presentation, the slide and the selected object.
import { colors, papers } from '../core/colors.ts';
import type { MarkKind } from '../core/inline.ts';
import type { VideoAttrs } from '../core/model.ts';
import type { TableAction } from '../core/table.ts';
import { fill } from '../i18n.ts';
import { fontNames, type FontName } from '../core/fonts.ts';
import { bodies, button, choice, field, isTyping, list, make, menu, row, stepper, text } from './dom.ts';
import { icon, type IconName } from './icons.ts';
import { animationPanel, groupPanel } from './animation.ts';
import { authorsLook } from './cover.ts';
import { layoutPanel } from './layout.ts';
import type { FromCommands, Themed } from './messages.ts';
import { send, state } from './state.ts';

/** A menu of colors. */
export const palette = (event: MouseEvent, names: string[], choose: (value: string) => void, ...others: (HTMLElement | false)[]) => {
  const color = (value: string) => {
    const one = button({ class: 'color', label: value, click: () => choose(value) });
    one.style.background = value;
    return one;
  };
  menu(event, [make('div', { class: 'colors' }, ...names.map(color), ...others)]);
};
export const nameOf = (theme: string) => state.texts.words.themeNames[theme] ?? theme;
export const themeNames = () => (state.deck?.themes ?? []).map((name): [string, string] => [name, nameOf(name)]);
/** The theme of a section or of a slide: its own, or the one above. */
function themeList({ own, inherited }: Themed, of: 'section' | 'slide'): HTMLElement {
  const { words } = state.texts;
  return list(words.theme, [['', fill(words.inherited, nameOf(inherited))], ...themeNames()], own ?? '', (value) => send({ type: 'theme', of, ...(value ? { value } : {}) }));
}

export function drawSettings(): void {
  const { words } = state.texts;
  const body = bodies.settings;
  if (!state.deck?.plan) return body.replaceChildren();
  // Not while something is being typed.
  if (isTyping(body)) return;
  const set = (name: string) => (value: string) => send({ type: 'setting', name, value });
  const title = field(words.title, state.deck.settings.title ?? '', state.deck.title, set('title'));
  body.replaceChildren(
    row(words.title, title),
    list(words.theme, themeNames(), state.deck.theme, set('theme')),
    choice(words.format, [['16:9', '16:9'], ['4:3', '4:3']], state.deck.plan.format, (value) => set('format')(value === '16:9' && !state.deck?.settings.format ? '' : value)),
    row(words.event, field(words.event, state.deck.cover.drawn.event.value, words.eventExample, set('event'))),
    list(words.transition, Object.entries(words.transitions), state.deck.settings.transition ?? 'none', (value) => set('transition')(value === 'none' ? '' : value)),
  );
}

/** `3/12`: what is written on the slides. */
export function numbersNow(): string {
  const { value } = state.deck!.cover.drawn.numbers;
  return state.texts.numberings[value] ?? value;
}

/** What is on all the slides: their number, and the bar that says how far the talk is. */
export function drawNumbers(): void {
  const { words, numberings } = state.texts;
  const body = bodies.numbers;
  if (!state.deck?.plan) return body.replaceChildren();
  const { numbers, progress } = state.deck.cover.drawn;
  const set = (name: 'numbers' | 'progress', key: Extract<FromCommands, { type: 'drawn' }>['key']) => (value?: string) => send({ type: 'drawn', name, key, ...(value ? { value } : {}) });
  const { at, size, font, color } = numbers.attrs;
  const isChosen = state.selection?.kind === 'number';
  body.replaceChildren(
    choice(words.slideNumbers, [['off', words.noNumbers], ['on', numberings.on!], ['x/N', numberings['x/N']!]], numbers.value, set('numbers', 'value')),
    ...(numbers.value === 'off'
      ? []
      : [
          choice(words.position, [[false, words.auto], [true, words.free]], !!at, (free) => set('numbers', 'at')(free ? '90,93' : undefined)),
          sizeRow(size, (value) => set('numbers', 'size')(value === 1 ? undefined : String(value))),
          fontRow(font, set('numbers', 'font')),
          colorRow(color, set('numbers', 'color')),
          make('div', { class: 'bar' }, button({ class: 'grow', pressed: isChosen, title: words.numberHelp, click: () => send({ type: 'number' }) }, words.placeNumber)),
          ...(isChosen ? [make('p', { class: 'help' }, words.numberMoves)] : []),
        ]),
    choice(words.progress, [['off', words.noProgress], ['on', words.bar]], progress.value, set('progress', 'value')),
    ...(progress.value === 'off'
      ? []
      : [colorRow(progress.attrs.color, set('progress', 'color')), thickness(progress.attrs.thick, 4, (value) => set('progress', 'thick')(value === undefined ? undefined : String(value)))]),
  );
}

export function drawSlide(): void {
  const { words } = state.texts;
  const body = bodies.slide;
  if (!state.deck?.plan) return body.replaceChildren();
  const here = state.selection && state.deck.plan.slides[state.selection.current];
  if (!here || !state.selection) return body.replaceChildren(make('p', { class: 'help' }, words.noSlide));
  if (!here.number) return body.replaceChildren(make('p', { class: 'help' }, fill(words.recurringSlide, nameOf(state.selection.theme.own ?? state.selection.theme.inherited))));
  const { theme, background, notitle, slideKind } = state.selection;
  const isFile = !!background?.includes('.');
  body.replaceChildren(
    ...layoutPanel(drawSlide),
    themeList(theme, 'slide'),
    row(
      words.background,
      make(
        'div',
        { class: 'choice' },
        button({ pressed: !background, click: () => send({ type: 'background' }) }, words.noBackground),
        button({ pressed: !!background && !isFile, click: (event) => palette(event, papers, (value) => send({ type: 'background', value })) }, words.color),
        button({ pressed: isFile, title: background, click: () => send({ type: 'backgroundFile' }) }, words.file),
      ),
    ),
    list(words.kind, Object.entries(words.slideKinds), slideKind, (value) => send({ type: 'slideKind', kind: value as typeof slideKind })),
    ...(slideKind === 'cover' || slideKind === 'section' ? [make('p', { class: 'help' }, slideKind === 'cover' ? words.coverHelp : words.sectionHelp)] : []),
    choice(words.slideTitle, [[true, words.yes], [false, words.no]], !notitle, (show) => send({ type: 'showTitle', show })),
  );
}

export function drawInsert(): void {
  const { words } = state.texts;
  const body = bodies.insert;
  if (!state.deck?.plan) return body.replaceChildren();
  if (!state.deck.plan.slides.length || !state.selection) return body.replaceChildren(make('p', { class: 'help' }, words.noSlide));
  const insert = (what: Extract<FromCommands, { type: 'insert' }>['what']) => () => send({ type: 'insert', what });
  const object = (name: IconName, short: string, click: (event: MouseEvent) => void, label?: string) => button({ class: 'object', click, label }, icon(name), short);
  const { marks, text: inText, levels } = state.selection;
  const mark = (kind: MarkKind, name: string, sign: IconName) =>
    button({ label: name, pressed: inText && marks.includes(kind), disabled: !inText, click: () => send({ type: 'mark', kind }) }, icon(sign));
  const items = (ordered: boolean, name: string) => button({ label: name, disabled: !inText, click: () => send({ type: 'list', ordered }) }, icon(ordered ? 'ordered' : 'bullets'));
  const colorMenu = (event: MouseEvent) =>
    palette(event, colors, (value) => send({ type: 'mark', kind: 'color', value }), marks.includes('color') && button({ label: words.noColor, click: () => send({ type: 'mark', kind: 'color' }) }, icon('close')));
  body.replaceChildren(
    text(words.objects, 'label'),
    make(
      'div',
      { class: 'four' },
      object('text', words.text, insert('text')),
      object('math', words.math, insert('math')),
      object('picture', words.picture, insert('picture')),
      object('video', words.video, insert('video')),
      object('table', words.table, tableMenu),
      object('horizontal', words.line, insert('horizontal'), words.horizontalLine),
      object('vertical', words.line, insert('vertical'), words.verticalLine),
      object('html', 'HTML', insert('html')),
      object('reference', words.reference, () => send({ type: 'cite', where: 'slide' })),
      object('notes', words.notes, () => send({ type: 'notes' })),
    ),
    make('div', { class: 'line' }, text(words.inText, 'label grow'), !inText && text(words.needText, 'label')),
    make(
      'div',
      { class: 'six' },
      mark('bold', words.bold, 'bold'),
      mark('italic', words.italic, 'italic'),
      button({ label: words.color, pressed: inText && marks.includes('color'), disabled: !inText, click: colorMenu }, icon('color')),
      mark('sup', words.sup, 'sup'),
      mark('sub', words.sub, 'sub'),
      mark('math', words.inlineMath, 'inlineMath'),
      items(false, words.bullets),
      items(true, words.ordered),
      button({ label: words.deeper, disabled: !levels?.deeper, click: () => send({ type: 'level', deeper: true }) }, icon('deeper')),
      button({ label: words.back, disabled: !levels?.back, click: () => send({ type: 'level', deeper: false }) }, icon('back')),
      mark('link', words.link, 'link'),
      button({ label: words.citation, disabled: !inText, click: () => send({ type: 'cite', where: 'text' }) }, icon('citation')),
      mark('code', words.code, 'code'),
    ),
  );
}

/** The size of a new table, chosen on a grid. */
function tableMenu(event: MouseEvent): void {
  const { words } = state.texts;
  const said = text(words.table);
  const cells = Array.from({ length: 30 }, (_, k) => {
    const [columns, rows] = [(k % 6) + 1, Math.floor(k / 6) + 1];
    const label = fill(words.tableSize, columns, rows);
    const one = button({ label, click: () => send({ type: 'insertTable', columns, rows }) });
    const show = () => {
      said.textContent = label;
      cells.forEach((cell, n) => cell.classList.toggle('in', n % 6 < columns && Math.floor(n / 6) < rows));
    };
    one.addEventListener('pointerenter', show);
    one.addEventListener('focus', show);
    return one;
  });
  menu(event, [make('div', { class: 'sizes' }, ...cells), said]);
}

export function drawProperties(): void {
  const { words } = state.texts;
  const body = bodies.properties;
  if (!state.deck?.plan) return body.replaceChildren();
  if (isTyping(body)) return;
  const { kind = 'none', properties, section } = state.selection ?? {};
  if (section) return body.replaceChildren(themeList(section, 'section'));
  if (state.selection?.several) return body.replaceChildren(...groupPanel(), ...animationPanel());
  // The words of a title.
  if (!properties) return body.replaceChildren(...(kind === 'title' ? animationPanel() : []), make('p', { class: 'help' }, kind === 'title' ? words.titleHelp : kind === 'notes' ? words.notesHelp : kind === 'split' ? words.splitHelp : words.noneHelp));
  const { at, w, size, font, color, video, line } = properties;
  const picture = kind === 'picture' || kind === 'video';
  const isSign = kind === 'hosts' || kind === 'logos';
  const setWidth = (value: number | undefined) => send({ type: 'width', ...(value === undefined ? {} : { value: Math.min(100, Math.max(5, value)) }) });
  const [long, less, more] = line ? [words.length, words.shorter, words.longer] : [words.width, words.narrower, words.wider];
  const width = field(long, w === undefined ? '' : `${w} %`, words.auto, (typed) => {
    const value = parseFloat(typed.replace(',', '.'));
    setWidth(value > 0 ? value : undefined);
  });
  const now = w ?? (at && (picture || line) ? 50 : 100);
  const step = (by: number) => () => setWidth(by > 0 ? Math.floor(now / 5 + 1) * 5 : Math.ceil(now / 5 - 1) * 5);
  body.replaceChildren(
    // What is behind the slides is always placed by hand.
    ...(state.selection?.element === undefined ? [] : [text(state.selection.element.name, 'label')]),
    ...(state.selection?.element !== undefined ? [] : [choice(words.position, [[false, words.auto], [true, words.free]], !!at, (free) => send({ type: 'place', free }))]),
    row(words.order, make('div', { class: 'part' }, past(-1, words.backward, words.backwardHelp), past(1, words.forward, words.forwardHelp))),
    ...(kind === 'authors' ? authorsLook() : []),
    ...(kind === 'number' || isSign ? [] : [stepper(long, width, { label: less, click: step(-1) }, { label: more, disabled: now >= 100, click: step(1) })]),
    ...(picture || line ? [] : [sizeRow(size, (value) => send({ type: 'size', value }))]),
    ...(picture || line || isSign ? [] : [fontRow(font, (value) => send({ type: 'font', ...(value ? { value } : {}) }))]),
    ...(picture || isSign ? [] : [colorRow(color, (value) => send({ type: 'color', ...(value ? { value } : {}) }))]),
    ...(line ? [thickness(line.thick, 2, (value) => send({ type: 'thick', ...(value === undefined ? {} : { value }) }))] : []),
    ...(video ? playback(video) : []),
    ...(kind === 'table' ? tablePanel() : []),
    ...(state.selection?.drawing ? [button({ click: () => send({ type: 'draw' }) }, words.draw)] : []),
    ...groupPanel(),
    ...animationPanel(),
  );
}

/** Over or under what overlaps it. */
const past = (way: 1 | -1, name: string, help: string) => {
  const { forward, backward } = state.selection!.overlaps;
  return button({ class: 'grow', disabled: !(way > 0 ? forward : backward), title: forward || backward ? help : state.texts.words.noOverlap, click: () => send({ type: 'stack', way }) }, name);
};

export const sizeRow = (size: number | undefined, set: (value: number) => void) => choice(state.texts.words.size, [[0.65, 'XS'], [0.8, 'S'], [1, 'M'], [1.25, 'L'], [1.6, 'XL']], size ?? 1, set);

export function fontRow(font: FontName | undefined, set: (value?: FontName) => void): HTMLElement {
  const { words } = state.texts;
  return list(words.font, [['', words.themeFont], ...fontNames.map((name): [string, string] => [name, words.fonts[name]!])], font ?? '', (value) => set((value as FontName) || undefined));
}

/** The color of a text, or of a line. */
export function colorRow(color: string | undefined, paint: (value?: string) => void): HTMLElement {
  const { words } = state.texts;
  const chosen = button({ pressed: !!color, title: color, click: (event) => palette(event, colors, paint) }, color ? make('span', { class: 'chosen' }) : false, words.color);
  if (color) (chosen.firstElementChild as HTMLElement).style.background = color;
  return row(words.color, make('div', { class: 'choice' }, button({ pressed: !color, click: () => paint() }, words.themeFont), chosen));
}

function thickness(thick: number | undefined, usual: number, set: (value?: number) => void): HTMLElement {
  const { words } = state.texts;
  const widths = [1, 2, 4, 8].map((value): [number, string, HTMLElement] => {
    const stroke = make('span', { class: 'stroke' });
    stroke.style.height = `${value}px`;
    return [value, `${value} px`, stroke];
  });
  return choice(words.thickness, widths, thick ?? usual, (value) => set(value === usual ? undefined : value));
}

/** How the selected video is played. */
function playback(video: VideoAttrs): HTMLElement[] {
  const { words } = state.texts;
  const set = (key: Exclude<keyof VideoAttrs, 'paused'>) => (value?: string) => send({ type: 'video', key, ...(value ? { value } : {}) });
  const toggle = (key: 'loop' | 'muted') => button({ pressed: !!video[key], click: () => set(key)(video[key] ? '' : 'on') }, words[key]);
  const time = (key: 'from' | 'to', placeholder: string) => field(words[key], video[key] === undefined ? '' : clock(video[key]), placeholder, (typed) => set(key)(/^(?:\d+:)?\d+(?:[.,]\d+)?$/.test(typed) ? typed.replace(',', '.') : ''));
  const speeds = [...new Set([0.25, 0.5, 1, 1.5, 2, 4, 8, video.speed ?? 1])].sort((a, b) => a - b);
  return [
    choice(words.starts, [[false, words.atOnce], [true, words.onClick]], !!video.paused, (onClick) => send({ type: 'starts', onClick })),
    row(words.playing, make('div', { class: 'choice' }, toggle('loop'), toggle('muted'))),
    row(words.part, make('div', { class: 'part' }, time('from', words.begin), text('–'), time('to', words.end))),
    list(words.speed, speeds.map((one) => [String(one), `× ${one}`]), String(video.speed ?? 1), (value) => set('speed')(value === '1' ? '' : value)),
  ];
}

/** What can be done around the cell with the cursor. */
function tablePanel(): HTMLElement[] {
  const { words } = state.texts;
  const act = (action: TableAction, name: 'plus' | 'minus') => button({ label: words[action as 'addRow'], click: () => send({ type: 'table', action }) }, icon(name));
  const align = state.selection?.align;
  return [
    row(words.rows, make('div', { class: 'part' }, act('removeRow', 'minus'), act('addRow', 'plus'))),
    row(words.columns, make('div', { class: 'part' }, act('removeColumn', 'minus'), act('addColumn', 'plus'))),
    choice<TableAction>(words.cells, [['left', words.left], ['center', words.center], ['right', words.right]], align || 'left', (action) => send({ type: 'table', action })),
  ];
}

/** `1:05`, or `12.5`. */
const clock = (seconds: number) => (seconds < 60 ? String(seconds) : `${Math.floor(seconds / 60)}:${String(+(seconds % 60).toFixed(2)).padStart(2, '0')}`);
