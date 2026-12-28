// The panel of commands, in the side bar. Each command writes in the text: nothing is kept here.
import { drawAuthors, drawLogos } from './cover.ts';
import { bodies, button, make } from './dom.ts';
import { icon } from './icons.ts';
import { useKeys } from './keys.ts';
import { drawLibrary, drawPicks, drawTalks, libraryList, say } from './library.ts';
import type { Cover, Plan, ToCommands } from './messages.ts';
import { isDisplay } from '../core/model.ts';
import { drawInsert, drawNumbers, drawSettings, drawProperties, drawSlide, numbersNow } from './panels.ts';
import { drawRecurring } from './recurring.ts';
import { follow } from './reorder.ts';
import { always, arrived, drawings, keep, kept, names, send, state, tabs, type SectionName, type TabName } from './state.ts';
import { drawCurrent, drawStructure } from './structure.ts';
import { drawLook, drawThemes, drawUse } from './themes.ts';

// ---------------------------------------------------------------- tabs and sections

const tabNames = Object.keys(tabs) as TabName[];
const bar = make('div', { class: 'tabs' });
bar.role = 'tablist';
const tabButtons = tabNames.map((name) => {
  const one = button({ class: 'tab', click: () => openTab(name) });
  one.role = 'tab';
  return one;
});
bar.append(...tabButtons);

const heads = Object.fromEntries(
  names.map((name) => {
    const title = make('span', { class: 'name' });
    const detail = make('span', { class: 'detail' });
    const head = button({ class: 'head', click: () => toggle(name) }, icon('right'), make('i', { class: `mark-${name}` }), title, detail);
    return [name, { head, title, detail }];
  }),
) as unknown as Record<SectionName, { head: HTMLButtonElement; title: HTMLElement; detail: HTMLElement }>;
document.body.append(bar, ...names.flatMap((name) => [heads[name].head, bodies[name]]));

const needsPresentation = (tab: TabName) => !(tabs[tab] as readonly SectionName[]).some((name) => always.includes(name));
/** Without a presentation, there are only the library and the themes. */
function currentTab(): TabName {
  const tab = kept.tab && kept.tab in tabs ? kept.tab : 'presentation';
  return !state.deck?.plan && needsPresentation(tab) ? 'file' : tab;
}
/** The settings are changed once: at first, the structure is what counts. */
const isOpen = (name: SectionName): boolean => (state.deck?.plan ? kept.open[name] ?? !['settings', 'authors', 'logos', 'numbers'].includes(name) : always.includes(name));

function openTab(name: TabName): void {
  kept.tab = name;
  keep();
  send({ type: 'tab', themes: name === 'themes' });
  drawSections();
}

function toggle(name: SectionName): void {
  if (!state.deck?.plan) return;
  kept.open[name] = !isOpen(name);
  keep();
  drawSections();
}

function drawSections(): void {
  const { words, kinds } = state.texts;
  const { plan } = state.deck ?? {};
  const now = currentTab();
  tabButtons.forEach((one, k) => {
    one.textContent = words[`${tabNames[k]!}Tab`];
    one.ariaSelected = String(tabNames[k] === now);
    one.disabled = !plan && needsPresentation(tabNames[k]!);
  });
  const here = plan?.slides[state.selection?.current ?? 0];
  for (const name of names) {
    const { head, title, detail } = heads[name];
    const here = (tabs[now] as readonly SectionName[]).includes(name);
    head.hidden = !here;
    head.ariaExpanded = String(isOpen(name));
    head.disabled = !plan && !always.includes(name);
    bodies[name].hidden = !here || !isOpen(name);
    title.textContent = words[name];
    detail.textContent = detailOf(name);
  }

  function detailOf(name: SectionName): string {
    if (name === 'look' || (name === 'recurring' && plan)) return state.themes ? words.themeNames[state.themes.chosen] ?? state.themes.chosen : '';
    if (name === 'settings') return state.deck?.title ?? '';
    if (name === 'numbers') return state.deck?.plan ? numbersNow() : '';
    if (name === 'authors') return state.deck?.plan ? authorsNow(state.deck.cover) : '';
    if (name === 'logos') return String(state.deck?.cover.logos.length || '');
    if (name === 'slide' && here) return here.number ? `${here.number} · ${here.title}` : words.recurring;
    return name === 'properties' && plan && state.selection ? (state.selection.name ?? kinds[state.selection.kind]) : '';
  }
}

/** The speaker, and how many others. */
function authorsNow({ people, drawn }: Cover): string {
  if (!people.length) return isDisplay(drawn.authors.value) ? '' : drawn.authors.value.replace(/[*`]/g, '');
  const first = people.find((one) => one.speaker) ?? people[0]!;
  return people.length > 1 ? `${first.name} + ${people.length - 1}` : first.name;
}

// ---------------------------------------------------------------- messages

/** Keeps the focus on the same button when a section is drawn again. */
function draw(...actions: (() => void)[]): void {
  const active = document.activeElement as HTMLElement | null;
  const holder = active?.closest<HTMLElement>('.panel');
  const parts = 'button, input, select';
  const at = holder && active ? [...holder.querySelectorAll(parts)].indexOf(active) : -1;
  actions.forEach((action) => action());
  follow();
  if (at >= 0 && !active!.isConnected && !document.activeElement?.closest('.panel')) holder!.querySelectorAll<HTMLElement>(parts)[at]?.focus({ preventScroll: true });
}

addEventListener('message', ({ data }: MessageEvent<ToCommands>) => {
  if (data.type === 'words') {
    state.texts = data;
    if (state.library.folder || state.deck) draw(drawSections, drawThemes, drawLook, drawLibrary, drawSettings, drawAuthors, drawLogos, drawNumbers, drawStructure, drawRecurring, drawSlide, drawInsert, drawProperties);
    return;
  }
  if (!state.texts) return;
  switch (data.type) {
    case 'library': {
      const same = state.library.folder === data.folder && libraryList.isConnected;
      state.library = data;
      if (state.talk && !data.talks.some((one) => one.id === state.talk!.id)) state.talk = undefined;
      // What is being typed above the list stays.
      return draw(drawSections, same ? drawTalks : drawLibrary);
    }
    case 'talk':
      state.talk = data;
      remember(data.plan);
      return draw(drawTalks);
    case 'deck':
      state.deck = data;
      if (data.plan) remember(data.plan);
      else state.selection = undefined;
      if (arrived()) kept.tab = 'presentation';
      return draw(drawSections, drawThemes, drawLook, drawSettings, drawAuthors, drawLogos, drawNumbers, drawStructure, drawRecurring, drawSlide, drawInsert, drawProperties, drawPicks);
    case 'selection':
      state.selection = data;
      return draw(drawSections, drawUse, drawCurrent, drawAuthors, drawNumbers, drawRecurring, drawSlide, drawInsert, drawProperties, drawPicks);
    case 'themes':
      state.themes = data;
      return draw(drawSections, drawThemes, drawLook, drawRecurring);
    case 'say':
      return draw(() => say(data.text));
  }
});

function remember({ drawings: news }: Plan): void {
  for (const [key, html] of Object.entries(news)) drawings.set(Number(key), html);
  const used = new Set([state.deck?.plan, state.talk?.plan].flatMap((plan) => plan?.slides.map((slide) => slide.html) ?? []));
  for (const key of drawings.keys()) if (!used.has(key)) drawings.delete(key);
}

useKeys();
send({ type: 'ready' });
