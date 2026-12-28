// The .bib files, as Zotero and others write them.
import { escapeHtml } from './inline.ts';

export interface Reference {
  key: string;
  type: string;
  fields: Record<string, string>;
  /** As it is in the file. */
  raw: string;
}
export type Bibliography = ReadonlyMap<string, Reference>;

/** Never throws: what cannot be read is left out. */
export function parseBib(text: string): Map<string, Reference> {
  const found = new Map<string, Reference>();
  const strings: Record<string, string> = {};
  for (const { 0: start, 1: type = '', index } of text.matchAll(/^[^\S\n]*@([a-z]+)\s*\{/gim)) {
    const from = index + start.length;
    const end = closing(text, from);
    if (/^(?:comment|preamble)$/i.test(type)) continue;
    const inner = text.slice(from, end);
    if (/^string$/i.test(type)) {
      Object.assign(strings, readFields(inner, strings));
      continue;
    }
    const [, key = '', rest = ''] = /^\s*([^\s,]+)\s*,?([\s\S]*)$/.exec(inner) ?? [];
    if (key) found.set(key, { key, type: type.toLowerCase(), fields: readFields(rest, strings), raw: text.slice(index, end + 1).trim() });
  }
  return found;
}

/** Index of the brace that closes the one just before `at`. */
function closing(text: string, at: number): number {
  let depth = 1;
  for (; at < text.length; at++) {
    if (text[at] === '\\') at++;
    else if (text[at] === '{') depth++;
    else if (text[at] === '}' && --depth === 0) break;
  }
  return at;
}

/** `name = {value}`, `"value"`, `2003`, or the name of a @string. */
function readFields(text: string, strings: Record<string, string>): Record<string, string> {
  const fields: Record<string, string> = {};
  const name = /\s*,?\s*([\w-]+)\s*=\s*/y;
  for (let at = 0; ; ) {
    name.lastIndex = at;
    const found = name.exec(text);
    if (!found) return fields;
    at = name.lastIndex;
    let value = '';
    do {
      if (text[at] === '#') at += /^#\s*/.exec(text.slice(at))![0].length;
      let end: number;
      if (text[at] === '{') {
        end = closing(text, at + 1) + 1;
        value += text.slice(at + 1, end - 1);
      } else if (text[at] === '"') {
        end = at + 1;
        for (let depth = 0; end < text.length && (text[end] !== '"' || depth); end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
        value += text.slice(at + 1, end++);
      } else {
        const word = /^[^\s,#]*/.exec(text.slice(at))![0];
        end = at + word.length;
        value += strings[word.toLowerCase()] ?? word;
      }
      at = end + /^\s*/.exec(text.slice(end))![0].length;
    } while (text[at] === '#');
    fields[found[1]!.toLowerCase()] = value.replace(/\s+/g, ' ').trim();
  }
}

const accents: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030c', H: '\u030b', c: '\u0327', k: '\u0328', r: '\u030a' };
const letters: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', i: 'i', j: 'j' };

/** The text that LaTeX would write. */
export const plainTex = (tex: string): string =>
  tex
    .replace(/\\(?:(['`^"~=.])\s*|([uvHckr])(?:\s+|(?=\{)))\{?\\?([a-z])\}?/gi, (_, sign: string | undefined, name: string, letter: string) => letter + accents[sign ?? name]!)
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|[oOlLij])(?![a-zA-Z])(?:\{\}|\s+)?/g, (_, name: string) => letters[name]!)
    .replace(/\\([&%_#$])/g, '$1')
    .replace(/\\[a-zA-Z]+\s*/g, '')
    .replace(/[{}]/g, '')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/~/g, '\u00a0')
    .normalize('NFC');

interface Name {
  first: string;
  last: string;
}

export function authorsOf({ fields }: Reference): Name[] {
  const list = fields.author ?? fields.editor ?? '';
  // An `and` between braces is part of a name.
  return list.split(/\s+and\s+(?![^{]*\})/i).filter(Boolean).map((one) => {
    if (/^\{.*\}$/.test(one)) return { first: '', last: plainTex(one) };
    const [last, ...first] = one.split(/\s*,\s*/);
    if (first.length) return { last: plainTex(last!), first: plainTex(first.at(-1)!) };
    const words = plainTex(one).split(/[ ]+/);
    return { last: words.pop()!, first: words.join(' ') };
  });
}

export const yearOf = ({ fields }: Reference): string => fields.year ?? /\d{4}/.exec(fields.date ?? '')?.[0] ?? '';

/** `Park et al., 2003` */
export function shortName(reference: Reference): string {
  const names = authorsOf(reference).map((name) => name.last);
  const who = names.length > 2 ? `${names[0]} et al.` : names.join(' & ') || plainTex(reference.fields.title ?? reference.key);
  return [who, yearOf(reference)].filter(Boolean).join(', ');
}

const initials = (first: string): string => first.split(/[\s.]+/).filter(Boolean).map((one) => one.split('-').map((part) => `${part[0]!.toUpperCase()}.`).join('-')).join(' ');

/** The whole reference, in HTML. */
export function longName(reference: Reference, withTitle = false): string {
  const { fields } = reference;
  const read = (...names: string[]) => escapeHtml(plainTex(names.map((name) => fields[name]).find(Boolean) ?? ''));
  const names = authorsOf(reference).map(({ first, last }) => escapeHtml([initials(first), last].filter(Boolean).join(' ')));
  const who = names.length > 3 ? `${names[0]} <i>et al.</i>` : names.length > 1 ? `${names.slice(0, -1).join(', ')} &amp; ${names.at(-1)}` : (names[0] ?? '');
  const where = read('journal', 'journaltitle', 'booktitle', 'publisher', 'howpublished');
  const place = [where && `<i>${where}</i>`, read('volume') && `<b>${read('volume')}</b>`].filter(Boolean).join(' ');
  const year = escapeHtml(yearOf(reference));
  const title = withTitle || !where ? read('title') : '';
  const text = [who, title, place, read('pages')].filter(Boolean).join(', ') + (year ? ` (${year})` : '');
  const link = fields.doi ? `https://doi.org/${fields.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '')}` : fields.url;
  return link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener">${text}</a>` : text;
}
