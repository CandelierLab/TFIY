// The themes: the list, and everything that a theme decides.
import { fontNames, isFont } from '../core/fonts.ts';
import type { Horizontal } from '../core/model.ts';
import { allowed, bullets, valueOf, type LookKey, type LookName } from '../core/themes.ts';
import { fill } from '../i18n.ts';
import { bodies, button, choice, field, isTyping, list, make, menu, row, stepper, text } from './dom.ts';
import { Drawings } from './drawings.ts';
import { icon } from './icons.ts';
import { send, state } from './state.ts';

const small = new Drawings();
const act = (name: string, action: 'choose' | 'import' | 'duplicate' | 'rename' | 'remove' | 'use' | 'undo') => () => send({ type: 'themes', name, action });

export function drawThemes(): void {
  if (!state.themes) return;
  const { words } = state.texts;
  const { themes, chosen } = state.themes;
  const inUse = state.deck?.plan && state.deck.theme;
  const rows = themes.map(({ name, own, title, normal }) => {
    const label = words.themeNames[name] ?? name;
    const use: [string, () => void][] = state.deck?.plan && name !== inUse ? [[words.useTheme, act(name, 'use')]] : [];
    const copy: [string, () => void][] = state.deck?.plan ? [[words.duplicate, act(name, 'duplicate')]] : [];
    const actions = (event: MouseEvent) => menu(event, [...use, ...copy, ...(own ? [] : ([[words.rename, act(name, 'rename')], [words.trash, act(name, 'remove')]] as [string, () => void][]))]);
    const head = button({ class: 'page', pressed: name === chosen, click: act(name, 'choose') }, small.get('16:9', title), small.get('16:9', normal), text(label, 'grow'), name === inUse && icon('check'));
    if (name === inUse) head.title = words.usedTheme;
    head.addEventListener('contextmenu', actions);
    return make('div', { class: `line${name === chosen ? ' current' : ''}` }, head, button({ class: 'dots', label: `${words.actions} : ${label}`, click: actions }, icon('dots')));
  });
  small.done();
  drawUse();
  const add = (event: MouseEvent) => menu(event, [[fill(words.copyOf, words.themeNames[chosen] ?? chosen), act(chosen, 'duplicate')], [words.importTheme, act(chosen, 'import')]]);
  bodies.themes.replaceChildren(
    make('div', { class: 'bar' }, button({ disabled: !state.deck?.plan, click: add }, icon('plus'), words.newTheme)),
    useRow,
    make('div', { class: 'list' }, ...rows),
  );
}

const useRow = make('div', {});
/** Where the chosen theme is used: in the presentation, in the section and on the slide shown. One click more, and the section or the slide is like the rest again. */
export function drawUse(): void {
  if (!state.themes) return;
  const { words } = state.texts;
  const { chosen } = state.themes;
  const { plan, theme: general } = state.deck ?? {};
  useRow.hidden = !plan;
  if (!plan || general === undefined) return;
  const { current = 0, section: titled, theme } = state.selection ?? {};
  const index = titled?.index ?? plan.sections.findLastIndex(({ first }) => first <= current);
  const section = plan.sections[index];
  const slide = plan.slides[current]?.number ? theme : undefined;
  const use = (of: 'section' | 'slide', name: string, title: string | undefined, own: string | undefined, inherited: string) =>
    button({ pressed: (own ?? inherited) === chosen, title, click: () => (own ?? inherited) !== chosen ? send({ type: 'theme', of, ...(of === 'section' ? { section: index } : {}), ...(chosen === inherited ? {} : { value: chosen }) }) : own && send({ type: 'theme', of, ...(of === 'section' ? { section: index } : {}) }) }, name);
  const [first, second, third] = [
    button({ pressed: chosen === general, click: () => chosen !== general && act(chosen, 'use')() }, words.wholeTalk),
    section ? use('section', words.thisSection, section.title, section.theme, general) : button({ disabled: true, title: words.noSection }, words.thisSection),
    slide ? use('slide', words.thisSlide, plan.slides[current]!.title, slide.own, slide.inherited) : button({ disabled: true }, words.thisSlide),
  ];
  const line = row(words.useIn, make('div', { class: 'choice' }, first, second, third));
  line.classList.add('tall');
  useRow.replaceChildren(line);
}

/** Colors come fast while one is chosen: only the last one counts. */
const waiting = new Map<LookKey, ReturnType<typeof setTimeout>>();
function soon(key: LookKey, action: () => void): void {
  clearTimeout(waiting.get(key));
  waiting.set(key, setTimeout(action, 60));
}

export function drawLook(): void {
  if (!state.themes) return;
  const { words } = state.texts;
  const { themes, chosen, look: which, values, undo } = state.themes;
  const body = bodies.look;
  const back = button({ class: 'undo', label: words.undo, disabled: !undo, click: act(chosen, 'undo') }, icon('undo'));
  if (isTyping(body)) return body.querySelector('.undo')?.replaceWith(back);
  if (themes.find((one) => one.name === chosen)?.own) {
    if (!state.deck?.plan) return body.replaceChildren(make('p', { class: 'help' }, words.themesWithTalk));
    return body.replaceChildren(make('p', { class: 'help' }, words.ownTheme), button({ class: 'main', click: act(chosen, 'duplicate') }, words.copyTheme));
  }
  const look = values[which];
  const set = (key: LookKey) => (value: string | number) => send({ type: 'themeValue', key, value: String(value) });

  const color = (key: 'background' | 'text' | 'title' | 'accent', name: string) => {
    const input = make('input');
    input.type = 'color';
    input.value = look[key];
    input.ariaLabel = name;
    input.addEventListener('input', () => soon(key, () => set(key)(input.value)));
    return make('label', { class: 'swatch' }, input, text(name));
  };
  const font = (key: 'title-font' | 'text-font') => list(words.font, fontNames.map((name) => [name, words.fonts[name]!]), look[key], (value) => isFont(value) && set(key)(value));
  const number = (key: 'title-size' | 'text-size' | 'line-height' | 'margin' | 'spacing', name: string, by: number) => {
    const [least, most] = allowed[key] as readonly [number, number];
    const value = look[key];
    const next = (to: number) => () => set(key)(+Math.min(most, Math.max(least, to * by)).toFixed(2));
    const input = field(name, String(value), '', (typed) => {
      const wanted = valueOf(key, typed.replace(',', '.'));
      if (wanted === undefined || wanted === value) drawLook();
      else set(key)(wanted);
    });
    return stepper(name, input, { label: `${name} −`, disabled: value <= least, click: next(Math.ceil(+(value / by - 1).toFixed(4))) }, { label: `${name} +`, disabled: value >= most, click: next(Math.floor(+(value / by + 1).toFixed(4))) });
  };
  const sides = (key: 'title-align' | 'text-align') => choice<Horizontal>(words.cells, [['left', words.left, icon('alignLeft')], ['center', words.center, icon('alignCenter')], ['right', words.right, icon('alignRight')]], look[key], set(key));

  body.replaceChildren(
    make('div', { class: 'part' }, choice<LookName>(words.look, [['title', words.titles], ['normal', words.normals]], which, (one) => send({ type: 'themeLook', look: one })).lastElementChild!, back),
    text(words.colors, 'label'),
    make('div', { class: 'four' }, color('background', words.backgroundColor), color('title', words.titleColor), color('text', words.textColor), color('accent', words.accentColor)),
    choice(words.edges, [['same', words.edgeNames.same], ['darker', words.edgeNames.darker]], look.edges, set('edges')),
    text(words.inTitle, 'group-name'),
    font('title-font'),
    number('title-size', words.size, 2),
    choice(words.weight, [['normal', words.weights.normal!], ['bold', words.weights.bold!]], look['title-weight'], set('title-weight')),
    choice(words.capitals, [['normal', words.letterNames.normal], ['capitals', words.letterNames.capitals]], look['title-case'], set('title-case')),
    choice(words.relief, [['none', words.reliefNames.none], ['raised', words.reliefNames.raised]], look['title-shadow'], set('title-shadow')),
    sides('title-align'),
    text(words.inTexts, 'group-name'),
    font('text-font'),
    number('text-size', words.size, 2),
    number('line-height', words.lineHeight, 0.1),
    sides('text-align'),
    choice(words.bullet, Object.keys(bullets).map((name) => [name, words.bulletNames[name]!]), look.bullets, set('bullets')),
    text(words.placement, 'group-name'),
    choice(words.vertical, [['top', words.top, icon('alignTop')], ['middle', words.middle, icon('alignMiddle')], ['bottom', words.bottom, icon('alignBottom')]], look.vertical, set('vertical')),
    number('margin', words.margin, 8),
    number('spacing', words.spacing, 4),
  );
}
