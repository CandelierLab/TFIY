import * as fs from 'node:fs';
import * as path from 'node:path';
import type { FindMedia } from '../core/render.ts';

/** Finds the files named in a presentation: anywhere in its media folder, or by their path. */
export class MediaFolder {
  readonly folder: string;
  /** Paths relative to the presentation, with /. Read on first use. */
  #files: string[] | undefined;

  constructor(folder: string) {
    this.folder = folder;
  }

  forget(): void {
    this.#files = undefined;
  }

  /** `url` makes the address of a file, given its path relative to the presentation. */
  finder(url: (file: string) => string): FindMedia {
    return (name) => {
      if (/^https?:/i.test(name)) return { url: name, issue: 'file-online' };
      const wanted = path.posix.normalize(name.replace(/\\/g, '/'));
      if (path.isAbsolute(name) || wanted.startsWith('../')) return { issue: 'file-outside' };
      const found = this.files().filter((file) => file === wanted || file.endsWith('/' + wanted));
      const file = found.includes(wanted) ? wanted : (found[0] ?? (name && this.#isFile(wanted) ? wanted : undefined));
      if (!file) return { issue: 'file-missing' };
      const ratio = /\.svg$/i.test(file) ? svgRatio(path.join(this.folder, file)) : undefined;
      return {
        url: url(file),
        ...(ratio ? { ratio } : {}),
        ...(found.length > 1 && file !== wanted ? { issue: 'file-twice' as const } : {}),
      };
    };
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
