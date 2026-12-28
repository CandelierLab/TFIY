// A theme: how the slides look when nothing else is said. One look for the titles (cover, sections), one for the other slides.
import { hex, isDark } from './colors.ts';
import { familyOf, isFont, type FontName } from './fonts.ts';
import type { Attrs, Horizontal as Side, Vertical } from './model.ts';

export const bullets = { disc: 'disc', dash: "'–\\2002'", square: "'▪\\2002'", arrow: "'▸\\2002'", none: 'none' } as const;

export interface Look {
  background: string;
  /** The background around the middle of the slide. */
  edges: 'same' | 'darker';
  text: string;
  title: string;
  /** Links. */
  accent: string;
  'title-font': FontName;
  /** Sizes and distances are in pixels of the slide, 720 high. */
  'title-size': number;
  'title-weight': 'normal' | 'bold';
  'title-case': 'normal' | 'capitals';
  'title-shadow': 'none' | 'raised';
  'title-align': Side;
  'text-font': FontName;
  'text-size': number;
  'text-align': Side;
  'line-height': number;
  bullets: keyof typeof bullets;
  vertical: 'top' | 'middle' | 'bottom';
  margin: number;
  spacing: number;
}
export type LookKey = keyof Look;
export type LookName = 'title' | 'normal';
export type Theme = Record<LookName, Look>;
export type Themes = ReadonlyMap<string, Theme>;

const sides = ['left', 'center', 'right'];
/** What each value can be: some words, or a number between two others. */
export const allowed: Record<LookKey, 'color' | 'font' | readonly string[] | readonly [least: number, most: number]> = {
  background: 'color',
  edges: ['same', 'darker'],
  text: 'color',
  title: 'color',
  accent: 'color',
  'title-font': 'font',
  'title-size': [20, 160],
  'title-weight': ['normal', 'bold'],
  'title-case': ['normal', 'capitals'],
  'title-shadow': ['none', 'raised'],
  'title-align': sides,
  'text-font': 'font',
  'text-size': [12, 80],
  'text-align': sides,
  'line-height': [0.9, 2.5],
  bullets: Object.keys(bullets),
  vertical: ['top', 'middle', 'bottom'],
  margin: [0, 240],
  spacing: [0, 120],
};
export const lookKeys = Object.keys(allowed) as LookKey[];

const make = (background: string, ink: string, accent: string, more: Partial<Look> = {}, inTitle: Partial<Look> = {}): Theme => {
  const normal: Look = {
    background, edges: 'same', text: ink, title: ink, accent,
    'title-font': 'sans', 'title-size': 52, 'title-weight': 'bold', 'title-case': 'normal', 'title-shadow': 'none', 'title-align': 'left',
    'text-font': 'sans', 'text-size': 30, 'text-align': 'left', 'line-height': 1.4, bullets: 'disc',
    vertical: 'top', margin: 64, spacing: 28,
    ...more,
  };
  return { normal, title: { ...normal, 'title-size': 76, 'title-align': 'center', 'text-size': 32, 'text-align': 'center', vertical: 'middle', spacing: 24, ...inTitle } };
};

/** The titles of League and of Solarized. */
const poster: Partial<Look> = { 'title-font': 'poster', 'title-size': 72, 'title-weight': 'normal', 'title-case': 'capitals' };

/** The one used when nothing is said. */
export const firstTheme = 'white';
/** The themes that come with TFIY. `light` and `dark` are adapted from Solarized and League, two themes of reveal.js. */
export const ownThemes: Themes = new Map([
  [firstTheme, make('#ffffff', '#1b2230', '#0b5fd9')],
  ['black', make('#000000', '#f2f4f8', '#7db3ff')],
  ['light', make('#fefbf4', '#073642', '#1a659c', { ...poster, title: '#002b36' }, { 'title-size': 132 })],
  ['dark', make('#555a5f', '#eeeeee', '#13daec', { ...poster, edges: 'darker' }, { 'title-size': 132, 'title-shadow': 'raised' })],
]);
export const plainTheme = ownThemes.get(firstTheme)!;

/** The value written, if it is allowed there. */
export function valueOf<K extends LookKey>(key: K, written: string): Look[K] | undefined {
  const rule = allowed[key];
  let value: string | number | undefined;
  if (rule === 'color') value = hex(written) && `#${hex(written)}`;
  else if (rule === 'font') value = isFont(written) ? written : undefined;
  else if (typeof rule[0] === 'number') {
    const number = Number(written);
    value = written.trim() && Number.isFinite(number) ? Math.min(Math.max(number, rule[0]), rule[1] as number) : undefined;
  } else value = (rule as readonly string[]).includes(written) ? written : undefined;
  return value as Look[K] | undefined;
}

const headings: Record<LookName, string> = { title: 'Title slides', normal: 'Normal slides' };

/** Reads a `.theme` file. What is missing, or not understood, is as in the first theme. */
export function readTheme(text: string): Theme {
  const theme: Theme = { title: { ...plainTheme.title }, normal: { ...plainTheme.normal } };
  let look: LookName | undefined;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const head = /^#\s*(title|normal)\b/i.exec(line);
    if (head) look = head[1]!.toLowerCase() as LookName;
    const [, name, value] = /^([a-z-]+)\s*:\s*(.*?)\s*$/.exec(line) ?? [];
    if (!look || !name || !lookKeys.includes(name as LookKey)) continue;
    const read = valueOf(name as LookKey, value!);
    if (read !== undefined) Object.assign(theme[look], { [name]: read });
  }
  return theme;
}

export const writeTheme = (theme: Theme): string =>
  ['% A theme of The Floor Is Yours (TFIY).', ...(['title', 'normal'] as const).flatMap((name) => ['', `# ${headings[name]}`, ...lookKeys.map((key) => `${key}: ${theme[name][key]}`)]), ''].join('\n');

/** On a background that the theme did not expect, its colors could not be read. */
export function onBackground(look: Look, background: string): Look {
  if (isDark(background) === isDark(look.background)) return look;
  const { text, title, accent } = ownThemes.get(isDark(background) ? 'black' : 'white')!.normal;
  return { ...look, background, text, title, accent, 'title-shadow': 'none' };
}

const place: Record<Side | Vertical, string> = { left: 'start', center: 'center', right: 'end', top: 'start', middle: 'safe center', bottom: 'safe end', spread: 'space-between', even: 'space-evenly' };
/** What each value changes in engine.css. */
const styles: { [K in LookKey]: (value: Look[K], look: Look) => string[] } = {
  background: (color) => [`--paper:${color}`, ...(isDark(color) ? ['--wrong:#ff9b7a'] : [])],
  edges: (way, { background }) => (way === 'darker' ? [`--shade:radial-gradient(var(--paper),color-mix(in srgb,var(--paper) ${isDark(background) ? 33 : 85}%,#000))`] : []),
  text: (color) => [`--ink:${color}`],
  title: (color) => [`--title:${color}`],
  accent: (color) => [`--accent:${color}`],
  'title-font': (font) => [`--title-font:${familyOf(font)}`, ...(font === 'poster' ? ['--title-spacing:normal'] : [])],
  'title-size': (size) => [`--title-size:${size}px`],
  'title-weight': (weight) => [`--title-weight:${weight === 'bold' ? 600 : 400}`],
  'title-case': (way) => [`--title-case:${way === 'capitals' ? 'uppercase' : 'none'}`],
  // The letters of League stand out of the slide.
  'title-shadow': (way) => (way === 'raised' ? ['--title-shadow:0 1px 0 #ccc,0 2px 0 #c9c9c9,0 3px 0 #bbb,0 4px 0 #b9b9b9,0 5px 0 #aaa,0 6px 1px #0000001a,0 0 5px #0000001a,0 1px 3px #0000004d,0 3px 5px #0003,0 5px 10px #00000040,0 20px 20px #00000026'] : []),
  'title-align': (side) => [`--title-align:${side}`],
  'text-font': (font) => [`--font:${familyOf(font)}`],
  'text-size': (size) => [`--size:${size}px`],
  'text-align': (side) => [`--align:${side}`, `--place:${place[side]}`, `--list:${side === 'left' ? 'stretch' : place[side]}`],
  'line-height': (height) => [`--line:${height}`],
  bullets: (sign) => [`--bullet:${bullets[sign]}`],
  vertical: (where) => [`--vertical:${place[where]}`, `--above:${where === 'top' ? 0 : 1}`, `--below:${where === 'bottom' ? 0 : where === 'top' ? 1 : 1.4}`],
  margin: (size) => [`--margin:${size}px`],
  spacing: (size) => [`--spacing:${size}px`],
};

/** Where a container puts its content. Its parts do the same, except for the room between things. */
export const boxOf = ({ vertical, horizontal, spacing }: Attrs): string =>
  [
    vertical && `--stack:${place[vertical]}`,
    horizontal && `text-align:${horizontal};--side:${place[horizontal]};--place:${place[horizontal]};--list:${horizontal === 'left' ? 'stretch' : place[horizontal]}`,
    spacing !== undefined && `gap:${spacing}px`,
  ].filter(Boolean).join(';');

/** On the title page and on the title of a section, all of it is placed together, and the title too. */
export function placedBy(look: Look, { vertical, horizontal, spacing, margin }: Attrs): Look {
  return {
    ...look,
    ...(vertical ? { vertical: vertical === 'top' || vertical === 'bottom' ? vertical : 'middle' } : {}),
    ...(horizontal ? { 'title-align': horizontal, 'text-align': horizontal } : {}),
    ...(spacing === undefined ? {} : { spacing }),
    ...(margin ? { margin: margin[0] } : {}),
  };
}

/** Only what differs from the first theme, that engine.css draws. */
export const styleOf = (look: Look, name: LookName): string =>
  lookKeys.flatMap((key) => (look[key] === plainTheme[name][key] ? [] : (styles[key] as (value: Look[LookKey], look: Look) => string[])(look[key], look))).join(';');

/** What a theme cannot be called: its name is written in the text, and is the one of its file. */
export const isThemeName = (name: string): boolean => /^[^\s"'{},%\\/:*?<>|\u0000-\u001f.][^"{},%\\/:*?<>|\u0000-\u001f]*$/.test(name) && !/[. ]$/.test(name);
