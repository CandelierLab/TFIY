// The folder of presentations: what is in it, and copies from one presentation to another.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { extract, settingsOf, tokens } from '../core/edit.ts';
import { plain } from '../core/inline.ts';
import { isRecurring, logosOf, pictureFile, videoFile, type Portrait } from '../core/model.ts';
import { cite, keysOf, linesOf, parse, picture } from '../core/parse.ts';
import type { Themes } from '../core/themes.ts';
import { MediaFolder } from './media.ts';
import { bringTheme, readThemes } from './themes.ts';

/** A presentation of the library. */
export interface Talk {
  /** Path of its source: its identity too. */
  file: string;
  folder: string;
  name: string;
  slides: number;
}

const counts = new Map<string, { time: number; slides: number }>();

/** The presentations in the subfolders of `root`, the last modified first. */
export function listTalks(root: string): Talk[] {
  const talks: (Talk & { time: number })[] = [];
  for (const entry of read(root)) {
    const folder = path.join(root, entry);
    const files = entry.startsWith('.') ? [] : read(folder).filter((file) => /\.slides$/i.test(file));
    for (const file of files) {
      const source = path.join(folder, file);
      try {
        const time = fs.statSync(source).mtimeMs;
        let known = counts.get(source);
        if (known?.time !== time) counts.set(source, (known = { time, slides: parse(fs.readFileSync(source, 'utf8')).slides.filter((slide) => !isRecurring(slide)).length }));
        talks.push({ file: source, folder, name: files.length > 1 ? `${entry} / ${stem(file)}` : entry, slides: known.slides, time });
      } catch {
        // Not a readable file.
      }
    }
  }
  return talks.sort((a, b) => b.time - a.time || a.name.localeCompare(b.name)).map(({ time, ...talk }) => talk);
}

const read = (folder: string): string[] => {
  try {
    return fs.readdirSync(folder);
  } catch {
    return [];
  }
};
const stem = (file: string): string => path.basename(file, path.extname(file));

/** What prevents a folder from having this name. */
export function nameProblem(root: string, name: string): 'empty' | 'characters' | 'taken' | undefined {
  if (!name.trim()) return 'empty';
  if (/[\\/:*?"<>|\u0000-\u001f]|^\.|[. ]$|^\s|^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) return 'characters';
  return fs.existsSync(path.join(root, name)) ? 'taken' : undefined;
}

/** `name`, or `name 2`… when it is taken. */
export function freeName(root: string, name: string): string {
  let free = name;
  for (let k = 2; fs.existsSync(path.join(root, free)); k++) free = `${name} ${k}`;
  return free;
}

/** Creates a presentation with these settings, or those of another one, with its logos, its authors and its themes. Returns its source. */
export async function createTalk(root: string, name: string, like: ReturnType<typeof readTalk> | [name: string, value: string][] = []): Promise<string> {
  const settings = (Array.isArray(like) ? like : settingsOf(like.lines).filter(([key]) => key !== 'title')).map(([key, value]) => `${key}: ${value}`);
  let recurring: string[] = [];
  const folder = path.join(root, name);
  fs.mkdirSync(folder);
  fs.mkdirSync(path.join(folder, 'media'));
  if (!Array.isArray(like)) {
    const { deck, lines, media: from } = like;
    const to = new MediaFolder(folder);
    const portraits = [...deck.people.map(({ name }) => from.portrait(plain(name), 'authors')), ...deck.labs.map(({ key }) => from.portrait(key, 'logos'))].filter((file) => file !== undefined);
    for (const [place, name] of [...logosOf(deck).map((logo) => [from.locate(logo), logo] as const), ...portraits.map((file) => [file, file] as const)]) {
      if (place) await add(path.join(from.folder, place), to, place, name);
    }
    const holders = deck.slides.flatMap((slide, k) => (isRecurring(slide) ? [k] : []));
    if (holders.length) recurring = [...(await bring(extract(lines, deck, [], holders), from, to)).lines, ''];
    for (const theme of readThemes(from.folder).keys()) bringTheme(theme, from.folder, folder);
  }
  const file = path.join(folder, `${name}.slides`);
  fs.writeFileSync(file, [`title: ${name}`, ...settings, '', ...recurring, `## ${name} {cover}`, ''].join('\n'));
  return file;
}

/** Copies the whole folder. Returns the new source. */
export async function duplicateTalk(talk: Talk, name: string): Promise<string> {
  const folder = path.join(path.dirname(talk.folder), name);
  // The folder itself can be a link: its content is what has to be copied.
  await fs.promises.cp(await fs.promises.realpath(talk.folder), folder, { recursive: true, errorOnExist: true, force: false, mode: fs.constants.COPYFILE_FICLONE });
  for (const [from, to] of renamed(talk, name)) await fs.promises.rename(path.join(folder, from), path.join(folder, to));
  return path.join(folder, renamed(talk, name).find(([from]) => from === path.basename(talk.file))?.[1] ?? path.basename(talk.file));
}

/** Files named after their folder: they follow its name. */
export function renamed(talk: Talk, name: string): [from: string, to: string][] {
  const old = path.basename(talk.folder);
  return ['.slides', '.html'].map((end): [string, string] => [old + end, name + end]).filter(([from]) => fs.existsSync(path.join(talk.folder, from)));
}

/** `bg=film.mp4`, after the title of a slide. */
const background = /(?<=^##.*\{[^{}]*\bbg=)(?:"([^"]*)"|([^\s{}"]+))/g;
/** `theme=Lab`, after the title of a section or of a slide. */
const itsTheme = /(?<=^#.*\{[^{}]*\b)theme=(?:"([^"]*)"|([^\s{}"]+))/g;
const source = /(\bsrc\s*=\s*)(["'])([^"']+)\2/gi;

/** The files named in some lines of a presentation. */
function namesIn(lines: string[]): Set<string> {
  const names = new Set<string>();
  for (const line of lines) {
    for (const match of line.matchAll(picture)) names.add(match[2]!.trim());
    for (const match of line.matchAll(source)) names.add(match[3]!);
    for (const match of line.matchAll(background)) names.add(match[1] ?? match[2]!);
  }
  return names;
}

/** Copies the media and the themes that these lines need. A file already there is kept; if another one has its name, the copy is renamed. `themes`: those copied, with their name there. */
export async function bring(lines: string[], from: MediaFolder, to: MediaFolder): Promise<{ lines: string[]; copied: number; themes: [old: string, name: string][] }> {
  if (path.resolve(from.folder) === path.resolve(to.folder)) return { lines, copied: 0, themes: [] };
  const names = new Map<string, string>();
  const themes = new Map<string, ReturnType<typeof bringTheme>>();
  let copied = 0;
  from.forget();
  to.forget();
  for (const name of namesIn(lines)) {
    const file = from.locate(name);
    if (!file) continue;
    const added = await add(path.join(from.folder, file), to, file, name);
    if (added.copied) copied++;
    if (added.name !== name) names.set(name, added.name);
  }
  await bringWorks(lines, from, to);
  for (const line of lines) {
    for (const [, quoted, plain] of line.matchAll(itsTheme)) {
      const name = quoted ?? plain!;
      if (!themes.has(name)) themes.set(name, bringTheme(name, from.folder, to.folder));
    }
  }
  const rename = (line: string) =>
    line
      .replace(picture, (all, _alt, name: string) => (names.has(name.trim()) ? all.replace(`](${name})`, () => `](${names.get(name.trim())})`) : all))
      .replace(source, (all, before: string, quote: string, name: string) => (names.has(name) ? before + quote + names.get(name) + quote : all))
      .replace(background, (all, quoted: string | undefined, plain: string) => (names.has(quoted ?? plain) ? all.replace(quoted ?? plain, () => names.get(quoted ?? plain)!) : all))
      .replace(itsTheme, (all, quoted: string | undefined, plain: string) => {
        const { name } = themes.get(quoted ?? plain)!;
        return name === (quoted ?? plain) ? all : tokens.theme(name);
      });
  const isRenamed = names.size || [...themes].some(([old, { name }]) => name !== old);
  return { lines: isRenamed ? lines.map(rename) : lines, copied, themes: [...themes].flatMap(([old, { name, copied: isNew }]) => (isNew ? [[old, name]] : [])) };
}

/** Copies the works cited in these lines that the other presentation does not have. */
async function bringWorks(lines: string[], from: MediaFolder, to: MediaFolder): Promise<void> {
  const keys = lines.flatMap((line) => {
    const bottom = cite.exec(line);
    return bottom ? keysOf(bottom[1]!) : [...line.matchAll(/\[(@[^\]\s]+(?:\s*[;,]\s*@[^\]\s]+)*)\]/g)].flatMap((match) => keysOf(match[1]!));
  });
  const [mine, theirs] = [from.bibliography(), to.bibliography()];
  const news = [...new Set(keys)].filter((key) => mine.has(key) && !theirs.has(key)).map((key) => mine.get(key)!.raw);
  if (!news.length) return;
  const file = path.join(to.folder, to.bibFiles()[0] ?? 'biblio.bib');
  const end = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  await fs.promises.appendFile(file, `${end && !end.endsWith('\n') ? '\n' : ''}${end ? '\n' : ''}${news.join('\n\n')}\n`);
  to.forget();
}

/** Adds a file to a presentation, at this place if it is free. Returns the name that designates it in the text. */
export async function add(file: string, to: MediaFolder, place: string, name: string): Promise<{ name: string; copied: boolean }> {
  const end = path.posix.extname(place);
  for (let k = 1; ; k++) {
    const numbered = (one: string) => (k === 1 ? one : `${one.slice(0, one.length - end.length)}-${k}${end}`);
    const known = to.locate(numbered(name));
    if (known) {
      if (await same(file, path.join(to.folder, known))) return { name: numbered(name), copied: false };
      continue;
    }
    const target = path.join(to.folder, numbered(place));
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.copyFile(file, target, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
    to.forget();
    return { name: numbered(name), copied: true };
  }
}

export const isMedia = (file: string): boolean => pictureFile.test(file) || videoFile.test(file);

/** A file of the computer, or only its content. */
export type Given = string | { name: string; data: ArrayBuffer };

/** Copies the files that are not in the media folder yet, there or in this folder of it. Returns the names to write in the text. */
export async function bringFiles(files: Given[], to: MediaFolder, place = 'media'): Promise<string[]> {
  const inside = path.join(to.folder, 'media') + path.sep;
  const names: string[] = [];
  for (const file of files) {
    if (typeof file !== 'string') {
      names.push(...(await written(file, (one) => bringFiles([one], to, place))));
      continue;
    }
    const name = path.basename(file);
    if (file.startsWith(inside)) names.push(to.nameOf(path.relative(to.folder, file).split(path.sep).join('/')));
    else names.push((await add(file, to, `${place}/${name}`, name)).name);
  }
  return names;
}

/** What is only a content becomes a file, for a moment. */
async function written<T>(file: Given, use: (file: string) => Promise<T>): Promise<T> {
  if (typeof file === 'string') return use(file);
  const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tfiy-'));
  try {
    const one = path.join(folder, path.basename(file.name));
    await fs.promises.writeFile(one, new Uint8Array(file.data));
    return await use(one);
  } finally {
    await fs.promises.rm(folder, { recursive: true });
  }
}

/** Makes a picture the one of an author or of a place: a copy, named after it. The old one is for `discard`. */
export async function setPortrait(file: Given, to: MediaFolder, kind: Portrait, name: string, discard: (file: string) => PromiseLike<unknown>): Promise<void> {
  await written(file, async (from) => {
    const folder = path.join(to.folder, 'media', kind);
    const old = portraitOf(to, kind, name);
    // It is this one already.
    if (old && path.relative(old, from) === '') return;
    if (old) await discard(old);
    await fs.promises.mkdir(folder, { recursive: true });
    await fs.promises.copyFile(from, path.join(folder, `${name.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().replace(/^\.+/, '')}${path.extname(from).toLowerCase()}`), fs.constants.COPYFILE_FICLONE);
    to.forget();
  });
}

/** The picture in the folder of the authors, or of the logos. Those of other folders were put there by hand: they stay. */
export function portraitOf(media: MediaFolder, kind: Portrait, name: string): string | undefined {
  const file = media.portrait(name, kind);
  return file?.startsWith(`media/${kind}/`) ? path.join(media.folder, file) : undefined;
}

/** After another name was given, the picture goes on: a copy, since the change can be undone. */
export async function followName(media: MediaFolder, kind: Portrait, old: string, name: string): Promise<void> {
  const file = media.portrait(old, kind);
  if (file && !media.portrait(name, kind)) await setPortrait(path.join(media.folder, file), media, kind, name, async () => {});
}

async function same(a: string, b: string): Promise<boolean> {
  if (fs.statSync(a).size !== fs.statSync(b).size) return false;
  const hash = async (file: string) => {
    const sum = createHash('sha256');
    await pipeline(fs.createReadStream(file), sum);
    return sum.digest('hex');
  };
  const [one, two] = await Promise.all([hash(a), hash(b)]);
  return one === two;
}

/** Reads a presentation that may not be open. */
export function readTalk(talk: Talk, text = fs.readFileSync(talk.file, 'utf8'), themes?: Themes) {
  return { talk, lines: linesOf(text), deck: parse(text, themes), media: new MediaFolder(talk.folder) };
}
