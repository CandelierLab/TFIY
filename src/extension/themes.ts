// The themes of the user: one file each, in the folder of the presentation that uses them. A copied folder is complete.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parse } from '../core/parse.ts';
import type { FindMedia } from '../core/html.ts';
import { render } from '../core/render.ts';
import { isThemeName, ownThemes, readTheme, valueOf, writeTheme, type LookKey, type LookName, type Theme, type Themes } from '../core/themes.ts';
import type { Words } from '../i18n.ts';

const end = '.theme';
/** Next to the presentation. In a `themes` folder too: that is where they were at first. */
const places = ['themes', ''];

const filesIn = (folder: string): string[] => {
  try {
    return fs.readdirSync(folder).filter((file) => file.endsWith(end));
  } catch {
    return [];
  }
};

/** The file of a theme of a presentation, if there is one. */
export const themeFile = (folder: string, name: string): string | undefined => places.map((place) => path.join(folder, place, name + end)).findLast((file) => fs.existsSync(file));

/** The themes of a presentation. */
export function readThemes(folder: string): Map<string, Theme> {
  const names = new Set(places.flatMap((place) => filesIn(path.join(folder, place))).map((file) => file.slice(0, -end.length)));
  const mine = [...names].filter((name) => isThemeName(name) && !ownThemes.has(name)).sort((a, b) => a.localeCompare(b));
  return new Map(mine.map((name) => [name, readTheme(fs.readFileSync(themeFile(folder, name)!, 'utf8'))]));
}

/** `name`, or `name 2`… when the presentation has one. */
export function freeTheme(folder: string, name: string): string {
  let free = name;
  for (let k = 2; ownThemes.has(free) || themeFile(folder, free); k++) free = `${name} ${k}`;
  return free;
}

/** Gives a presentation a theme of another one. Returns its name there: another one when a different theme has this name. */
export function bringTheme(name: string, from: string, to: string): { name: string; copied: boolean } {
  const file = themeFile(from, name);
  if (!file || ownThemes.has(name)) return { name, copied: false };
  const text = writeTheme(readTheme(fs.readFileSync(file, 'utf8')));
  // It may have come before, under another name.
  const same = [...readThemes(to)].filter(([, theme]) => writeTheme(theme) === text).map(([one]) => one);
  const known = same.find((one) => one === name) ?? same.find((one) => one.startsWith(`${name} `));
  if (known) return { name: known, copied: false };
  const free = freeTheme(to, name);
  fs.writeFileSync(path.join(to, free + end), text);
  return { name: free, copied: true };
}

export class ThemeStore {
  /** The folder of the current presentation. */
  readonly #here: () => string;
  readonly #known = new Map<string, Map<string, Theme>>();
  /** What the themes were before each change, by file. */
  readonly #before = new Map<string, { theme: Theme; key: string; time: number }[]>();

  constructor(here: () => string) {
    this.#here = here;
  }

  /** The files are read again when they are needed. */
  forget(folder?: string): void {
    if (folder === undefined) this.#known.clear();
    else this.#known.delete(folder);
  }

  /** The files are not as they were read. */
  isStale(folder: string): boolean {
    const write = (all: Themes) => [...all].map(([name, theme]) => name + writeTheme(theme)).join();
    return write(readThemes(folder)) !== write(this.#in(folder));
  }

  #in(folder: string): Map<string, Theme> {
    if (!folder) return new Map();
    let known = this.#known.get(folder);
    if (!known) this.#known.set(folder, (known = readThemes(folder)));
    return known;
  }

  /** Those of the current presentation: they can be changed. */
  get mine(): Themes {
    return this.#in(this.#here());
  }

  /** All the themes that a presentation can use. */
  of(folder = this.#here()): Themes {
    return new Map([...ownThemes, ...this.#in(folder)]);
  }

  fileOf(name: string): string {
    return themeFile(this.#here(), name) ?? path.join(this.#here(), name + end);
  }

  isTaken(name: string): boolean {
    return ownThemes.has(name) || fs.existsSync(this.fileOf(name));
  }

  freeName(name: string): string {
    return freeTheme(this.#here(), name);
  }

  write(name: string, theme: Theme): void {
    fs.writeFileSync(this.fileOf(name), writeTheme(theme));
    this.forget();
  }

  set(name: string, look: LookName, key: LookKey, written: string): void {
    const theme = this.mine.get(name);
    const value = valueOf(key, written);
    if (!theme || value === undefined || theme[look][key] === value) return;
    const file = this.fileOf(name);
    const before = this.#before.get(file) ?? [];
    const last = before.at(-1);
    const id = `${look} ${key}`;
    // Choosing a color goes through many others: one step to undo.
    if (last?.key === id && Date.now() - last.time < 1500) last.time = Date.now();
    else before.push({ theme, key: id, time: Date.now() });
    this.#before.set(file, before.slice(-100));
    this.write(name, { ...theme, [look]: { ...theme[look], [key]: value } });
  }

  canUndo(name: string): boolean {
    return !!this.#before.get(this.fileOf(name))?.length;
  }

  undo(name: string): void {
    const last = this.#before.get(this.fileOf(name))?.pop();
    if (last) this.write(name, last.theme);
  }

  rename(old: string, name: string): void {
    const from = this.fileOf(old);
    const to = path.join(path.dirname(from), name + end);
    fs.renameSync(from, to);
    const before = this.#before.get(from);
    if (before) this.#before.set(to, before);
    this.#before.delete(from);
    this.forget();
  }
}

/** What a theme looks like: a title, and an ordinary slide, with its recurring elements behind them. The settings are those of the numbers. */
export function samples(theme: Theme, { cover: [title, authors, event], page }: Words['sample'], elements: string[] = [], settings: string[] = [], find: FindMedia = () => ({ url: undefined, issue: 'file-missing' })): Record<LookName, string> {
  const [name, text, link, point, detail, equation] = page;
  const behind = elements.length ? ['## {recurring}', ...elements, ''] : [];
  const lines = [`title: ${title}`, `authors: ${authors}`, `event: ${event}`, 'theme: this', ...settings, '', ...behind, `## ${title} {cover}`, '', `## ${name}`, '', text, link, '', `- ${point}`, `  - ${detail}`, `- ${equation}`];
  const { slides } = render(parse(lines.join('\n'), new Map([['this', theme]])), find);
  const [cover, normal] = slides.slice(-2);
  return { title: cover!, normal: normal! };
}
