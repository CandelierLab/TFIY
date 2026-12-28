// What the commands and the mouse do to the text: lines in, lines out.
import type { FontName } from './fonts.ts';
import { clean, groupsOf, isRecurring, leavesOf, parentOf, recurringOf, sectionAt, slideAt, slideKinds, horizontals, verticals, type Cell, type Deck, type DrawnName, type Group, type Section, type Slide, type VideoAttrs } from './model.ts';
import { alone, animation, blank, comment, heading, item, namedSizes, parse, picture, readSetting, signFor, signOf, startsSlide, tokensOf, trailing, withoutComments } from './parse.ts';
import { marks, readLook, type MarkKind } from './inline.ts';
import { lengthOf, properties, select, sole, spotOf, type Selected } from './select.ts';
import { cellsOf } from './table.ts';
import { firstTheme } from './themes.ts';

export type Place = [line: number, character: number];

/** The new text, and what is selected in it. */
export interface Result {
  lines: string[];
  select?: [Place, Place];
}

export interface Change {
  start: Place;
  end: Place;
  text: string;
}

/** Lines that are the same at the start and at the end of both texts. */
function common(before: string[], after: string[]): [top: number, tail: number] {
  const most = Math.min(before.length, after.length);
  let top = 0;
  while (top < most && before[top] === after[top]) top++;
  let tail = 0;
  while (tail < most - top && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return [top, tail];
}

/** Writes `text` instead of the lines from `top` to `end`, not included. */
function replace(before: string[], top: number, end: number, text: string[]): Change | undefined {
  const old = before.slice(top, end);
  const more = end < before.length;
  if (!old.length && !text.length) return undefined;
  const last: Place = [before.length - 1, before.at(-1)!.length];
  if (!old.length) return more ? { start: [top, 0], end: [top, 0], text: text.join('\n') + '\n' } : { start: last, end: last, text: '\n' + text.join('\n') };
  if (!text.length) return more ? { start: [top, 0], end: [end, 0], text: '' } : { start: top ? [top - 1, before[top - 1]!.length] : [0, 0], end: last, text: '' };
  // Only the characters that differ, so that the cursor stays in place.
  const [first, final] = [old[0]!, old.at(-1)!];
  const [newFirst, newFinal] = [text[0]!, text.at(-1)!];
  let left = 0;
  while (left < Math.min(first.length, newFirst.length) && first[left] === newFirst[left]) left++;
  const room = Math.min(final.length - (old.length === 1 ? left : 0), newFinal.length - (text.length === 1 ? left : 0));
  let right = 0;
  while (right < room && final[final.length - 1 - right] === newFinal[newFinal.length - 1 - right]) right++;
  const joined = text.join('\n');
  return { start: [top, left], end: [end - 1, final.length - right], text: joined.slice(left, joined.length - right) };
}

/** The smallest replacement that leads from one text to the other. */
export function change(before: string[], after: string[]): Change | undefined {
  const [top, tail] = common(before, after);
  return replace(before, top, before.length - tail, after.slice(top, after.length - tail));
}

/** The same in several places, so that a cursor in between does not move. */
export function changes(before: string[], after: string[]): Change[] {
  const [top, tail] = common(before, after);
  const old = before.slice(top, before.length - tail);
  const text = after.slice(top, after.length - tail);
  const width = text.length + 1;
  // Too long to be compared line by line.
  if (old.length * text.length > 4e6) return [change(before, after)!];
  /** How many lines are the same from there on, at best. */
  const same = new Uint16Array((old.length + 1) * width);
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = text.length - 1; j >= 0; j--) same[i * width + j] = old[i] === text[j] ? same[(i + 1) * width + j + 1]! + 1 : Math.max(same[(i + 1) * width + j]!, same[i * width + j + 1]!);
  }
  const all: (Change | undefined)[] = [];
  let [i, j] = [0, 0];
  while (i < old.length || j < text.length) {
    const [from, start] = [i, j];
    while ((i < old.length || j < text.length) && !(i < old.length && j < text.length && old[i] === text[j])) {
      if (j >= text.length || (i < old.length && same[(i + 1) * width + j]! >= same[i * width + j + 1]!)) i++;
      else j++;
    }
    all.push(replace(before, top + from, top + i, text.slice(start, j)));
    while (i < old.length && j < text.length && old[i] === text[j]) {
      i++;
      j++;
    }
  }
  return all.filter((one) => one !== undefined);
}

// ---------------------------------------------------------------- blocks of lines

export const caret = (line: number, character: number): [Place, Place] => [[line, character], [line, character]];

/** Last line with something on it, from `line` to `end`. */
function filled(lines: string[], line: number, end: number): number {
  while (end > line && blank.test(lines[end]!)) end--;
  return end;
}

/** Puts a block before the line `at`, between blank lines. `line` is where it starts in the result. */
export function put(lines: string[], at: number, block: string[]): { lines: string[]; line: number } {
  if (lines.length === 1 && lines[0] === '') return { lines: block, line: 0 };
  const above = at > 0 && !blank.test(lines[at - 1]!) ? [''] : [];
  const below = at < lines.length && !blank.test(lines[at]!) ? [''] : [];
  return { lines: [...lines.slice(0, at), ...above, ...block, ...below, ...lines.slice(at)], line: at + above.length };
}

export const cut = (lines: string[], line: number, end = line): string[] => {
  const rest = [...lines.slice(0, line), ...lines.slice(end + 1)];
  return rest.length ? rest : [''];
};

// ---------------------------------------------------------------- attributes

type VideoKey = Exclude<keyof VideoAttrs, 'paused'>;
type TitleKey = CellKey | 'theme' | 'hide' | 'notitle' | 'bg' | 'kind' | 'transition' | 'without';
export type CellKey = 'vertical' | 'horizontal' | 'spacing' | 'margin';
type Key = CellKey | 'w' | 'h' | 'z' | 'color' | 'thick' | 'at' | 'size' | 'font' | 'name' | 'group' | 'step' | 'square' | 'affiliations' | 'together' | TitleKey | VideoKey;

/** Where attributes are written: alone on a line, at its end, or after a picture. */
type Spot = { line: number; how: 'alone' | 'end' | 'picture'; rank?: number };

const words: [readonly string[], Key][] = [[slideKinds, 'kind'], [verticals, 'vertical'], [horizontals, 'horizontal']];
const keyOf = (token: string): string => (token.startsWith('+') ? 'step' : words.find(([all]) => all.includes(token))?.[1] ?? token.split('=')[0]!);
/** The attribute `key` is now `token`, or it goes away. */
function withToken(written: string, key: Key, token?: string): string {
  const tokens = tokensOf(written);
  const at = tokens.findIndex((one) => keyOf(one) === key);
  const rest = tokens.filter((one) => keyOf(one) !== key);
  if (token) rest.splice(at < 0 ? rest.length : at, 0, token);
  return rest.join(' ');
}

/** Changes attributes in place, and leaves the rest of the text alone. */
class Attributes {
  readonly lines: string[];
  /** Lines of attributes with nothing left. */
  readonly #empty = new Set<number>();

  constructor(lines: string[]) {
    this.lines = [...lines];
  }

  #find(spot: Spot): { from: number; to: number; inner: string } {
    const line = this.lines[spot.line]!;
    if (spot.how === 'alone') return { from: 0, to: line.length, inner: alone.exec(line)?.[1] ?? '' };
    if (spot.how === 'end') {
      const found = trailing.exec(line);
      return { from: found ? line.slice(0, found.index).trimEnd().length : line.trimEnd().length, to: line.length, inner: found?.[1] ?? '' };
    }
    const match = [...line.matchAll(picture)][spot.rank!]!;
    const from = match.index + /^!\[[^\]]*\]\((?:\([^()]*\)|[^)])*\)/.exec(match[0])![0].length;
    return { from, to: match[3] === undefined ? from : match.index + match[0].length, inner: match[3] ?? '' };
  }

  has(spot: Spot, key: Key): boolean {
    return tokensOf(this.#find(spot).inner).some((token) => keyOf(token) === key);
  }

  write(spot: Spot, key: Key, token?: string): void {
    this.#put(spot, (inner) => withToken(inner, key, token));
  }

  /** One more, even if there is already one of the same kind. */
  add(spot: Spot, token: string): void {
    this.#put(spot, (inner) => [inner.trim(), token].filter(Boolean).join(' '));
  }

  #put(spot: Spot, change: (inner: string) => string): void {
    const { from, to, inner } = this.#find(spot);
    const rest = change(inner);
    const line = this.lines[spot.line]!;
    const text = rest && `{${rest}}`;
    this.lines[spot.line] = line.slice(0, from) + (text && from ? ' ' : '') + text + line.slice(to);
    // A blank line would cut the group in two.
    this.#empty[this.lines[spot.line] ? 'delete' : 'add'](spot.line);
  }

  done(): string[] {
    return this.lines.filter((_, line) => !this.#empty.has(line));
  }
}

/** Lines of the group that hold nothing but attributes. */
const own = (lines: string[], group: Group): Spot[] => {
  const spots: Spot[] = [];
  for (let line = group.line; line <= group.end; line++) {
    // Braces in an equation or in HTML are not attributes.
    if (alone.test(lines[line]!) && !group.parts.some((part) => (part.kind === 'math' || part.kind === 'html') && line >= part.line && line <= part.end)) spots.push({ line, how: 'alone' });
  }
  return spots;
};

/** Every place where the attributes of the selected object can be, and the best one for a new attribute. */
function spotsOf(lines: string[], { group, part, rank }: Selected, key: Key): { all: Spot[]; best?: Spot } {
  const shared = own(lines, group!);
  const only = sole(group!);
  if (part?.kind === 'pictures') {
    const spot: Spot = { line: part.line, how: 'picture', rank: rank! };
    // A picture inside a group placed by hand: the whole group moves.
    if ((key === 'at' || key === 'z') && group!.attrs.at) return { all: shared, best: shared[0] };
    return { all: only && part.pictures.length === 1 ? [spot, ...shared] : [spot], best: spot };
  }
  const ends: Spot[] = [];
  if (only?.kind === 'text') for (let line = only.line; line <= only.end; line++) if (!shared.some((spot) => spot.line === line)) ends.push({ line, how: 'end' });
  if (only?.kind === 'math' || only?.kind === 'line') ends.push({ line: only.end, how: 'end' });
  const oneLine = only && (only.kind === 'math' || only.line === only.end) ? ends.at(-1) : undefined;
  return { all: [...shared, ...ends], best: shared[0] ?? oneLine };
}

/** Sets or removes attributes of the selected object. */
export function setAttributes(lines: string[], selected: Selected, tokens: Partial<Record<Key, string | undefined>>): string[] {
  const { group, drawn } = selected;
  if (drawn) return setDrawn(lines, drawn.name, tokens).lines;
  if (!group) return lines;
  const text = new Attributes(lines);
  const added: string[] = [];
  for (const [key, token] of Object.entries(tokens) as [Key, string | undefined][]) {
    const { all, best } = spotsOf(lines, selected, key);
    const present = all.filter((spot) => text.has(spot, key));
    present.forEach((spot, k) => text.write(spot, key, k ? undefined : token));
    if (present.length || !token) continue;
    if (best) text.write(best, key, token);
    else added.push(token);
  }
  if (added.length) text.lines[group.line] = `{${added.join(' ')}}\n${text.lines[group.line]}`;
  return text.done().flatMap((line) => line.split('\n'));
}

/** Writes the levels of several objects: their line, and their rank in it for a picture. */
export function restack(lines: string[], deck: Deck, levels: { line: number; rank?: number; setting?: DrawnName; z: number }[]): string[] {
  let text = lines;
  // From the last one, and the settings at the end: the lines of the others stay where they are.
  for (const { line, rank, z } of levels.filter((one) => !one.setting).sort((a, b) => b.line - a.line)) {
    const selected = select(deck, lines, ...spotOf(lines, deck, { line, rank }));
    text = setAttributes(text, selected, { z: tokens.z(z) });
  }
  for (const { setting, z } of levels) if (setting) text = setDrawn(text, setting, { z: tokens.z(z) }).lines;
  return text;
}

const short = (value: number): number => +value.toFixed(1);
const quoted = (value: string): string => (/\s/.test(value) ? `"${value}"` : value);
export const tokens = {
  at: (x: number, y: number) => `at=${short(x)},${short(y)}`,
  w: (width: number) => `w=${short(width)}`,
  h: (height: number) => `h=${short(height)}`,
  z: (level: number) => (level ? `z=${level}` : undefined),
  color: (color: string) => `color=${color}`,
  thick: (pixels: number) => `thick=${pixels}`,
  size: (size: number) => `size=${Object.keys(namedSizes).find((name) => namedSizes[name] === size) ?? size}`,
  font: (name: FontName) => `font=${name}`,
  theme: (name: string) => `theme=${quoted(name)}`,
  bg: (value: string) => `bg=${quoted(value)}`,
  name: (value: string) => `name=${quoted(value)}`,
  without: (names: string[] | true) => (names === true ? 'without' : `without=${quoted(names.join(','))}`),
  /** `loop`, or `from=12.5`. */
  video: (key: VideoKey, value: string) => (key === 'loop' || key === 'muted' ? key : `${key}=${value}`),
};

/** One step larger or smaller: the length of a picture or of a line, in %, or the size of a text. `drawn` is the length on the slide. */
export function scale(lines: string[], selected: Selected, by: 1 | -1, drawn = 100): string[] {
  const now = properties(selected);
  if (!now) return lines;
  if (selected.part?.kind === 'pictures' || now.line) {
    const key = lengthOf(selected);
    const most = now.at ? 100 - now.at[key === 'h' ? 1 : 0] : 100;
    const written = now.w ?? Math.round(drawn);
    // Without enough room, it is drawn smaller than what is written.
    const next = by > 0 ? Math.floor(written / 5 + 1) * 5 : Math.ceil(Math.min(written, Math.round(drawn)) / 5 - 1) * 5;
    return setAttributes(lines, selected, { [key]: tokens[key](Math.max(5, Math.min(next, most))) });
  }
  const all = Object.values(namedSizes).sort((a, b) => a - b);
  const size = by > 0 ? all.find((one) => one > (now.size ?? 1)) : all.findLast((one) => one < (now.size ?? 1));
  return size === undefined ? lines : setAttributes(lines, selected, { size: size === 1 ? undefined : tokens.size(size) });
}

/** Adds an animation to an object as a whole, or to an item: a line with a bullet, a row, or a picture in a row. */
export function addSign(lines: string[], to: Selected | { line: number; rank?: number }, sign: string): string[] {
  const text = new Attributes(lines);
  const best = 'kind' in to ? (to.group ? spotsOf(lines, to, 'step').best : undefined) : { line: to.line, how: to.rank === undefined ? ('end' as const) : ('picture' as const), rank: to.rank };
  if (best) text.add(best, sign);
  else if ('kind' in to && to.group) text.lines[to.group.line] = `{${sign}}\n${text.lines[to.group.line]}`;
  return text.lines.flatMap((line) => line.split('\n'));
}

/** Sets or removes an attribute of a slide or of a section, after its title. */
export function setTitle(lines: string[], { line }: Slide | Section, key: TitleKey, token?: string): string[] {
  const titled = heading.test(lines[line]!);
  const text = new Attributes(titled ? lines : [...lines.slice(0, line), '##', ...lines.slice(line)]);
  text.write({ line, how: 'end' }, key, token);
  return text.done();
}

// ---------------------------------------------------------------- settings

/** The line of a setting, and the one of the last setting. */
export function lineOfSetting(lines: string[], name: string): { line?: number; last: number } {
  let last = -1;
  let own: number | undefined;
  const read = withoutComments(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = read[i]!;
    if (blank.test(line) || comment.test(line)) continue;
    const found = readSetting(line);
    if (!found) break;
    last = i;
    // Written twice, the last one counts.
    if (found[0] === name) own = i;
  }
  return { line: own, last };
}

/** Writes a setting at the top of the file, or removes it when `value` is empty. */
export function setSetting(lines: string[], name: string, value: string): string[] {
  const { line, last } = lineOfSetting(lines, name);
  if (line !== undefined) return value ? lines.with(line, `${name}: ${value}`) : cut(lines, line, line);
  if (!value) return lines;
  if (last >= 0) return lines.toSpliced(last + 1, 0, `${name}: ${value}`);
  return put(lines, 0, [`${name}: ${value}`]).lines;
}

/** Changes what a setting drawn on the slides says, or its attributes. It is written if it was not. */
export function setDrawn(lines: string[], name: DrawnName, { value, ...tokens }: { value?: string } & Partial<Record<Key, string | undefined>>): Result {
  const found = lineOfSetting(lines, name).line;
  // A text that says nothing.
  if (value === '') return { lines: setSetting(lines, name, ''), ...(found === undefined ? {} : { select: caret(Math.max(0, found - 1), 0) }) };
  const text = new Attributes(found === undefined ? setSetting(lines, name, value ?? (name === 'authors' ? 'names' : 'on')) : lines);
  const line = found ?? lineOfSetting(text.lines, name).line!;
  if (value !== undefined) text.lines[line] = `${name}: ${value} ${trailing.exec(text.lines[line]!)?.[0].trim() ?? ''}`.trimEnd();
  for (const [key, token] of Object.entries(tokens) as [Key, string | undefined][]) text.write({ line, how: 'end' }, key, token);
  return { lines: text.done(), select: caret(line, 0) };
}

/** All the settings, in order. Some are written several times. */
export function settingsOf(lines: string[]): [name: string, value: string][] {
  const { last } = lineOfSetting(lines, '');
  return withoutComments(lines).slice(0, last + 1).flatMap((line) => (blank.test(line) || comment.test(line) ? [] : [readSetting(line)!]));
}

// ---------------------------------------------------------------- the plan

/** The first slide, of the file or of a section, can be written without `##`. It gets one before something moves: it would join another slide. */
function explicit(lines: string[], deck: Deck, line = 0): { lines: string[]; deck: Deck; line: number } {
  const missing = deck.slides.map((slide) => slide.line).filter((at) => !startsSlide(lines[at]!));
  if (!missing.length) return { lines, deck, line };
  const ready = lines.flatMap((one, k) => (missing.includes(k) ? ['##', one] : [one]));
  return { lines: ready, deck: parse(ready.join('\n'), deck.themes), line: line + missing.filter((at) => at <= line).length };
}

/** Somewhere in the plan: after a slide, at the start or the end of a section, or before everything. */
export type Drop = { after: 'slide' | 'section' | 'sectionEnd'; index: number } | { after: 'start' };

const sectionEnd = (lines: string[], deck: Deck, index: number): number =>
  filled(lines, deck.sections[index]?.line ?? 0, (deck.sections[index + 1]?.line ?? lines.length) - 1);

/** The line before which something dropped there is written. */
function lineOf(lines: string[], deck: Deck, drop: Drop): number {
  if (drop.after === 'start') return Math.min(deck.slides[0]?.line ?? lines.length, deck.sections[0]?.line ?? lines.length);
  if (drop.after === 'section') return deck.sections[drop.index]!.line + 1;
  if (drop.after === 'sectionEnd') return sectionEnd(lines, deck, drop.index) + 1;
  const slide = deck.slides[drop.index]!;
  return filled(lines, slide.line, slide.end) + 1;
}

/** Where new slides go: after the slide shown, or at the start of the section whose title has the cursor. */
export function here(deck: Deck, line: number): Drop {
  const section = deck.sections.findIndex((one) => one.line === line);
  if (section >= 0) return { after: 'section', index: section };
  return deck.slides.length ? { after: 'slide', index: slideAt(deck, line) } : deck.sections.length ? { after: 'sectionEnd', index: deck.sections.length - 1 } : { after: 'start' };
}

const title = (line: number, sign: string, text: string): [Place, Place] => [[line, sign.length + 1], [line, sign.length + 1 + text.length]];

export function addSlide(before: string[], old: Deck, at: number, name: string): Result {
  const { lines, deck, line } = explicit(before, old, at);
  const added = put(lines, lineOf(lines, deck, here(deck, line)), [`## ${name}`]);
  return { lines: added.lines, select: title(added.line, '##', name) };
}

/** A title page, before everything. */
export function addCover(before: string[], old: Deck, name: string): Result {
  const { lines, deck } = explicit(before, old);
  const added = put(lines, lineOf(lines, deck, { after: 'start' }), [`## ${name} {cover}`]);
  return { lines: added.lines, select: caret(added.line, 0) };
}

/** After the current section; the first one goes before the slides. */
export function addSection(lines: string[], deck: Deck, line: number, name: string): Result {
  const current = sectionAt(deck, line);
  const at = current >= 0 ? sectionEnd(lines, deck, current) + 1 : lineOf(lines, deck, deck.sections.length ? { after: 'sectionEnd', index: -1 } : { after: 'start' });
  const added = put(lines, at, [`# ${name}`]);
  return { lines: added.lines, select: title(added.line, '#', name) };
}

export function duplicateSlide(lines: string[], slide: Slide): Result {
  const end = filled(lines, slide.line, slide.end);
  const block = lines.slice(slide.line, end + 1);
  const added = put(lines, end + 1, startsSlide(block[0]!) ? block : ['##', ...block]);
  return { lines: added.lines, select: caret(added.line, 0) };
}

export function deleteSlide(lines: string[], slide: Slide): Result {
  const rest = cut(lines, slide.line, slide.end);
  return { lines: rest, select: caret(Math.min(slide.line, rest.length - 1), 0) };
}

/** With all its slides, just after. */
export function duplicateSection(lines: string[], deck: Deck, index: number): Result {
  const end = sectionEnd(lines, deck, index) + 1;
  const added = put(lines, end, lines.slice(deck.sections[index]!.line, end));
  return { lines: added.lines, select: caret(added.line, 0) };
}

/** Only its title, and its slides join the section above; or everything. */
export function deleteSection(before: string[], old: Deck, index: number, slides: boolean): Result {
  const { lines, deck } = explicit(before, old);
  const { line } = deck.sections[index]!;
  const next = deck.sections[index + 1]?.line ?? lines.length;
  // The blank lines under the title go with it.
  let end = slides ? next - 1 : line;
  while (!slides && end + 1 < next && blank.test(lines[end + 1]!)) end++;
  const rest = cut(lines, line, end);
  return { lines: rest, select: caret(Math.min(line, rest.length - 1), 0) };
}

/** The title of a slide or of a section, to write another one. A slide without a title gets one. */
export function renameTitle(lines: string[], line: number): Result {
  const found = /^(#{1,2}(?!#)\s*)(.*)$/.exec(lines[line]!);
  if (!found) return { lines: lines.toSpliced(line, 0, '## '), select: caret(line, 3) };
  if (!/\s$/.test(found[1]!)) return { lines: lines.with(line, `${found[1]} ${found[2]}`), select: caret(line, found[1]!.length + 1) };
  const start = found[1]!.length;
  return { lines, select: [[line, start], [line, start + found[2]!.replace(trailing, '').trimEnd().length]] };
}

/** Moves the lines from `line` to `end` before the line `at`. */
function move(lines: string[], line: number, end: number, at: number): Result {
  // Already there.
  if (at <= end + 1 && lines.slice(at, line).every((one) => blank.test(one))) return { lines };
  const block = lines.slice(line, filled(lines, line, end) + 1);
  if (at < line) {
    const moved = put(cut(lines, line, end), at, block);
    return { lines: moved.lines, select: caret(moved.line, 0) };
  }
  const moved = put(lines, at, block);
  return { lines: cut(moved.lines, line, end), select: caret(moved.line - (end - line + 1), 0) };
}

export const moveSlide = (before: string[], old: Deck, index: number, drop: Drop): Result => {
  const { lines, deck } = explicit(before, old);
  const { line, end } = deck.slides[index]!;
  return move(lines, line, end, lineOf(lines, deck, drop));
};

/** Moves a section with its slides, after the section `after`, or before all of them when it is -1. */
export const moveSection = (lines: string[], deck: Deck, index: number, after: number): Result => {
  const end = (deck.sections[index + 1]?.line ?? lines.length) - 1;
  const at = after < 0 ? deck.sections[0]!.line : sectionEnd(lines, deck, after) + 1;
  return move(lines, deck.sections[index]!.line, end, at);
};

/** The text of whole sections and of slides, in the order of the presentation. */
export function extract(lines: string[], deck: Deck, sections: number[], slides: number[]): string[] {
  const inSection = (index: number) => sections.includes(sectionAt(deck, deck.slides[index]!.line));
  const pieces = [
    ...sections.map((index) => [deck.sections[index]!.line, sectionEnd(lines, deck, index)] as const),
    ...slides.filter((index) => !inSection(index)).map((index) => [deck.slides[index]!.line, filled(lines, deck.slides[index]!.line, deck.slides[index]!.end)] as const),
  ].sort((a, b) => a[0] - b[0]);
  return pieces.flatMap(([line, end], k) => {
    const block = lines.slice(line, end + 1);
    return [...(k ? [''] : []), ...(heading.test(block[0]!) ? block : ['##', ...block])];
  });
}

/** Inserts slides taken elsewhere. A block with sections goes after the current section, so as not to cut it in two. */
export function insertSlides(before: string[], old: Deck, at: number, block: string[], drop?: Drop): Result {
  const { lines, deck, line } = explicit(before, old, at);
  const current = sectionAt(deck, line);
  const place = drop ?? (block.some((one) => heading.exec(one)?.[1] === '#') && current >= 0 ? { after: 'sectionEnd' as const, index: current } : here(deck, line));
  const added = put(lines, lineOf(lines, deck, place), block);
  return { lines: added.lines, select: caret(added.line, 0) };
}

// ---------------------------------------------------------------- the slide

const isPictures = (group: Group) => group.parts.length > 0 && group.parts.every((part) => part.kind === 'pictures');

/** A container being changed. `at` is the line before which its sign goes. */
interface Node {
  share: number;
  /** As large as its content, whatever its share. */
  fit?: boolean;
  /** What is between the braces of its sign. */
  own: string;
  split?: Cell['split'];
  cells: Node[];
  at: number;
  /** The line of its sign, if it already has one. */
  sign?: number;
  /** It holds nothing. */
  empty: boolean;
  /** What is added next goes there. */
  added?: boolean;
}

/** The containers of a slide, and the chosen one. */
function nodesOf(lines: string[], slide: Slide, chosen?: Cell): { root: Node; node: Node } {
  let node: Node | undefined;
  const read = (cell: Cell): Node => {
    const own = cell.sign === undefined ? '' : signOf(lines[cell.sign]!)?.own?.trim() ?? '';
    const one: Node = { share: cell.share, fit: cell.fit, own, split: cell.split, at: cell.line, sign: cell.sign, empty: !cell.split && !cell.groups.length, cells: cell.cells.map(read) };
    if (cell === chosen) node = one;
    return one;
  };
  const root = read(slide.cell);
  return { root, node: node ?? root };
}
const above = (root: Node, node: Node): Node | undefined => (root.cells.includes(node) ? root : root.cells.map((one) => above(one, node)).find(Boolean));

/** A container split like the one it is in is only more parts of it, unless there is something to say about it. */
function flatten(node: Node): void {
  node.cells.forEach(flatten);
  node.cells = node.cells.flatMap((one) =>
    one.split && one.split === node.split && !one.own && !one.fit
      ? one.cells.map((inner, k) => ({ ...inner, share: inner.share * one.share, ...(k ? {} : { at: one.at, sign: inner.sign ?? one.sign }) }))
      : [one],
  );
  if (node.cells.length !== 1) return;
  const { split, cells, empty, added } = node.cells[0]!;
  Object.assign(node, { split, cells, empty, added });
}

/** The lowest level that the signs of a container can have: those of its parts are lower. */
function levelOf({ split, cells }: Node): number {
  const inside = Math.max(0, ...cells.map(levelOf));
  const least = split === 'across' ? 5 : split ? 4 : 0;
  return !split || inside < least ? least : inside + ((inside - least) % 2 ? 1 : 2);
}

/** `1/3`, or `40%`. */
export function shareText(share: number): string {
  for (const [a, b] of [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4]] as const) if (Math.abs(share - a / b) < 0.004) return `${a}/${b}`;
  // Never more than it is: what is left is for the first container.
  return `${Math.max(1, Math.floor(share * 100 + 0.02))}%`;
}

/** Writes the lines that split a slide: `|||` then `---` inside, then `||`, then `--`. The content does not move. */
function writeSigns(before: string[], slide: Slide, root: Node): Result {
  flatten(root);
  const signs = new Map<Node, string>();
  const write = (node: Node, level: number) => {
    const sized = node.cells.filter((one) => !one.fit);
    const total = sized.reduce((sum, one) => sum + one.share, 0);
    // None gets so small that the numbers, once rounded, leave no room for the first one.
    const least = new Map(sized.map((one) => [one, Math.max(one.share / total, 0.04)]));
    const all = [...least.values()].reduce((sum, one) => sum + one, 0);
    const even = [...least.values()].every((one) => Math.abs(one / all - 1 / sized.length) < 0.004);
    node.cells.forEach((one, k) => {
      const size = one.fit ? 'fit' : k && !even ? shareText(least.get(one)! / all) : '';
      if (k || one.own || one.fit) signs.set(one, [signFor(level), !k && 'first', size, one.own && `{${one.own}}`].filter(Boolean).join(' '));
      const inside = level - 1;
      if (one.split) write(one, (inside % 2 === 1) === (one.split === 'across') ? inside : inside - 1);
    });
  };
  // `|||` or `---` to start with, unless there is too much inside.
  write(root, Math.max(root.split === 'across' ? 7 : 6, levelOf(root)));
  return putSigns(before, slide, signs, slide.signs);
}

/** Puts these signs in front of their containers. Those of `old` that are not used any more go away. */
function putSigns(before: string[], slide: Slide, signs: Map<Node, string>, old: number[]): Result {
  const text: (string | undefined)[] = [...before];
  const inserted = new Map<number, string[]>();
  const kept = new Set<number>();
  let fresh: Node | undefined;
  for (const [node, sign] of signs) {
    if (node.sign !== undefined) {
      kept.add(node.sign);
      if (before[node.sign]!.trim() !== sign) text[node.sign] = sign;
      continue;
    }
    if (node.added || !fresh?.added) fresh = node;
    // A container and its first part start at the same place.
    const here = inserted.get(node.at);
    const up = here ? here.at(-1) : node.at > 0 ? before[node.at - 1]! : '';
    inserted.set(node.at, [...(here ?? []), ...(blank.test(up!) ? [] : ['']), sign, ...(blank.test(before[node.at] ?? 'x') ? [] : [''])]);
  }
  /** Takes a line away, but not the blank line that it was. */
  const isBlank = (at: number) => text[at] === undefined || blank.test(text[at]);
  for (const line of old) {
    if (kept.has(line)) continue;
    // A slide without `##` could start there, unless another sign does it.
    if (line === slide.line && !inserted.has(line)) {
      text[line] = '##';
      continue;
    }
    const [up, down] = [isBlank(line - 1), isBlank(line + 1)];
    text[line] = up || down ? undefined : '';
    if (up && down && !inserted.has(line + 1)) text[line + 1] = undefined;
  }
  const lines: string[] = [];
  let cursor: number | undefined;
  for (let line = 0; line <= text.length; line++) {
    const block = inserted.get(line);
    if (block) lines.push(...block);
    // Under its sign, where its content goes.
    if (block && fresh?.at === line && fresh.added) cursor = lines.length - (block.at(-1) === '' ? 1 : 0);
    if (text[line] !== undefined) lines.push(text[line]!);
  }
  return cursor === undefined ? { lines } : { lines, select: caret(cursor, 0) };
}

/** How a container is split when nothing is said: side by side first, then in turn. */
export function nextSplit(slide: Slide, cell: Cell): 'across' | 'down' {
  const around = cell.split ?? parentOf(slide.cell, cell)?.split ?? 'down';
  return around === 'across' ? 'down' : 'across';
}

/** Splits the container with the cursor in two. What it holds stays on the first side, or is shared when it has a text and a picture. */
export function splitCell(lines: string[], { slide, cell = slide?.cell, group }: Selected, split?: 'across' | 'down'): Result {
  if (!slide || !cell) return { lines };
  const { root, node } = nodesOf(lines, slide, cell);
  const way = split ?? nextSplit(slide, cell);
  const last = leavesOf(cell).at(-1)!;
  const { groups } = last;
  let next = -1;
  if (!cell.split) {
    // Text on one side, pictures on the other. Or what follows the selected object.
    next = groups.findIndex((one, k) => k > 0 && isPictures(one) !== isPictures(groups[k - 1]!));
    if (next < 0 && group) next = groups.indexOf(group) + 1;
  }
  const at = groups[next]?.line ?? (groups.length ? groups.at(-1)!.end + 1 : last.line);
  // Another part of the same container is placed as this one. Otherwise, it is the container that says it for both.
  const alike = above(root, node)?.split === way;
  const { own, fit } = alike ? node : { own: '' };
  const first: Node = { ...node, own, fit, sign: undefined, share: 0.5 };
  const second: Node = { own, fit, cells: [], at, empty: !groups[next], added: !groups[next], share: 0.5 };
  if (cell.split && cell.split === way) node.cells = [...node.cells, { ...second, share: node.cells.reduce((sum, one) => sum + one.share, 0) / node.cells.length }];
  else Object.assign(node, { split: way, cells: [first, second], empty: false }, alike ? { own: '', fit: undefined } : {});
  return writeSigns(lines, slide, root);
}

/** Takes a container away: what it holds joins the one before, or the next one. For one that is split, takes its parts away. */
export function mergeCell(lines: string[], { slide, cell }: Selected): Result {
  if (!slide || !cell) return { lines };
  const { root, node } = nodesOf(lines, slide, cell);
  if (cell.split) Object.assign(node, { split: undefined, cells: [] });
  else {
    const parent = above(root, node);
    if (!parent) return { lines };
    const k = parent.cells.indexOf(node);
    const other = parent.cells[k ? k - 1 : 1]!;
    other.share += node.share;
    // The first one leaves its place in the text to the next one.
    if (!k) Object.assign(other, { sign: node.sign, at: node.at });
    parent.cells.splice(k, 1);
  }
  return writeSigns(lines, slide, root);
}

/** Sets the sizes of the parts of a container. `fit`: as large as its content. */
export function setShares(lines: string[], { slide }: Selected, cell: Cell, shares: (number | 'fit')[]): Result {
  if (!slide || shares.length !== cell.cells.length) return { lines };
  const { root, node } = nodesOf(lines, slide, cell);
  node.cells.forEach((one, k) => {
    const share = shares[k]!;
    if (share === 'fit') one.fit = true;
    else Object.assign(one, { share, fit: undefined });
  });
  return writeSigns(lines, slide, root);
}

/** Says how a container places its content: in its sign, or with the title for the whole slide. */
export function setCell(lines: string[], { slide, cell }: Selected, key: CellKey, token?: string): Result {
  if (!slide) return { lines };
  if (!cell || cell === slide.cell) return { lines: setTitle(lines, slide, key, token) };
  const { root, node } = nodesOf(lines, slide, cell);
  const own = withToken(node.own, key, token);
  const parent = above(root, node)!;
  const { level, first, size } = signOf(lines[(node.sign ?? parent.cells[1]!.sign)!]!)!;
  const opens = node.sign === undefined || first;
  const itself = node.sign === undefined ? '' : size;
  // The first part needs a sign only when there is something to say about it.
  const sign = opens && !own && !itself ? '' : [signFor(level), opens && 'first', itself, own && `{${own}}`].filter(Boolean).join(' ');
  if (node.empty) node.added = true;
  // The other signs stay as they are, except those that separate nothing: they could come before the first part.
  const used = (one: Node): number[] => [...(one.sign === undefined || one === node ? [] : [one.sign]), ...one.cells.flatMap(used)];
  const others = used(root);
  return putSigns(lines, slide, new Map(sign ? [[node, sign]] : []), slide.signs.filter((line) => !others.includes(line)));
}

/** A blank line where something can be written in this container, or the line that splits it. */
export function enterCell(lines: string[], slide: Slide, cell: Cell): Result {
  if (cell.split) return { lines, select: caret(cell.cells[1]!.sign!, 0) };
  const after = cellEnd(cell);
  const below = lines[after];
  if (below !== undefined && blank.test(below) && after <= cell.end) return { lines, select: caret(after, 0) };
  if (cell.groups.length) return { lines, select: caret(cell.groups.at(-1)!.end, 0) };
  return { lines: lines.toSpliced(after, 0, ''), select: caret(after, 0) };
}

/** The line after what a container holds. */
const cellEnd = (cell: Cell): number => (cell.groups.length ? cell.groups.at(-1)!.end + 1 : cell.line);

/** The line after the content of the slide, or of this container of it. One still empty is waiting for something. */
function contentEnd(cell: Cell): number {
  const leaves = leavesOf(cell);
  return cellEnd(leaves.find((one) => !one.groups.length) ?? leaves.at(-1)!);
}

/** Inserts lines as a new object: after the selected one, or at the end of the container. Returns its first line too. */
export function insertObject(lines: string[], selected: Selected, line: number, block: string[]): Result & { line: number } {
  const { slide, group, cell, kind } = selected;
  if (!slide) return { lines, line };
  let at = contentEnd(cell ?? slide.cell);
  if (group) at = group.end + 1;
  else if (kind === 'none' && cell && !cell.split && line >= cell.line && line <= cell.end && blank.test(lines[line]!) && ![...slide.notes, ...slide.cites].some((one) => one.line < line)) at = line;
  return put(lines, at, block);
}

/** Takes the selected object away. The cursor goes to the next one of its container, or where the next one will be. */
export function removeObject(lines: string[], { slide, cell, group, part, rank }: Selected): Result {
  if (!slide || !cell || !group) return { lines };
  const row = part?.kind === 'pictures' ? part : undefined;
  if (row && row.pictures.length > 1) {
    const { index, 0: text } = [...lines[row.line]!.matchAll(picture)][rank!]!;
    const [before, after] = [lines[row.line]!.slice(0, index).trimEnd(), lines[row.line]!.slice(index + text.length).trimStart()];
    // The clicks under the row are for its last picture.
    const under = lines.slice(row.line + 1, row.end + 1).filter((line) => after || !animation.test(line));
    const next = !after ? [...before.matchAll(picture)].at(-1)!.index : before ? before.length + 1 : 0;
    return { lines: lines.toSpliced(row.line, row.end - row.line + 1, [before, after].filter(Boolean).join(' '), ...under), select: caret(row.line, next) };
  }
  // A picture under a text: the text stays.
  if (row && !sole(group)) return { lines: cut(lines, row.line, row.end), select: caret(group.line, 0) };
  const k = cell.groups.indexOf(group);
  const [above, below] = [blank.test(lines[group.line - 1] ?? 'x'), blank.test(lines[group.end + 1] ?? 'x')];
  const end = group.end + (below ? 1 : 0);
  // The line above stays if something follows: HTML goes on until a blank line.
  const from = group.line - (above && k && group.end + 1 >= lines.length ? 1 : 0);
  const next = cell.groups[k + 1];
  // A container left empty keeps a line for what comes next.
  const isLast = cell.groups.length === 1;
  const rest = lines.toSpliced(from, end - from + 1, ...(isLast ? [''] : []));
  const at = isLast ? from : next ? next.line - (end - from + 1) : cell.groups[k - 1]!.line;
  // A slide written without its sign could go with its first object, or join the settings.
  if (startsSlide(lines[slide.line]!) || groupsOf(slide)[0] !== group) return { lines: rest, select: caret(at, 0) };
  return { lines: rest.toSpliced(slide.line, 0, '##'), select: caret(at + 1, 0) };
}

/** Shows files: next to the picture at this place if there is one, as a new object otherwise. */
export function insertPictures(lines: string[], deck: Deck, line: number, character: number, names: string[]): Result & { line: number } {
  const selected = select(deck, lines, line, character);
  const text = names.map((name) => `![](${name})`).join(' ');
  if (selected.part?.kind === 'pictures' && line === selected.part.line) {
    return { lines: lines.with(line, `${lines[line]!.trimEnd()} ${text}`), line, select: caret(line, lines[line]!.trimEnd().length + 1) };
  }
  const index = slideAt(deck, line);
  const slide = deck.slides[index];
  const added = slide ? insertObject(lines, selected.slide ? selected : { kind: 'none', index, slide }, line, [text]) : put(lines, lines.length, [text]);
  return { ...added, select: caret(added.line, 0) };
}

/** Adds works at the bottom of the slide. */
export function addCites(lines: string[], slide: Slide, keys: string[]): Result {
  const last = slide.cites.at(-1);
  if (last) {
    const news = keys.filter((key) => !last.keys.includes(key));
    return { lines: lines.with(last.line, `cite: ${[...last.keys, ...news].join(', ')}`), select: caret(last.line, 0) };
  }
  const added = put(lines, contentEnd(slide.cell), [`cite: ${keys.join(', ')}`]);
  return { lines: added.lines, select: caret(added.line, 0) };
}

/** Writes something at the cursor. */
export function type(lines: string[], [line, character]: Place, text: string): Result {
  const now = lines[line]!;
  return { lines: lines.with(line, now.slice(0, character) + text + now.slice(character)), select: caret(line, character + text.length) };
}

/** The line of the notes of the slide, created if needed. */
export function notesOf(lines: string[], slide: Slide): Result {
  const note = slide.notes[0];
  if (note) return { lines, select: caret(note.end, lines[note.end]!.length) };
  const added = put(lines, filled(lines, slide.line, slide.end) + 1, ['note: ']);
  return { lines: added.lines, select: caret(added.line, 6) };
}

// ---------------------------------------------------------------- inside the text

const signs: Partial<Record<MarkKind, [string, string]>> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  sup: ['^', '^'],
  sub: ['~', '~'],
  math: ['$', '$'],
  code: ['`', '`'],
};

/** Part of a line that can be marked: without the bullet, the title sign and the attributes. */
export function markable(line: string): [number, number] {
  const start = /^(?:\s*(?:-|\d+\.)(?:\s+|$)|#{1,3}(?:\s+|$)|note:\s*|\s+)?/i.exec(line)![0].length;
  const text = line.replace(trailing, '').trimEnd();
  return [start, Math.max(start, text.length)];
}

/** Where to go on writing in the selected object, from the start of its line. */
export function writing(lines: string[], { kind, group }: Selected, line: number): Place {
  const first = group?.parts[0]?.line ?? line;
  const at = alone.test(lines[line]!) ? first : line;
  const text = lines[at]!;
  const [, end] = markable(text);
  if (['title', 'text', 'list', 'notes'].includes(kind)) return [at, end];
  if (kind === 'table') return [at, (cellsOf(text)[0]?.from ?? -1) + 1];
  if (kind !== 'math') return [line, 0];
  // Between the two signs, that can be on lines of their own.
  if (/^\s*\$\$\s*$/.test(text)) return at + 1 < lines.length ? [at + 1, lines[at + 1]!.length] : [at, text.length];
  return [at, text.slice(0, end).replace(/\s*\$\$\s*$/, '').length];
}

/** The word at the cursor, when nothing is selected. */
export function wordAt(line: string, character: number): [number, number] {
  const left = /[\p{L}\p{N}_]*$/u.exec(line.slice(0, character))![0].length;
  const right = /^[\p{L}\p{N}_]*/u.exec(line.slice(character))![0].length;
  return [character - left, character + right];
}

/** Marks around the selection, when it is on one line. */
export function marksAt(line: string, from: number, to: number): MarkKind[] {
  return marks(line).filter((mark) => mark.from <= from && mark.to >= to && (from < to || (mark.from < from && mark.to > to))).map((mark) => mark.kind);
}

/** Marks the selection, or takes the mark away if it already has it. */
export function toggleMark(lines: string[], start: Place, end: Place, kind: MarkKind, value = ''): Result {
  const result = [...lines];
  let select: [Place, Place] = [start, end];
  for (let i = start[0]; i <= end[0]; i++) {
    const line = lines[i]!;
    const [first, last] = markable(line);
    let from = i === start[0] ? Math.min(Math.max(start[1], first), line.length) : first;
    let to = i === end[0] ? Math.max(from, Math.min(end[1], line.length)) : last;
    if (from === to) {
      if (start[0] !== end[0]) continue;
      [from, to] = wordAt(line, from);
    }
    while (from < to && /\s/.test(line[from]!)) from++;
    while (to > from && /\s/.test(line[to - 1]!)) to--;
    const present = marks(line).findLast((mark) => (kind === 'color' ? mark.look : mark.kind === kind) && mark.from <= from && mark.to >= to);
    // Words that are animated stay so, with another color or without.
    const look = present?.look && [value, ...readLook(line.slice(...present.look)).signs].filter(Boolean).join(' ');
    if (present?.look && look) {
      result[i] = line.slice(0, present.look[0]) + look + line.slice(present.look[1]);
      select = [[i, present.inner[0]], [i, present.inner[1]]];
      continue;
    }
    if (present) {
      const inner = line.slice(...present.inner);
      result[i] = line.slice(0, present.from) + inner + line.slice(present.to);
      select = [[i, present.from], [i, present.from + inner.length]];
      continue;
    }
    const inner = line.slice(from, to);
    const [before, after] = kind === 'link' ? ['[', '](https://)'] : kind === 'color' ? ['[', `]{${value}}`] : signs[kind]!;
    result[i] = line.slice(0, from) + before + inner + after + line.slice(to);
    const at = from + before.length;
    select = kind === 'link' && inner ? [[i, at + inner.length + 2], [i, at + inner.length + 10]] : [[i, at], [i, at + inner.length]];
  }
  return { lines: result, select: start[0] === end[0] ? select : [[start[0], 0], [end[0], result[end[0]]!.length]] };
}

/** Makes a list of the lines, or takes the list away. */
export function toggleList(lines: string[], from: number, to: number, ordered: boolean): string[] {
  const result = [...lines];
  const chosen: number[] = [];
  for (let i = from; i <= to; i++) if (from === to || !blank.test(lines[i]!)) chosen.push(i);
  const isDone = (line: string) => {
    const found = item.exec(line + (/^\s*(?:-|\d+\.)$/.test(line) ? ' ' : ''));
    return !!found && (found[2] !== undefined) === ordered;
  };
  const remove = chosen.every((i) => isDone(lines[i]!));
  let number = 1;
  for (const i of chosen) {
    const [, indent = '', text = ''] = /^(\s*)(?:(?:-|\d+\.)(?:\s+|$))?(.*)$/.exec(lines[i]!)!;
    result[i] = indent + (remove ? '' : ordered ? `${number++}. ` : '- ') + text;
  }
  return result;
}

const indentOf = (line: string): number => /^\s*/.exec(line)![0].replace(/\t/g, '    ').length;

/** Moves the items of a list one level deeper, or back, with what is under them. Lines that are not in a list stay. */
export function shiftItems(before: string[], from: number, to: number, deeper: boolean): string[] {
  const lines = [...before];
  const isItem = (line: number) => item.test(lines[line]!.replace(/^(\s*(?:-|\d+\.))$/, '$1 '));
  /** An item, or a line that goes on with one. */
  const inList = (line: number) => line >= 0 && line < lines.length && !blank.test(lines[line]!) && (isItem(line) || /^\s/.test(lines[line]!));
  let start = from;
  while (inList(start) && !isItem(start) && inList(start - 1)) start--;
  for (let line = start; line <= to; line++) {
    if (!inList(line) || !isItem(line)) continue;
    const indent = indentOf(lines[line]!);
    let end = line;
    while (inList(end + 1) && !(isItem(end + 1) && indentOf(lines[end + 1]!) <= indent)) end++;
    const over: number[] = [];
    for (let k = line - 1; inList(k); k--) if (isItem(k)) over.push(k);
    let wanted: number | undefined;
    if (deeper) {
      // Under the item just before it, on the same level: with those that are already there.
      const near = over.findIndex((k) => indentOf(lines[k]!) <= indent);
      if (near >= 0 && (indentOf(lines[over[near]!]!) === indent || near > 0)) wanted = near ? indentOf(lines[over[near - 1]!]!) : indentOf(lines[over[0]!]!) + 2;
    } else {
      const parent = over.find((k) => indentOf(lines[k]!) < indent);
      wanted = parent === undefined ? 0 : indentOf(lines[parent]!);
    }
    // Several items move together, or not at all.
    if (wanted === undefined || wanted === indent) return lines;
    for (let k = line; k <= end; k++) lines[k] = ' '.repeat(Math.max(0, indentOf(lines[k]!) + wanted - indent)) + lines[k]!.trimStart();
    line = end;
  }
  return lines;
}

// ---------------------------------------------------------------- the themes, and what they put behind the slides

const holdersOf = (deck: Deck, theme: string): Slide[] => deck.slides.filter((slide) => isRecurring(slide) && slide.theme === theme);
const holder = (deck: Deck, theme: string): string => (theme === deck.theme ? '## {recurring}' : `## {recurring ${tokens.theme(theme)}}`);

/** Adds a recurring element to a theme, and the slide that holds them if there is none. `block` has no name yet. */
export function addRecurring(before: string[], old: Deck, theme: string, name: string, block: (name: string) => string[], first = false): Result & { line: number } {
  const names = recurringOf(old, theme).map((one) => one.name);
  let free = clean(name) || 'Text';
  for (let k = 2; names.includes(free); k++) free = `${clean(name) || 'Text'} ${k}`;
  const [there] = holdersOf(old, theme);
  if (there) return put(before, first ? there.line + 1 : contentEnd(there.cell), block(free));
  const { lines, deck } = explicit(before, old, 0);
  const added = put(lines, lineOf(lines, deck, { after: 'start' }), [holder(deck, theme), '', ...block(free)]);
  return { ...added, line: added.line + 2 };
}

/** The recurring elements of a theme, to give them to another one. */
export function elementsOf(lines: string[], deck: Deck, theme: string): string[] {
  const blocks = holdersOf(deck, theme).map((slide) => lines.slice(slide.line + 1, filled(lines, slide.line, slide.end) + 1));
  return blocks.flatMap((block) => (block.some((line) => !blank.test(line)) ? ['', ...block.slice(block.findIndex((line) => !blank.test(line)))] : []));
}

/** Gives a theme these recurring elements. */
export function giveElements(before: string[], old: Deck, theme: string, elements: string[]): string[] {
  if (!elements.length) return before;
  const { lines, deck } = explicit(before, old, 0);
  return put(lines, lineOf(lines, deck, { after: 'start' }), [holder(deck, theme), ...elements]).lines;
}

/** The names that a slide does not show, for this choice. */
export function setWithout(lines: string[], deck: Deck, slide: Slide, name: string | undefined, shown: boolean): string[] {
  const names = [...new Set(recurringOf(deck, slide.theme).map((one) => one.name))];
  const before = slide.attrs.without === true ? names : (slide.attrs.without ?? []).filter((one) => names.includes(one));
  const after = name === undefined ? (shown ? [] : names) : shown ? before.filter((one) => one !== name) : [...before, name];
  const all = names.length > 0 && names.every((one) => after.includes(one));
  let text = lines;
  let line = slide.line;
  // The name must not change with the content of the element.
  if (name !== undefined && !shown) {
    const found = recurringOf(deck, slide.theme).find((one) => one.name === name);
    if (found) text = nameElement(lines, deck, found.group, name);
    if (found && found.slide.line < line) line += text.length - lines.length;
  }
  return setTitle(text, { ...slide, line }, 'without', after.length ? tokens.without(all ? true : after) : undefined);
}

/** Writes the name of a recurring element, in it. */
const nameElement = (lines: string[], deck: Deck, { line }: Group, name: string): string[] => setAttributes(lines, select(deck, lines, line), { name: tokens.name(name) });

/** Renames a recurring element, in all the themes that have it. */
export function renameRecurring(lines: string[], deck: Deck, old: string, name: string): string[] {
  let text = lines;
  for (const slide of deck.slides) {
    const { without } = slide.attrs;
    if (Array.isArray(without) && without.includes(old)) text = setTitle(text, slide, 'without', tokens.without(without.map((one) => (one === old ? name : one))));
  }
  // From the last one: the lines of the others stay where they are.
  for (const { group } of recurringOf(deck).filter((one) => one.name === old).reverse()) text = nameElement(text, deck, group, name);
  return text;
}

export function removeRecurring(lines: string[], deck: Deck, theme: string, name: string): Result {
  const found = recurringOf(deck, theme).find((one) => one.name === name);
  if (!found) return { lines };
  let text = lines;
  const isLast = recurringOf(deck).filter((one) => one.name === name).length === 1;
  for (const slide of isLast ? deck.slides : []) {
    const { without } = slide.attrs;
    if (!Array.isArray(without) || !without.includes(name)) continue;
    const rest = without.filter((one) => one !== name);
    text = setTitle(text, slide, 'without', rest.length ? tokens.without(rest) : undefined);
  }
  // The slide goes with its last element.
  const { group, slide } = found;
  const alone = recurringOf(deck).filter((one) => one.slide === slide).length === 1 && !slide.notes.length;
  const [from, to] = alone ? [slide.line, slide.end] : [group.line, group.end + (blank.test(lines[group.end + 1] ?? 'x') ? 1 : 0)];
  return { lines: cut(text, from, to) };
}

/** Another theme for the presentation. The recurring elements follow, unless this theme has its own. */
export function useTheme(lines: string[], deck: Deck, name: string): string[] {
  if (name === deck.theme) return lines;
  let text = lines;
  const own = holdersOf(deck, name).filter((slide) => slide.attrs.theme);
  if (own.length) {
    for (const slide of holdersOf(deck, deck.theme)) if (!slide.attrs.theme) text = setTitle(text, slide, 'theme', tokens.theme(deck.theme));
    for (const slide of own) text = setTitle(text, slide, 'theme');
  }
  return setSetting(text, 'theme', name === firstTheme && !deck.settings.theme ? '' : name);
}

/** A theme has another name: everywhere in the presentation too. */
export function renameTheme(lines: string[], deck: Deck, old: string, name: string): string[] {
  let text = deck.settings.theme === old ? setSetting(lines, 'theme', name) : lines;
  for (const one of [...deck.sections, ...deck.slides]) if (one.attrs.theme === old) text = setTitle(text, one, 'theme', tokens.theme(name));
  return text;
}

/** A theme does not exist any more: its slides take the one above, and its recurring elements go with it. Those of the presentation stay. */
export function dropTheme(before: string[], old: Deck, name: string): string[] {
  let lines = old.settings.theme === name ? setSetting(useTheme(before, old, firstTheme), 'theme', '') : before;
  const deck = parse(lines.join('\n'), old.themes);
  for (const one of [...deck.sections, ...deck.slides].sort((a, b) => b.line - a.line)) {
    if (one.attrs.theme === name) lines = 'cell' in one && isRecurring(one) ? cut(lines, one.line, one.end) : setTitle(lines, one, 'theme');
  }
  return lines;
}
