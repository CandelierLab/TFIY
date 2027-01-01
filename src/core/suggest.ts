// What can be written at the cursor. The names of files, works and layers are for the caller to find.
import { blocks, everywhere, horizontals, slideKinds, verticals, videoFile, type DrawnName } from './model.ts';
import { animation, blank, comment, drawnWith, heading, htmlBlock, item, picture, readSetting, rule, signOf } from './parse.ts';

/** What an attribute is written on. */
export type Holder = 'section' | 'slide' | 'container' | 'picture' | 'video' | 'item' | 'text' | 'horizontal' | 'vertical' | DrawnName;

export type Wanted = (
  /** `/`: an object, or a setting at the top of the file. */
  | { kind: 'object'; settings: boolean }
  | { kind: 'setting' }
  /** The value of a setting or of an attribute. */
  | { kind: 'value'; of: string }
  | { kind: 'attribute'; on: Holder; present: string[] }
  /** Where an author works, among the affiliations. */
  | { kind: 'place'; present: string[] }
  /** Between the braces of some words: a color, or an animation. */
  | { kind: 'color'; present: string[] }
  /** What happens on a click, after `+2:`. */
  | { kind: 'effect'; on: Holder }
  | { kind: 'media' }
  | { kind: 'work' }
  | { kind: 'layer'; src: string; verb: boolean }
  /** Of the container after a `|||`. `first`: it can be the first one, that has no size to tell. */
  | { kind: 'share'; first: boolean }
) & {
  /** What is already typed: from `from` to the cursor, and a little further when the cursor is inside a word. */
  from: number;
  to: number;
};

/** Attributes, with what follows their name. */
export const step = ['+', '+fade', '+zoom', '+pale', '+dim', '+hide'];
const place = ['w=', 'at=', 'z=', 'group='];
const alone = ['square', 'together'];
const drawn = Object.fromEntries([...everywhere, ...blocks].map((name) => [name, drawnWith[name].map((one) => (alone.includes(one) ? one : `${one}=`))])) as Record<DrawnName, string[]>;
const container = [...verticals, ...horizontals, 'spacing=', 'margin='];
export const attributesOf: Record<Holder, string[]> = {
  container,
  section: ['theme='],
  slide: ['theme=', 'bg=', ...slideKinds, 'transition=', 'without=', 'notitle', 'hide', ...container],
  picture: [...place, ...step],
  video: ['loop', 'muted', 'paused', 'from=', 'to=', 'speed=', ...place, ...step],
  item: [...step, 'size=', 'font=', 'color='],
  text: ['size=', 'font=', 'color=', ...place, ...step],
  horizontal: ['color=', 'thick=', ...place, ...step],
  vertical: ['color=', 'thick=', 'h=', 'at=', 'z=', 'group=', ...step],
  ...drawn,
};
/** The ones with values to choose from. */
export const valued = ['theme', 'transition', 'bg', 'size', 'font', 'without', 'speed', 'w', 'h', 'z', 'color', 'thick', 'spacing', 'margin', 'format', 'numbers', 'progress', 'authors', 'hosts', 'logos', 'affiliations', 'group'];
export const settings = ['title', 'author', 'affiliation', 'authors', 'event', 'hosts', 'logos', 'theme', 'format', 'transition', 'numbers', 'progress'];

export function suggest(lines: string[], line: number, character: number): Wanted | undefined {
  const all = lines[line] ?? '';
  const before = all.slice(0, character);
  if (comment.test(all)) return undefined;
  /** What was typed, up to a sign that ends it. */
  const word = (typed: string, ends: RegExp) => ({ from: character - typed.length, to: character + all.slice(character).search(ends) });
  const top = lines.slice(0, line).every((one) => blank.test(one) || comment.test(one) || !!readSetting(one));

  const slash = /^\s*(\/[\p{L} ]*)$/u.exec(before);
  if (slash) return { kind: 'object', settings: top, ...word(slash[1]!, /$/) };

  if (top) {
    const name = /^[a-z]*$/i.exec(before);
    if (name && !readSetting(all)) return { kind: 'setting', ...word(name[0], /\s|$/) };
    const value = /^(theme|format|transition|numbers|progress|authors|hosts|logos):(?:[^{]*,)?\s*([^{]*)$/i.exec(before);
    if (value) return { kind: 'value', of: value[1]!.toLowerCase(), ...word(value[2]!, /\s*(?:[,{]|$)/) };
  }

  if (animation.test(before) || before === '@') {
    const src = figureAbove(lines, line);
    if (!src || !/\.svg$/i.test(src)) return undefined;
    const [, verb, name] = /(?:^\s*@[\d.]*\s*|,\s*)(?:(show|hide)\s+)?([^,]*)$/i.exec(before)!;
    return { kind: 'layer', src, verb: !!verb || before.includes(','), ...word(name!, /\s*(?:,|$)/) };
  }
  const cite = /^cite:(?:.*[\s,;])?@?([^\s,;@]*)$/i.exec(before) ?? /\[(?:[^[\]]*[;,\s])?@([^\s,;@[\]]*)$/.exec(before);
  if (cite) return { kind: 'work', ...word(cite[1]!, /[\s,;\]]|$/) };
  const media = /!\[[^\]]*\]\(((?:\([^()]*\)|[^)])*)$/.exec(before);
  if (media) return { kind: 'media', ...word(media[1]!, /\)(?![^()\s]*\))|$/) };
  const size = /^(?:\|{2,}|-{2,})\s+(first\s+)?([^\s|{]*)$/.exec(before);
  if (size) return { kind: 'share', first: !size[1], ...word(size[2]!, /\s|$/) };

  const brace = /(?:^|[\s)\]])\{([^{}]*)$/.exec(before);
  if (!brace || isElsewhere(lines, line, before)) return undefined;
  const typed = /(?:"[^"]*"?|[^\s"])*$/.exec(brace[1]!)![0];
  const start = before.slice(0, character - brace[1]!.length - 1);
  const said = /^\+\d+(?:\.\d+)?:(.*)$/.exec(typed);
  if (said) return { kind: 'effect', on: holderOf(start), ...word(said[1]!, /[\s}]|$/) };
  const value = /^(\w+)=(.*)$/.exec(typed);
  if (value) return { kind: 'value', of: value[1]!, ...word(value[2]!, /[\s}]|$/) };
  const rest = all.slice(character - brace[1]!.length).split('}')[0]!;
  // The same thing can appear, then have another color, then disappear.
  const present = rest.split(/\s+/).map((one) => one.split('=')[0]!).filter((one) => one && one !== typed);
  if (start.endsWith(']')) return { kind: 'color', present, ...word(typed, /[\s}]|$/) };
  if (/^author:/.test(start)) return { kind: 'place', present, ...word(typed, /[\s}]|$/) };
  return { kind: 'attribute', on: holderOf(start), present, ...word(typed, /[\s}]|$/) };
}

/** What the attributes after this text are about. */
function holderOf(start: string): Holder {
  const found = [...start.matchAll(picture)].at(-1);
  if (found && !start.slice(found.index + found[0].length).trim()) return videoFile.test(found[2]!.trim()) ? 'video' : 'picture';
  const name = /^([a-z]+):/.exec(start)?.[1];
  if (name && name in drawn) return name as Holder;
  if (signOf(start)) return 'container';
  const title = heading.exec(start);
  if (title) return title[1] === '##' ? 'slide' : 'section';
  if (rule.test(start)) return start.trim() === '|' ? 'vertical' : 'horizontal';
  return item.test(start) || /^\s*\|/.test(start) ? 'item' : 'text';
}

/** The figure that a line with @ animates. */
function figureAbove(lines: string[], line: number): string | undefined {
  while (line > 0 && animation.test(lines[line - 1]!)) line--;
  return [...(lines[line - 1] ?? '').matchAll(picture)].at(-1)?.[2]!.trim();
}

/** In an equation or in HTML, braces are not attributes. */
function isElsewhere(lines: string[], line: number, before: string): boolean {
  let start = line;
  while (start > 0 && !blank.test(lines[start - 1]!) && !heading.test(lines[start - 1]!)) start--;
  if (htmlBlock.test(lines[start]!)) return true;
  const text = [...lines.slice(start, line).filter((one) => !comment.test(one)), before].join('\n').replace(/\\./g, '');
  if (text.split('$$').length % 2 === 0) return true;
  return before.replace(/\\./g, '').replaceAll('$$', '').split('$').length % 2 === 0;
}
