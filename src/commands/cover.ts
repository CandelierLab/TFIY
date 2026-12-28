// Who speaks, and with whom: the authors, the places where they work, and the logos of the title page.
import type { DrawnName } from '../core/model.ts';
import { isDisplay } from '../core/model.ts';
import { fill } from '../i18n.ts';
import { bodies, button, choice, field, isTyping, make, menu, row, text } from './dom.ts';
import { icon } from './icons.ts';
import type { Person, Place } from './messages.ts';
import { colorRow, fontRow, sizeRow } from './panels.ts';
import { grip } from './reorder.ts';
import { send, state } from './state.ts';

const cover = () => state.deck!.cover;

/** Draws a section again, unless something is being typed there. What is typed to add something stays, to go on. */
function redraw(body: HTMLElement, draw: () => HTMLElement[]): void {
  const active = document.activeElement;
  const adding = active instanceof HTMLInputElement && body.contains(active) ? active.dataset.add : undefined;
  if (isTyping(body) && !adding) return;
  const typed = adding ? (active as HTMLInputElement).value : '';
  body.replaceChildren(...draw());
  const again = adding && body.querySelector<HTMLInputElement>(`[data-add="${adding}"]`);
  if (!again) return;
  again.value = typed;
  again.focus({ preventScroll: true });
}

/** A field that adds what is typed, and waits for the next one. */
function adder(name: string, label: string, add: (value: string) => void): HTMLElement {
  const input = make('input');
  Object.assign(input, { placeholder: label, ariaLabel: label });
  input.dataset.add = name;
  input.addEventListener('change', () => {
    const value = input.value.trim();
    input.value = '';
    if (value) add(value);
  });
  return make('div', { class: 'adder' }, icon('plus'), input);
}

const image = (url: string) => {
  const one = make('img');
  one.src = url;
  one.alt = '';
  one.draggable = false;
  return one;
};
const title = (name: string) => text(name, 'group-name');
const set = (name: DrawnName, key: Extract<Parameters<typeof send>[0], { type: 'drawn' }>['key']) => (value?: string) => send({ type: 'drawn', name, key, ...(value ? { value } : {}) });

/** Where a block is, and how large. */
function placement(name: DrawnName): HTMLElement[] {
  const { words } = state.texts;
  const { at, w, size } = cover().drawn[name].attrs;
  return [
    choice(words.position, [[false, words.auto], [true, words.free]], !!at || w !== undefined, (free) => set(name, 'at')(free ? 'here' : undefined)),
    sizeRow(size, (value) => set(name, 'size')(value === 1 ? undefined : String(value))),
  ];
}

/** Without a title page, nothing shows. */
function noCover(): HTMLElement[] {
  const { words } = state.texts;
  if (cover().exists) return [];
  return [make('p', { class: 'help' }, words.noCover), button({ click: () => send({ type: 'addCover' }) }, icon('plus'), words.addCover)];
}

// ---------------------------------------------------------------- the authors

export function drawAuthors(): void {
  const { words } = state.texts;
  const body = bodies.authors;
  if (!state.deck?.plan) return body.replaceChildren();
  redraw(body, () => {
    const { people, places, drawn: { authors: { value } } } = cover();
    const written = !people.length && value && !isDisplay(value);
    return [
      ...(written
        ? [
            row(words.authors, field(words.authors, value, '', (typed) => send({ type: 'setting', name: 'authors', value: typed }))),
            button({ click: () => send({ type: 'authors', action: 'list' }) }, icon('ordered'), words.listAuthors),
            make('p', { class: 'help' }, words.listHelp),
          ]
        : []),
      ...(people.length ? [make('div', { class: 'rows' }, ...people.map((one, k) => personRow(one, k, places)))] : []),
      ...(!people.length && !value ? [make('p', { class: 'help' }, words.noAuthors)] : []),
      adder('author', words.addAuthor, (typed) => send({ type: 'authors', action: 'add', text: typed })),
      ...(people.length || places.length
        ? [
            title(words.affiliations),
            ...(places.length ? [make('div', { class: 'rows' }, ...places.map(placeRow))] : []),
            adder('place', words.addPlace, (typed) => send({ type: 'places', action: 'add', text: typed })),
          ]
        : []),
      ...(people.length || written ? [title(words.display), ...authorsLook(), ...placement('authors'), ...inks()] : []),
      ...(people.length || written ? noCover() : []),
    ];
  });

  function inks(): HTMLElement[] {
    const { font, color } = cover().drawn.authors.attrs;
    return [fontRow(font, set('authors', 'font')), colorRow(color, set('authors', 'color'))];
  }
}

/** How the authors are shown, when they are written one by one. */
export function authorsLook(): HTMLElement[] {
  const { words } = state.texts;
  const { people, places, drawn: { authors: { value, attrs } } } = cover();
  if (!people.length) return [];
  const style = isDisplay(value) ? value : 'names';
  // Four words: they need the whole width.
  const byline = choice(words.byline, (['names', 'photos', 'speaker', 'off'] as const).map((one) => [one, words.bylines[one]!]), style, set('authors', 'value'));
  byline.classList.add('tall');
  return [
    byline,
    ...(style === 'photos' || style === 'speaker' ? [choice(words.frame, [[false, words.round], [true, words.square]], !!attrs.square, (square) => set('authors', 'square')(square ? 'on' : undefined))] : []),
    ...(places.length && style !== 'off' ? [choice(words.affiliations, [['', '¹ ²'], ['short', words.short], ['off', words.noPlaces]], attrs.affiliations ?? '', set('authors', 'affiliations'))] : []),
  ];
}

function personRow(one: Person, at: number, places: Place[]): HTMLElement {
  const { words } = state.texts;
  const change = (now: Partial<Omit<Person, 'initials' | 'url'>>) => send({ type: 'authors', action: 'change', at, change: now });
  const act = (action: 'photo' | 'noPhoto' | 'remove') => () => send({ type: 'authors', action, at });
  const name = field(`${words.authors} ${at + 1}`, one.name, words.name, (typed) => (typed ? change({ name: typed }) : act('remove')()));
  name.className = 'quiet';
  const line = make(
    'div',
    { class: `person${state.selection?.author === at ? ' current' : ''}` },
    grip(fill(words.move, one.name), (to) => send({ type: 'authors', action: 'move', at, to })),
    button({ class: `photo${cover().drawn.authors.attrs.square ? ' cornered' : ''}`, label: fill(words.photoOf, one.name), click: act('photo') }, one.url ? image(one.url) : one.initials),
    name,
    button({ class: 'star', pressed: one.speaker, label: `${words.speaker} : ${one.name}`, title: words.speaker, click: () => change({ speaker: !one.speaker }) }, '★'),
    button({ class: 'dots', label: `${words.actions} : ${one.name}`, click: (event) => menu(event, [[words.choosePhoto, act('photo')], ...(one.url ? [[words.noPhoto, act('noPhoto')] as [string, () => void]] : []), [words.remove, act('remove')]]) }, icon('dots')),
    places.length > 0 &&
      make(
        'div',
        { class: 'chips' },
        ...places.map(({ key, name: full }) => {
          const on = one.labs.includes(key);
          return button({ class: 'chip', pressed: on, title: full, click: () => change({ labs: on ? one.labs.filter((lab) => lab !== key) : [...one.labs, key] }) }, key);
        }),
      ),
  );
  line.dataset.person = String(at);
  return line;
}

function placeRow({ key, name, url }: Place): HTMLElement {
  const { words } = state.texts;
  const act = (action: 'logo' | 'noLogo' | 'remove') => () => send({ type: 'places', action, key });
  const change = (now: { key?: string; name?: string }) => send({ type: 'places', action: 'change', key, change: now });
  const short = field(words.shortName, key, words.shortName, (typed) => typed && change({ key: typed }));
  short.className = 'quiet short';
  short.title = words.shortHelp;
  const full = field(words.fullName, name, words.fullName, (typed) => change({ name: typed }));
  full.className = 'quiet';
  full.title = name;
  const line = make(
    'div',
    { class: 'where' },
    button({ class: 'emblem', label: fill(words.logoOf, key), click: act('logo') }, url ? image(url) : icon('plus')),
    short,
    full,
    button({ class: 'dots', label: `${words.actions} : ${key}`, click: (event) => menu(event, [[words.chooseLogo, act('logo')], ...(url ? [[words.noLogo, act('noLogo')] as [string, () => void]] : []), [words.remove, act('remove')]]) }, icon('dots')),
  );
  line.dataset.place = key;
  return line;
}

// ---------------------------------------------------------------- the logos

/** The places that the authors name: their logos are on the title page. */
const hosts = () => cover().places.filter(({ key }) => !cover().people.length || cover().people.some((one) => one.labs.includes(key)));

export function drawLogos(): void {
  const { words } = state.texts;
  const body = bodies.logos;
  if (!state.deck?.plan) return body.replaceChildren();
  redraw(body, () => {
    const { logos, drawn } = cover();
    const here = hosts();
    const shown = drawn.hosts.value !== 'off';
    const rows = logos.map(({ name, url }, at) => {
      const line = make(
        'div',
        { class: 'where' },
        grip(fill(words.move, name), (to) => send({ type: 'logos', action: 'move', at, to })),
        make('span', { class: 'emblem' }, url ? image(url) : icon('hidden')),
        text(name, url ? 'grow' : 'grow lost'),
        button({ class: 'dots', label: `${words.remove} : ${name}`, click: () => send({ type: 'logos', action: 'remove', at }) }, icon('close')),
      );
      line.dataset.logo = name;
      return line;
    });
    return [
      title(words.hosts),
      ...(here.length
        ? [
            make('div', { class: 'tiles' }, ...here.map(({ key, url }) => button({ class: 'tile', label: fill(words.logoOf, key), click: () => send({ type: 'places', action: 'logo', key }) }, make('span', { class: 'emblem' }, url ? image(url) : icon('plus')), text(key)))),
            choice(words.onTitle, [['on', words.yes], ['off', words.no]], drawn.hosts.value, set('hosts', 'value')),
            ...(shown && here.some(({ url }) => url) ? placement('hosts') : []),
          ]
        : [make('p', { class: 'help' }, words.noHosts)]),
      title(words.otherLogos),
      ...(rows.length ? [make('div', { class: 'rows' }, ...rows)] : []),
      button({ click: () => send({ type: 'logos', action: 'add' }) }, icon('plus'), words.addLogos),
      ...(rows.length ? placement('logos') : [make('p', { class: 'help' }, words.logosHelp)]),
      ...(rows.length && shown && here.some(({ url }) => url) ? [choice(words.arrangement, [[false, words.apart], [true, words.together]], !!drawn.logos.attrs.together, (together) => set('logos', 'together')(together ? 'on' : undefined))] : []),
      ...(rows.length || here.some(({ url }) => url) ? noCover() : []),
    ];
  });
}
