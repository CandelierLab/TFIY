import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseBib, type Bibliography, type Reference } from '../core/bib.ts';
import { pictureFile, videoFile, type Portrait } from '../core/model.ts';
import type { FindMedia } from '../core/html.ts';
import { readVideo } from './mp4.ts';

/** Finds the files named in a presentation: anywhere in its media folder, or by their path. */
export class MediaFolder {
  readonly folder: string;
  /** Paths relative to the presentation, with /. Read on first use. */
  #files: string[] | undefined;
  #bib: Map<string, Reference> | undefined;

  constructor(folder: string) {
    this.folder = folder;
  }

  forget(): void {
    this.#files = undefined;
    this.#bib = undefined;
  }

  /** `url` makes the address of a file, given its path relative to the presentation. */
  finder(url: (file: string) => string): FindMedia {
    return (written, portrait) => {
      const name = portrait ? this.portrait(written, portrait) : written;
      if (name === undefined) return { issue: 'file-missing' };
      if (/^https?:/i.test(name)) return { url: name, issue: 'file-online' };
      if (isOutside(name)) return { issue: 'file-outside' };
      const found = this.#named(name);
      const file = found[0];
      if (!file) return { issue: 'file-missing' };
      const video = videoFile.test(file) ? readVideo(path.join(this.folder, file)) : undefined;
      const ratio = /\.svg$/i.test(file) ? svgRatio(path.join(this.folder, file)) : video?.ratio;
      return {
        url: url(file),
        ...(ratio ? { ratio } : {}),
        ...(/\.svg$/i.test(file) ? { layers: () => this.layers(name).names } : {}),
        ...(video && !video.safe ? { issue: 'codec' as const } : {}),
        ...(found.length > 1 && file !== normal(name) ? { issue: 'file-twice' as const } : {}),
      };
    };
  }

  /** The picture of an author or of a place: any one named after it, wherever it is. First, exactly that name, and in its folder. */
  portrait(name: string, kind: Portrait): string | undefined {
    const wanted = letters(name);
    if (!wanted) return undefined;
    const rank = (file: string) => (stem(file).normalize() === name.normalize() ? 0 : 2) + (file.startsWith(`media/${kind}/`) ? 0 : 1);
    return this.files()
      .filter((file) => pictureFile.test(file) && letters(stem(file)) === wanted)
      .sort((a, b) => rank(a) - rank(b))[0];
  }

  /** Path of the file named in the source, relative to the presentation. */
  locate(name: string): string | undefined {
    return /^https?:/i.test(name) || isOutside(name) ? undefined : this.#named(name)[0];
  }

  read(name: string): string {
    const file = this.locate(name);
    return file ? fs.readFileSync(path.join(this.folder, file), 'utf8') : '';
  }

  /** What can be shown or hidden in an SVG: everything with a name, and the layers to propose. */
  layers(name: string): Layers {
    const file = path.join(this.folder, this.locate(name) ?? '');
    const time = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    let known = layers.get(file);
    if (known?.time !== time) layers.set(file, (known = { time, ...layersIn(this.read(name)) }));
    return known;
  }

  /** The works of all the .bib files next to the presentation. */
  bibliography(): Bibliography {
    if (this.#bib) return this.#bib;
    this.#bib = new Map();
    for (const file of this.bibFiles()) for (const [key, one] of readBib(path.join(this.folder, file))) if (!this.#bib.has(key)) this.#bib.set(key, one);
    return this.#bib;
  }

  bibFiles(): string[] {
    try {
      return fs.readdirSync(this.folder).filter((file) => /\.bib$/i.test(file)).sort();
    } catch {
      return [];
    }
  }

  /** The shortest name that designates a file of the media folder. */
  nameOf(file: string): string {
    const name = path.posix.basename(file);
    return this.#named(name).length > 1 ? file.replace(/^media\//, '') : name;
  }

  /** The files with this name, the best one first. */
  #named(name: string): string[] {
    const wanted = normal(name);
    const found = this.files().filter((file) => file === wanted || file.endsWith('/' + wanted));
    if (found.includes(wanted)) return [wanted, ...found.filter((file) => file !== wanted)];
    return !found.length && name && this.#isFile(wanted) ? [wanted] : found;
  }

  files(): string[] {
    if (this.#files) return this.#files;
    const media = path.join(this.folder, 'media');
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(media, { recursive: true, withFileTypes: true });
    } catch {
      // No media folder yet.
    }
    this.#files = entries
      .filter((entry) => !entry.isDirectory())
      .map((entry) => path.relative(this.folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
      .sort();
    return this.#files;
  }

  #isFile(file: string): boolean {
    return fs.statSync(path.join(this.folder, file), { throwIfNoEntry: false })?.isFile() ?? false;
  }
}

const bibs = new Map<string, { time: number; works: Map<string, Reference> }>();
function readBib(file: string): Map<string, Reference> {
  const time = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  let known = bibs.get(file);
  if (known?.time !== time) bibs.set(file, (known = { time, works: parseBib(fs.readFileSync(file, 'utf8')) }));
  return known.works;
}

interface Layers {
  names: string[];
  proposed: string[];
}
const layers = new Map<string, Layers & { time: number }>();

function layersIn(svg: string): Layers {
  const names = new Set<string>();
  const [real, labels, ids]: string[][] = [[], [], []];
  for (const [tag] of svg.matchAll(/<[a-z][\w:-]*\s(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    const read = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)?.slice(1).find((one) => one !== undefined);
    const [label, id] = [read('inkscape:label'), read('id')].map((one) => one?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&quot;/g, '"'));
    if (label) names.add(label);
    if (id) names.add(id);
    if (label && read('inkscape:groupmode') === 'layer') real!.push(label);
    else if (label) labels!.push(label);
    else if (id && tag.startsWith('<g')) ids!.push(id);
  }
  const best = [real!, labels!, ids!].find((one) => one.length) ?? [];
  return { names: [...names], proposed: [...new Set(best)].slice(0, 60) };
}

const stem = (file: string): string => path.posix.basename(file, path.posix.extname(file));
/** `camille-durand` and `Camille Durand` are the same name, with or without accents. */
const letters = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();

const normal = (name: string): string => path.posix.normalize(name.replace(/\\/g, '/'));
const isOutside = (name: string): boolean => path.isAbsolute(name) || normal(name).startsWith('../');

/** Address of a media file in the generated page. */
export const relativeUrl = (file: string): string => file.split('/').map(encodeURIComponent).join('/');

/** Width / height of an SVG: browsers disagree when it does not give both. */
function svgRatio(file: string): number | undefined {
  let tag: string | undefined;
  try {
    const descriptor = fs.openSync(file, 'r');
    const buffer = Buffer.alloc(65536);
    const length = fs.readSync(descriptor, buffer);
    fs.closeSync(descriptor);
    tag = /<svg\b(?:"[^"]*"|'[^']*'|[^>"'])*>/.exec(buffer.toString('utf8', 0, length))?.[0];
  } catch {
    return undefined;
  }
  const read = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag ?? '')?.[1];
  const [w, h] = [read('width'), read('height')];
  const box = read('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const ratio = w && h && !/%/.test(w + h) ? parseFloat(w) / parseFloat(h) : box && box[2]! / box[3]!;
  return ratio && Number.isFinite(ratio) && ratio > 0 ? +ratio.toFixed(5) : undefined;
}
