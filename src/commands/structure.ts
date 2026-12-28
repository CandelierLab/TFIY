// The sections and the slides of the presentation.
import { bodies, button, make, menu, text } from './dom.ts';
import { grab, plan as rows, planList, rangeOf } from './drag.ts';
import { Drawings } from './drawings.ts';
import { icon } from './icons.ts';
import { nameOf, themeNames } from './panels.ts';
import { fill } from '../i18n.ts';
import { send, state } from './state.ts';

const planDrawings = new Drawings();
const foldedSections = new Set<string>();

export function drawStructure(): void {
  const { words } = state.texts;
  const body = bodies.structure;
  if (!state.deck?.plan) return body.replaceChildren();
  const bar = make(
    'div',
    { class: 'bar' },
    button({ click: () => send({ type: 'addSection' }) }, icon('plus'), icon('section'), words.addSection),
    button({ click: () => send({ type: 'addSlide' }) }, icon('plus'), icon('slide'), words.addSlide),
  );
  body.replaceChildren(bar, planList);
  drawPlan();
}

function drawPlan(): void {
  if (!state.deck?.plan) return;
  const { words } = state.texts;
  const { plan } = state.deck;
  const places: typeof rows.places = [];
  for (let index = plan.sections[0]?.first === 0 ? 0 : -1; index < plan.sections.length; index++) {
    const [from, to] = rangeOf(plan, index);
    let closed = false;
    if (index >= 0) {
      const { title, theme } = plan.sections[index]!;
      const key = `${index} ${title}`;
      closed = foldedSections.has(key);
      const fold = () => {
        foldedSections[closed ? 'delete' : 'add'](key);
        drawPlan();
      };
      const chevron = button({ class: 'chevron', label: title, click: fold }, icon(closed ? 'right' : 'down'));
      chevron.ariaExpanded = String(!closed);
      const head = button({ class: 'section', click: () => send({ type: 'goSection', index }) }, text(title || words.untitled, 'grow'), !!theme && text(nameOf(theme), 'tag'), text(String(plan.slides.slice(from, to).filter((slide) => slide.number).length), 'count'));
      const act = (action: 'rename' | 'duplicate' | 'ungroup' | 'remove') => () => send({ type: 'section', index, action });
      const actions = (event: MouseEvent) =>
        menu(event, [[words.rename, act('rename')], [words.sectionTheme, themeMenu(event, index, theme)], [words.duplicate, act('duplicate')], [words.ungroup, act('ungroup')], [words.removeSection, act('remove')]]);
      head.addEventListener('contextmenu', actions);
      head.addEventListener('dblclick', act('rename'));
      const line = make('div', { class: 'line' }, chevron, head, button({ class: 'dots', label: `${words.actions} : ${title}`, click: actions }, icon('dots')));
      grab(head, title, () => ({ whole: true, drop: (place) => send({ type: 'moveSection', index, after: place?.section ?? -1 }) }));
      places.push({ row: line, drop: { after: closed ? 'sectionEnd' : 'section', index }, section: index });
    }
    if (closed) continue;
    for (let one = from; one < to; one++) {
      const { title, html, hide, number } = plan.slides[one]!;
      // The recurring elements have their own section.
      if (!number) continue;
      const name = title || words.untitled;
      const act = (action: 'rename' | 'duplicate' | 'hide' | 'remove') => () => send({ type: 'slide', index: one, action });
      const actions = (event: MouseEvent) => menu(event, [[words.rename, act('rename')], [words.duplicate, act('duplicate')], [hide ? words.unhide : words.hide, act('hide')], [words.remove, act('remove')]]);
      const head = button({ class: 'page', click: () => send({ type: 'go', index: one }) }, text(String(number), 'number'), planDrawings.get(plan.format, html), text(name, 'grow'), hide && icon('hidden'));
      head.addEventListener('contextmenu', actions);
      head.addEventListener('dblclick', act('rename'));
      const line = make('div', { class: `line${hide ? ' hide' : ''}` }, head, button({ class: 'dots', label: `${words.actions} : ${name}`, click: actions }, icon('dots')));
      line.dataset.slide = String(one);
      grab(head, name, () => ({ drop: (place) => send({ type: 'moveSlide', index: one, drop: place?.drop ?? { after: 'start' } }) }));
      places.push({ row: line, drop: { after: 'slide', index: one }, section: index });
    }
  }
  planDrawings.done();
  rows.places = places;
  planList.replaceChildren(...(places.length ? places.map((place) => place.row) : [make('p', { class: 'help' }, words.noSlide)]));
  drawCurrent();
}

/** The themes that a section can have, in place of the menu that proposed them. */
function themeMenu(event: MouseEvent, section: number, own?: string): () => void {
  const anchor = event.currentTarget as HTMLElement;
  const names: [string | undefined, string][] = [[undefined, fill(state.texts.words.inherited, nameOf(state.deck!.theme))], ...themeNames()];
  return () => menu(event, names.map(([value, name]) => [`${value === own ? '✓' : '\u2003'} ${name}`, () => send({ type: 'theme', of: 'section', section, ...(value ? { value } : {}) })]), anchor);
}

/** The row that has the focus: its slide, or its section. */
const focused = () => rows.places.findIndex(({ row }) => row.contains(document.activeElement));

/** Moves the slide or the section one row up or down. */
export function moveRow(by: -1 | 1): boolean {
  const at = focused();
  const one = rows.places[at];
  if (!one) return false;
  if (one.row.dataset.slide === undefined) {
    const after = one.section + (by > 0 ? 1 : -2);
    if (after >= -1 && after < state.deck!.plan!.sections.length) send({ type: 'moveSection', index: one.section, after });
  } else if (rows.places[at + by]) send({ type: 'moveSlide', index: Number(one.row.dataset.slide), drop: rows.places[by > 0 ? at + 1 : at - 2]?.drop ?? { after: 'start' } });
  return true;
}

export function renameRow(): boolean {
  const { row, section } = rows.places[focused()] ?? {};
  if (row) send(row.dataset.slide === undefined ? { type: 'section', index: section!, action: 'rename' } : { type: 'slide', index: Number(row.dataset.slide), action: 'rename' });
  return true;
}

export function removeRow(): boolean {
  const slide = rows.places[focused()]?.row.dataset.slide;
  if (slide !== undefined) send({ type: 'slide', index: Number(slide), action: 'remove' });
  return true;
}

/** The row of the slide shown, or of the section whose title has the cursor. */
let follows = '';
export function drawCurrent(): void {
  const { section, current } = state.selection ?? {};
  const wanted = section ? `section ${section.index}` : `slide ${current}`;
  for (const { row, drop, section: index } of rows.places) {
    const on = wanted === (row.dataset.slide === undefined ? `section ${index}` : `slide ${'index' in drop ? drop.index : ''}`);
    row.classList.toggle('current', on);
    if (on && follows !== wanted) row.scrollIntoView({ block: 'nearest' });
  }
  follows = wanted;
  if (planList.contains(document.activeElement)) planList.querySelector<HTMLElement>('.current > :is(.page, .section)')?.focus({ preventScroll: true });
}
