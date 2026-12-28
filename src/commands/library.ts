// The library: the presentations of a folder, and the slides to take from them.
import type { Drop } from '../core/edit.ts';
import { fill } from '../i18n.ts';
import { bodies, button, make, menu, row, text } from './dom.ts';
import { grab, rangeOf, type Load } from './drag.ts';
import { Drawings } from './drawings.ts';
import { icon } from './icons.ts';
import type { Picks, Plan } from './messages.ts';
import { opening, send, state } from './state.ts';

let formOpen = false;
let filter = '';
let said = '';
/** Something was done. */
export function say(text: string): void {
  said = text;
  drawPicks();
}
/** Slides and sections picked in the unfolded presentation. */
let picks: Picks = { id: '', sections: [], slides: [] };
let looked: number | undefined;
const talkDrawings = new Drawings();
const folded = new Set<string>();

export const libraryList = make('div', { class: 'list' });
const libraryEnd = make('div');
libraryEnd.role = 'status';

export function drawLibrary(): void {
  const { words, talk: newName } = state.texts;
  const { folder, talks } = state.library;
  if (!folder) {
    return bodies.library.replaceChildren(make('p', { class: 'help' }, words.noLibrary), button({ class: 'main', click: () => send({ type: 'folder' }) }, words.choose));
  }
  const path = text(folder, 'path');
  path.title = folder;
  const place = make('div', { class: 'place' }, icon('folder'), path, button({ class: 'link', click: () => send({ type: 'folder' }) }, words.change));
  let bar: HTMLElement;
  if (formOpen) {
    const name = make('input');
    name.value = newName;
    const like = make('select', {}, ...[{ id: '', name: words.likeNone }, ...talks].map((one) => new Option(one.name, one.id)));
    name.ariaLabel = words.name;
    like.ariaLabel = words.like;
    const close = () => {
      formOpen = false;
      drawLibrary();
    };
    const form = make('form', {}, row(words.name, name), row(words.like, like), make('div', { class: 'end' }, button({ click: close }, words.cancel), button({ class: 'main' }, words.ok)));
    [...form.querySelectorAll('button')].at(-2)!.type = 'button';
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      opening();
      send({ type: 'create', name: name.value, like: like.value });
      close();
    });
    form.addEventListener('keydown', (event) => event.key === 'Escape' && close());
    bar = form;
    setTimeout(() => name.select());
  } else {
    const input = make('input');
    input.type = 'search';
    input.placeholder = input.ariaLabel = words.filter;
    input.value = filter;
    input.addEventListener('input', () => {
      filter = input.value;
      drawTalks();
    });
    const create = () => {
      formOpen = true;
      drawLibrary();
    };
    bar = make('div', { class: 'bar' }, button({ click: create }, icon('plus'), words.create), input);
  }
  bodies.library.replaceChildren(place, bar, libraryList, libraryEnd);
  drawTalks();
}

export function drawTalks(): void {
  picks.id ||= state.talk?.id ?? '';
  const { words } = state.texts;
  const talks = state.library.talks.filter((one) => plain(one.name).includes(plain(filter)));
  const rows = talks.flatMap((one): HTMLElement[] => {
    const unfolded = state.talk?.id === one.id;
    const act = (action: 'open' | 'duplicate' | 'rename' | 'show' | 'trash') => () => {
      if (action === 'open') opening();
      send({ type: 'talk', id: one.id, action });
    };
    const actions = (event: MouseEvent) =>
      menu(event, [[words.open, act('open')], [words.duplicate, act('duplicate')], [words.rename, act('rename')], [words.show, act('show')], [words.trash, act('trash')]]);
    const unfold = () => {
      picks = { id: unfolded ? '' : one.id, sections: [], slides: [] };
      looked = undefined;
      said = '';
      send({ type: 'talk', id: one.id, action: 'unfold' });
      if (!unfolded) return;
      state.talk = undefined;
      drawTalks();
    };
    const head = button({ class: 'talk', click: unfold }, icon(unfolded ? 'down' : 'right'), text(one.name, 'grow'), text(one.open ? words.isOpen : String(one.slides), one.open ? 'open' : 'count'));
    head.ariaExpanded = String(unfolded);
    head.addEventListener('dblclick', act('open'));
    head.addEventListener('contextmenu', actions);
    const line = make('div', { class: 'line' }, head, button({ class: 'dots', label: `${words.actions} : ${one.name}`, click: actions }, icon('dots')));
    return unfolded ? [line, ...drawTalk(state.talk!.plan)] : [line];
  });
  talkDrawings.done();
  libraryList.replaceChildren(...(rows.length || filter ? rows : [make('p', { class: 'help' }, words.emptyLibrary)]));
  drawPicks();
}

function checkbox(name: string, checked: boolean | 'mixed', set: () => void): HTMLElement {
  const box = button({ class: 'check', label: fill(state.texts.words.pick, name), click: set }, checked && icon(checked === 'mixed' ? 'minus' : 'check'));
  box.role = 'checkbox';
  box.ariaChecked = String(checked);
  return box;
}

function drawTalk(plan: Plan): HTMLElement[] {
  const rows: HTMLElement[] = [];
  const has = (index: number) => picks.slides.includes(index);
  const pick = (next: Partial<Picks>) => {
    picks = { ...picks, ...next };
    said = '';
    drawTalks();
  };
  for (let index = plan.sections[0]?.first === 0 ? 0 : -1; index < plan.sections.length; index++) {
    const [from, to] = rangeOf(plan, index);
    const inside = Array.from({ length: to - from }, (_, k) => from + k).filter((one) => plan.slides[one]!.number);
    const key = `${state.talk!.id} ${index}`;
    const whole = picks.sections.includes(index);
    if (index >= 0) {
      const { title } = plan.sections[index]!;
      const others = picks.slides.filter((one) => !inside.includes(one));
      const head = button({ class: 'section', click: () => (folded[folded.has(key) ? 'delete' : 'add'](key), drawTalks()) }, icon(folded.has(key) ? 'right' : 'down'), text(title, 'grow'), text(String(inside.length), 'count'));
      head.ariaExpanded = String(!folded.has(key));
      const set = () => pick({ sections: whole ? picks.sections.filter((one) => one !== index) : [...picks.sections, index], slides: whole ? others : [...others, ...inside] });
      const line = make('div', { class: 'line inner' }, checkbox(title, whole || (inside.some(has) ? 'mixed' : false), set), head);
      grab(head, title, () => bringable(whole ? undefined : { id: picks.id, sections: [index], slides: [] }));
      rows.push(line);
    }
    if (folded.has(key)) continue;
    for (const one of inside) {
      const { title, html } = plan.slides[one]!;
      const name = title || state.texts.words.untitled;
      const show = () => {
        looked = looked === one ? undefined : one;
        send({ type: 'look', id: state.talk!.id, ...(looked === undefined ? {} : { index: looked }) });
        drawTalks();
      };
      const set = () => pick({ slides: has(one) ? picks.slides.filter((other) => other !== one) : [...picks.slides, one], sections: picks.sections.filter((other) => other !== index) });
      const head = button({ class: 'page', pressed: looked === one, click: show }, talkDrawings.get(plan.format, html), text(name, 'grow'));
      grab(head, name, () => bringable(has(one) ? undefined : { id: picks.id, sections: [], slides: [one] }));
      rows.push(make('div', { class: `line inner${looked === one ? ' current' : ''}` }, checkbox(name, has(one), set), head));
    }
  }
  return rows;
}

/** The slides picked that are not in a section picked as a whole. */
function loose({ sections: whole, slides }: Picks): number[] {
  return slides.filter((one) => !whole.some((index) => one >= rangeOf(state.talk!.plan, index)[0] && one < rangeOf(state.talk!.plan, index)[1])).sort((a, b) => a - b);
}
/** Without accents or capitals. */
const plain = (one: string) => one.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const count = (one: string, many: string, number: number) => number > 0 && fill(number > 1 ? many : one, number);

export function drawPicks(): void {
  const { words } = state.texts;
  if (!state.talk || state.talk.id !== picks.id || !(picks.sections.length + picks.slides.length)) {
    return libraryEnd.replaceChildren(...(said ? [make('p', { class: 'said' }, said)] : []));
  }
  const slides = loose(picks);
  const what = [count(words.oneSection, words.sections, picks.sections.length), count(words.oneSlide, words.slides, slides.length)].filter(Boolean).join(' + ');
  const where = !state.deck?.plan?.slides.some((slide) => slide.number) || (state.selection?.section && !picks.sections.length) ? words.insertHere : picks.sections.length && state.deck.plan.sections.length ? words.insertSection : fill(words.insertSlide, state.deck.plan.slides[state.selection?.current ?? 0]?.number);
  const clear = () => {
    picks = { ...picks, sections: [], slides: [] };
    drawTalks();
  };
  const all = { id: picks.id, sections: picks.sections, slides };
  libraryEnd.replaceChildren(
    make(
      'div',
      { class: 'picks' },
      make('div', { class: 'line' }, text(what, 'grow'), button({ class: 'link', click: clear }, words.clear)),
      make('div', { class: 'bar' }, button({ class: 'main grow', disabled: !state.deck?.plan, click: () => bringNow(all) }, where), button({ click: () => send({ type: 'copy', ...all }) }, words.copy)),
    ),
  );
}

function bringNow(what: Picks, drop?: Drop): void {
  send({ type: 'bring', ...what, ...(drop ? { drop } : {}) });
  picks = { ...picks, sections: [], slides: [] };
  looked = undefined;
  drawTalks();
}

/** Drags what is picked, or this instead. */
const bringable = (instead?: Picks): Load => {
  const what = instead ?? { ...picks, slides: loose(picks) };
  const whole = what.sections.length > 0 && !!state.deck?.plan?.sections.length;
  return { whole, drop: (place) => bringNow(what, !place ? { after: 'start' } : whole && place.section >= 0 ? { after: 'sectionEnd', index: place.section } : place.drop) };
};
