// What the commands and the mouse do to the text: lines in, lines out.
import { sectionAt, slideAt, type Deck, type Group, type Slide, type Step } from './model.ts';
import { alone, bars, blank, comment, item, namedSizes, picture, readSetting, trailing } from './parse.ts';
import { marks, type MarkKind } from './inline.ts';
import { sole, units, type Properties, type Selected } from './select.ts';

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

/** The smallest replacement that leads from one text to the other. */
export function change(before: string[], after: string[]): Change | undefined {
  const most = Math.min(before.length, after.length);
  let top = 0;
  while (top < most && before[top] === after[top]) top++;
  let tail = 0;
  while (tail < most - top && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const old = before.slice(top, before.length - tail);
  const text = after.slice(top, after.length - tail);
  if (!old.length && !text.length) return undefined;
  const last: Place = [before.length - 1, before.at(-1)!.length];
  if (!old.length) return tail ? { start: [top, 0], end: [top, 0], text: text.join('\n') + '\n' } : { start: last, end: last, text: '\n' + text.join('\n') };
  if (!text.length) return tail ? { start: [top, 0], end: [top + old.length, 0], text: '' } : { start: top ? [top - 1, before[top - 1]!.length] : [0, 0], end: last, text: '' };
  // Only the characters that differ, so that the cursor stays in place.
  const [first, final] = [old[0]!, old.at(-1)!];
  const [newFirst, newFinal] = [text[0]!, text.at(-1)!];
  let left = 0;
  while (left < Math.min(first.length, newFirst.length) && first[left] === newFirst[left]) left++;
  const room = Math.min(final.length - (old.length === 1 ? left : 0), newFinal.length - (text.length === 1 ? left : 0));
  let right = 0;
  while (right < room && final[final.length - 1 - right] === newFinal[newFinal.length - 1 - right]) right++;
  const joined = text.join('\n');
  return { start: [top, left], end: [top + old.length - 1, final.length - right], text: joined.slice(left, joined.length - right) };
}

// ---------------------------------------------------------------- blocks of lines

const caret = (line: number, character: number): [Place, Place] => [[line, character], [line, character]];

/** Last line with something on it, from `line` to `end`. */
function filled(lines: string[], line: number, end: number): number {
  while (end > line && blank.test(lines[end]!)) end--;
  return end;
}

/** Puts a block before the line `at`, between blank lines. `line` is where it starts in the result. */
function put(lines: string[], at: number, block: string[]): { lines: string[]; line: number } {
  const above = at > 0 && !blank.test(lines[at - 1]!) ? [''] : [];
  const below = at < lines.length && !blank.test(lines[at]!) ? [''] : [];
  // An empty last line stays the last one.
  const result = [...lines.slice(0, at), ...above, ...block, ...below, ...lines.slice(at)];
  if (lines.length === 1 && lines[0] === '') result.pop();
  return { lines: result, line: at + above.length };
}

const cut = (lines: string[], line: number, end: number): string[] => {
  const rest = [...lines.slice(0, line), ...lines.slice(end + 1)];
  return rest.length ? rest : [''];
};

// ---------------------------------------------------------------- attributes

type Key = 'w' | 'at' | 'size' | 'step' | 'dark' | 'hide';

/** Where attributes are written: alone on a line, at its end, or after a picture. */
type Spot = { line: number; how: 'alone' | 'end' } | { line: number; how: 'picture'; rank: number };

const keyOf = (token: string): string => (token.startsWith('+') ? 'step' : /^(?:w|at|size)(?==)/.exec(token)?.[0] ?? token);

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
    const match = [...line.matchAll(picture)][spot.rank]!;
    const from = match.index + /^!\[[^\]]*\]\([^)]*\)/.exec(match[0])![0].length;
    return { from, to: match[3] === undefined ? from : match.index + match[0].length, inner: match[3] ?? '' };
  }

  has(spot: Spot, key: Key): boolean {
    return this.#find(spot).inner.split(/\s+/).some((token) => keyOf(token) === key);
  }

  write(spot: Spot, key: Key, token?: string): void {
    const { from, to, inner } = this.#find(spot);
    const tokens = inner.split(/\s+/).filter(Boolean);
    const at = tokens.findIndex((one) => keyOf(one) === key);
    const rest = tokens.filter((one) => keyOf(one) !== key);
    if (token) rest.splice(at < 0 ? rest.length : at, 0, token);
    const line = this.lines[spot.line]!;
    const text = rest.length ? `{${rest.join(' ')}}` : '';
    this.lines[spot.line] = line.slice(0, from) + (text && from ? ' ' : '') + text + line.slice(to);
    if (spot.how === 'alone') this.#empty[text ? 'delete' : 'add'](spot.line);
  }

  done(): string[] {
    return this.lines.filter((_, line) => !this.#empty.has(line));
  }
}

/** Lines of the group that hold nothing but attributes. */
const own = (lines: string[], group: Group): Spot[] => {
  const spots: Spot[] = [];
  for (let line = group.line; line <= group.end; line++) {
    if (alone.test(lines[line]!) && !group.parts.some((part) => line >= part.line && line <= part.end)) spots.push({ line, how: 'alone' });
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
    if (key === 'at' && group!.attrs.at) return { all: shared, best: shared[0] };
    return { all: only && part.pictures.length === 1 ? [spot, ...shared] : [spot], best: spot };
  }
  const ends: Spot[] = [];
  if (only?.kind === 'text') for (let line = only.line; line <= only.end; line++) ends.push({ line, how: 'end' });
  if (only?.kind === 'math') ends.push({ line: only.end, how: 'end' });
  const oneLine = only && (only.kind === 'math' || only.line === only.end) ? ends.at(-1) : undefined;
  return { all: [...shared, ...ends], best: shared[0] ?? oneLine };
}

/** Sets or removes attributes of the selected object. */
export function setAttributes(lines: string[], selected: Selected, tokens: Partial<Record<Key, string | undefined>>): string[] {
  const { group } = selected;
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

const short = (value: number): number => +value.toFixed(1);
export const tokens = {
  at: (x: number, y: number) => `at=${short(x)},${short(y)}`,
  w: (width: number) => `w=${short(width)}`,
  size: (size: number) => `size=${Object.keys(namedSizes).find((name) => namedSizes[name] === size) ?? size}`,
  step: (effect: Step) => (effect === 'none' ? '+' : `+${effect}`),
};

/** At start, on one click, or one element per click. */
export function setAppear(lines: string[], selected: Selected, appear: Properties['appear'], effect: Step): string[] {
  const { group, part } = selected;
  if (!group) return lines;
  if (part?.kind === 'pictures') return setAttributes(lines, selected, { step: appear === 'start' ? undefined : tokens.step(effect) });
  const text = new Attributes(lines);
  const spots: Spot[] = own(lines, group);
  for (const one of group.parts) {
    if (one.kind === 'pictures') one.pictures.forEach((_, rank) => spots.push({ line: one.line, how: 'picture', rank }));
    else if (one.kind === 'math') spots.push({ line: one.end, how: 'end' });
    else if (one.kind !== 'html') for (let line = one.line; line <= one.end; line++) if (!comment.test(lines[line]!)) spots.push({ line, how: 'end' });
  }
  for (const spot of spots) if (text.has(spot, 'step')) text.write(spot, 'step');
  if (appear === 'each') {
    for (const { line, rank } of units(group)) {
      text.write(rank === undefined ? { line, how: 'end' } : { line, how: 'picture', rank }, 'step', tokens.step(effect));
    }
  } else if (appear === 'click') {
    const { best } = spotsOf(lines, selected, 'step');
    if (best) text.write(best, 'step', tokens.step(effect));
    else text.lines[group.line] = `{${tokens.step(effect)}}\n${text.lines[group.line]}`;
  }
  return text.done().flatMap((line) => line.split('\n'));
}

/** Turns an attribute of the slide on or off. */
export function setSlide(lines: string[], slide: Slide, key: 'dark' | 'hide', on: boolean): string[] {
  const titled = /^##/.test(lines[slide.line]!);
  const text = new Attributes(titled ? lines : [...lines.slice(0, slide.line), '##', ...lines.slice(slide.line)]);
  text.write({ line: slide.line, how: 'end' }, key, on ? key : undefined);
  return text.done();
}

// ---------------------------------------------------------------- settings

/** Writes a setting at the top of the file, or removes it when `value` is empty. */
export function setSetting(lines: string[], name: string, value: string): string[] {
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (blank.test(line) || comment.test(line)) continue;
    const found = readSetting(line);
    if (!found) break;
    if (found[0] === name) return value ? lines.with(i, `${name}: ${value}`) : cut(lines, i, i);
    last = i;
  }
  if (!value) return lines;
  if (last >= 0) return lines.toSpliced(last + 1, 0, `${name}: ${value}`);
  return put(lines, 0, [`${name}: ${value}`]).lines;
}

// ---------------------------------------------------------------- the plan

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

export function addSlide(lines: string[], deck: Deck, line: number, name: string): Result {
  const added = put(lines, lineOf(lines, deck, here(deck, line)), [`## ${name}`]);
  return { lines: added.lines, select: title(added.line, '##', name) };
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
  const added = put(lines, end + 1, /^##/.test(block[0]!) ? block : ['##', ...block]);
  return { lines: added.lines, select: caret(added.line, 0) };
}

export function deleteSlide(lines: string[], slide: Slide): Result {
  const rest = cut(lines, slide.line, slide.end);
  return { lines: rest, select: caret(Math.min(slide.line, rest.length - 1), 0) };
}

/** Moves the lines from `line` to `end` before the line `at`. */
function move(lines: string[], line: number, end: number, at: number): Result {
  if (at >= line && at <= end + 1) return { lines };
  const block = lines.slice(line, filled(lines, line, end) + 1);
  if (at < line) {
    const moved = put(cut(lines, line, end), at, block);
    return { lines: moved.lines, select: caret(moved.line, 0) };
  }
  const moved = put(lines, at, block);
  return { lines: cut(moved.lines, line, end), select: caret(moved.line - (end - line + 1), 0) };
}

export const moveSlide = (lines: string[], deck: Deck, index: number, drop: Drop): Result => {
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
    return [...(k ? [''] : []), ...(/^#/.test(block[0]!) ? block : ['##', ...block])];
  });
}

/** Inserts slides taken elsewhere. A block with sections goes after the current section, so as not to cut it in two. */
export function insertSlides(lines: string[], deck: Deck, line: number, block: string[], drop?: Drop): Result {
  const current = sectionAt(deck, line);
  const place = drop ?? (block.some((one) => /^#(?!#)/.test(one)) && current >= 0 ? { after: 'sectionEnd' as const, index: current } : here(deck, line));
  const added = put(lines, lineOf(lines, deck, place), block);
  return { lines: added.lines, select: caret(added.line, 0) };
}

// ---------------------------------------------------------------- the slide

const isPictures = (group: Group) => group.parts.length > 0 && group.parts.every((part) => part.kind === 'pictures');

/** Gives the slide columns with these widths (`1/2`), or takes them away when there is none. */
export function setLayout(lines: string[], selected: Selected, widths: string[]): Result {
  const { slide } = selected;
  if (!slide) return { lines };
  const found = selected.columns ?? slide.blocks.find((block) => block.kind === 'columns');
  if (!found) {
    if (!widths.length) return { lines };
    const groups = slide.blocks as Group[];
    if (!groups.length) {
      const added = put(lines, contentEnd(lines, slide), widths.flatMap((width, k) => [...(k ? [''] : []), `||| ${width}`]));
      return { lines: added.lines, select: caret(added.line, lines.length) };
    }
    // Text on one side, pictures on the other.
    const edge = groups.findIndex((group, k) => k > 0 && isPictures(group) !== isPictures(groups[k - 1]!));
    const second = edge < 0 ? groups.at(-1)!.end + 1 : groups[edge]!.line;
    let result = put(lines, second, widths.slice(1).flatMap((width, k) => [...(k ? [''] : []), `||| ${width}`]));
    const bar = result.line;
    result = put(result.lines, groups[0]!.line, [`||| ${widths[0]}`]);
    return { lines: result.lines, ...(edge < 0 ? { select: caret(bar + (result.lines.length - lines.length > 0 ? shift(result.lines, bar) : 0), 0) } : {}) };
  }

  const { columns } = found;
  const text: (string | undefined)[] = [...lines];
  /** Takes a bar away, but not the blank line that it was. */
  const drop = (line: number) => {
    const near = (at: number) => text[at] === undefined || blank.test(text[at]!);
    text[line] = near(line - 1) || near(line + 1) ? undefined : '';
  };
  columns.forEach((column, k) => {
    if (widths[k]) text[column.line] = lines[column.line]!.replace(/^(\|\|\|\s*)[^\s{]+/, `$1${widths[k]}`);
    else drop(column.line);
  });
  const last = columns.at(-1)!;
  if (!widths.length && bars.exec(lines[last.end + 1] ?? '')?.[1] === '') drop(last.end + 1);
  const kept = text.filter((line) => line !== undefined);
  if (widths.length <= columns.length) return { lines: kept };
  const end = filled(lines, last.line, last.groups.at(-1)?.end ?? last.line);
  const added = put(kept, end + 1, widths.slice(columns.length).flatMap((width, k) => [...(k ? [''] : []), `||| ${width}`]));
  return { lines: added.lines, select: caret(added.line, 0) };
}

/** The bar moved down when the first one was written above it. */
const shift = (lines: string[], bar: number): number => {
  let by = 0;
  while (by < 4 && !bars.test(lines[bar + by] ?? '')) by++;
  return by < 4 ? by : 0;
};

/** The line after the content of the slide, before its notes. */
function contentEnd(lines: string[], slide: Slide): number {
  const block = slide.blocks.at(-1);
  if (!block) return /^##/.test(lines[slide.line]!) ? slide.line + 1 : slide.line;
  if (block.kind === 'group') return block.end + 1;
  // A column still empty is waiting for something.
  const empty = block.columns.find((column) => !column.groups.length);
  const last = block.columns.at(-1)!;
  return empty ? empty.line + 1 : (last.groups.at(-1)?.end ?? last.line) + 1;
}

/** Inserts lines as a new object: after the selected one, or at the end of the slide. Returns its first line too. */
export function insertObject(lines: string[], selected: Selected, line: number, block: string[]): Result & { line: number } {
  const { slide, group, column, kind } = selected;
  if (!slide) return { lines, line };
  let at = contentEnd(lines, slide);
  if (group) at = group.end + 1;
  else if (kind === 'column') at = column!.line + 1;
  else if (kind === 'none' && blank.test(lines[line]!) && !slide.notes.some((note) => note.line < line)) at = line;
  return put(lines, at, block);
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
function markable(line: string): [number, number] {
  const start = /^(?:\s*(?:-|\d+\.)\s+|#{1,3}\s+|note:\s*|\s+)?/i.exec(line)![0].length;
  const text = line.replace(trailing, '').trimEnd();
  return [start, Math.max(start, text.length)];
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
    const present = marks(line).findLast((mark) => mark.kind === kind && mark.from <= from && mark.to >= to);
    let inner = line.slice(from, to);
    if (present && !(kind === 'color' && value)) {
      inner = line.slice(...present.inner);
      result[i] = line.slice(0, present.from) + inner + line.slice(present.to);
      select = [[i, present.from], [i, present.from + inner.length]];
      continue;
    }
    if (present) {
      [from, to] = [present.from, present.to];
      inner = line.slice(...present.inner);
    }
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
