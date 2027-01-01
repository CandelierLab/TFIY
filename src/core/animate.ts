// What the commands do to the groups and to the animations of a slide: lines in, lines out.
import { animatedIn, animationsOf, groupsIn, isSimple, lastClick, nameOf, objectsOf, tidy, writeSign, type Animated, type Item, type ItemKind } from './clicks.ts';
import { addSign, caret, markable, removeObject, setAttributes, type Place, type Result } from './edit.ts';
import { marks, plain } from './inline.ts';
import { isRecurring, isShowing, type Animation, type Deck, type LayerStep, type Slide } from './model.ts';
import { alone, comment, item, parse, picture } from './parse.ts';
import { select, spotOf, units, type Selected } from './select.ts';

type Effect = Pick<Animation, 'does' | 'how' | 'color'>;
export type Way = 'sooner' | 'later' | 'then';

const read = (lines: string[], { themes }: Deck, index: number): Slide => parse(lines.join('\n'), themes).slides[index]!;

/** Replaces characters inside lines, in several places. */
function rewrite(lines: string[], all: { line: number; from: number; to: number; text: string }[]): string[] {
  const result = [...lines];
  for (const { line, from, to, text } of all.toSorted((a, b) => b.from - a.from)) result[line] = result[line]!.slice(0, from) + text + result[line]!.slice(to);
  return result;
}

const byTime = (a: Animation, b: Animation) => a.click - b.click || a.rank - b.rank;

/** Writes when each animation comes: with numbers only if there is a need for them. Those of an object are in the order of time. */
function write(lines: string[], deck: Deck, index: number, numbered?: true): string[] {
  const slide = read(lines, deck, index);
  // What is behind the slides does not move.
  if (isRecurring(slide)) return lines;
  const all = animatedIn(slide).flatMap(({ steps }) => {
    const sorted = steps.toSorted(byTime);
    if (steps.every((one, k) => one === sorted[k]) || steps.some(({ line }) => line !== steps[0]!.line)) return steps;
    const places = steps.toSorted((a, b) => a.from - b.from);
    return sorted.map((one, k): Animation => ({ ...one, from: places[k]!.from, to: places[k]!.to }));
  });
  const signs = numbered ?? !isSimple(all);
  return rewrite(lines, all.map((one) => ({ ...one, text: writeSign(one, signs) })));
}

/** The object, as the other commands know it. */
const chosenOf = (lines: string[], deck: Deck, one: Pick<Item, 'line' | 'rank'>): Selected => select(deck, lines, ...spotOf(lines, deck, one));

// ---------------------------------------------------------------- what can be animated

/** Something that can be animated. `line` is the one of an object, of an item, of words, or of the picture that has this layer. */
export type Aim =
  | { on: 'object' | 'item'; line: number; rank?: number }
  | { on: 'words'; line: number; from: number; to: number }
  | { on: 'layer'; line: number; name: string };

const aimOf = ({ line, rank }: Pick<Item, 'line' | 'rank'>): Aim => ({ on: 'object', line, ...(rank === undefined ? {} : { rank }) });

/** An animation of a slide, as the lists show it. `which` is its place among all of them. */
export interface Clip extends Effect {
  which: number;
  on: Animated['on'];
  what: ItemKind;
  name: string;
  click: number;
  rank: number;
  /** Of a picture: the layers that appear, and those that disappear. */
  layers?: [show: string[], hide: string[]];
}
export const clipsOf = (slide: Slide): Clip[] =>
  animatedIn(slide)
    .flatMap(({ on, what, name, steps }) => steps.map((step) => ({ on, what, name, step })))
    .map(({ on, what, name, step }, which) => {
      const { does, how, color, click, rank } = step;
      const { show, hide } = step as Partial<LayerStep>;
      return { which, on, what, name, does, how, ...(color ? { color } : {}), click, rank, ...(show && hide ? { layers: [show, hide] } : {}) };
    });

/** A part of the selection that can be animated, and what happens to it. */
export interface Part {
  key: string;
  on: 'words' | 'item' | 'object' | 'group' | 'objects' | 'layer';
  name: string;
  /** What appears or disappears: one object is enough for a group. */
  aims: Aim[];
  /** What can have another color. */
  inks: Aim[];
  /** It has several elements, that can appear one by one. */
  several: boolean;
  clips: Clip[];
}

/** The parts of the selection that can be animated. The first one is what the cursor points at. */
export function partsOf(lines: string[], slide: Slide | undefined, chosen: Selected[], [start, end]: [Place, Place], layers: string[] = []): Part[] {
  if (!slide || isRecurring(slide)) return [];
  const all = animatedIn(slide);
  let which = 0;
  const steps = all.flatMap((one) => one.steps.map((step) => ({ one, step, which: which++ })));
  const clips = clipsOf(slide);
  const clipsIf = (test: (one: Animated, step: Animation) => boolean) => steps.filter(({ one, step }) => test(one, step)).map(({ which }) => clips[which]!);
  const objects = objectsOf(slide);
  const mine = chosen.flatMap(({ group, part, rank }) => objects.filter((one) => one.group === group && (part?.kind === 'pictures' ? one.picture === part.pictures[rank!] : !one.picture)));
  const groups = groupsIn(slide);
  const groupOf = (one: Item) => ((groups.get(nameOf(one) ?? '')?.length ?? 0) > 1 ? nameOf(one) : undefined);
  const names = new Set(mine.map(groupOf).filter((name) => name !== undefined));
  const whole: Omit<Part, 'key' | 'on' | 'name' | 'several'> = {
    aims: [...new Set(mine.map((one) => groups.get(groupOf(one) ?? '')?.[0] ?? one))].map(aimOf),
    inks: mine.filter((one) => !one.picture).map(aimOf),
    clips: clipsIf((one) => (one.on === 'group' ? names.has(one.name) : one.on === 'object' && mine.some((item) => isSame(item, one.object)))),
  };
  const [first] = mine;
  if (mine.length > 1) return [{ key: 'object', on: names.size === 1 && mine.every(groupOf) ? 'group' : 'objects', name: names.size === 1 && mine.every(groupOf) ? [...names][0]! : String(mine.length), several: false, ...whole }];

  const parts: Part[] = [];
  const { kind } = chosen[0] ?? {};
  const within = first?.group.parts.find((part) => start[0] >= part.line && start[0] <= part.end);
  // Not a comment, nor the line under the header of a table.
  const isText = kind === 'title' || (!comment.test(lines[start[0]]!) && !alone.test(lines[start[0]]!) && (within?.kind === 'text' || within?.kind === 'list' || (within?.kind === 'table' && within.rows.some(({ line }) => line === start[0]))));
  if (isText && start[0] === end[0] && slide.line <= start[0]) {
    const found = wordsAt(lines[start[0]]!, start[1], end[1]);
    if (found) {
      const [from, to] = found;
      parts.push({ key: 'words', on: 'words', name: plain(lines[start[0]]!.slice(from, to)), aims: [{ on: 'words', line: start[0], from, to }], inks: [{ on: 'words', line: start[0], from, to }], several: false, clips: clipsIf((one) => one.on === 'words' && one.line === start[0] && one.range![0] === from) });
    }
  }
  if (!first) return parts;
  const { group, picture: shown } = first;
  if (!shown && within && (within.kind === 'list' || within.kind === 'table')) {
    const at = within.kind === 'list' ? within.items.findLast((one) => one.line <= start[0]) : within.rows.slice(within.header ? 1 : 0).find((one) => one.line === start[0]);
    if (at) {
      const aim: Aim = { on: 'item', line: at.line };
      parts.push({ key: 'item', on: 'item', name: plain('cells' in at ? at.cells.filter(Boolean).join(' · ') : at.lines[0]!), aims: [aim], inks: [aim], several: false, clips: clipsIf((one) => one.on === 'item' && one.line === at.line) });
    }
  }
  const several = !shown && units(group).length > 1;
  const name = groupOf(first);
  parts.push({ key: 'object', on: name ? 'group' : 'object', name: name ?? shown?.src.replace(/^.*\//, '') ?? '', several, ...whole });
  // The lines with the layers are under the last picture of a row.
  const row = group.parts.find((part) => part.kind === 'pictures' && part.pictures.includes(shown!));
  if (row?.kind === 'pictures' && row.pictures.at(-1) === shown) {
    const known = [...new Set([...layers, ...(shown!.steps ?? []).flatMap(layersOf)])];
    const stepAt = shown!.steps?.find((one) => one.line === start[0]);
    const now = stepAt && layersOf(stepAt)[0];
    for (const layer of known) {
      const part: Part = { key: `layer ${layer}`, on: 'layer', name: layer, aims: [{ on: 'layer', line: first.line, name: layer }], inks: [], several: false, clips: clipsIf((one, step) => one.on === 'layers' && isSame(first, one.object) && layersOf(step).includes(layer)) };
      // With the cursor on its line, it is the one to look at.
      if (layer === now) parts.unshift(part);
      else parts.push(part);
    }
  }
  return parts;
}

const isSame = (a: Item, b: Item | undefined): boolean => a.group === b?.group && a.picture === b.picture;
const layersOf = (step: Animation): string[] => {
  const { show = [], hide = [] } = step as Partial<LayerStep>;
  return [...show, ...hide];
};

/** The words selected in a line, or those already animated around the cursor. */
function wordsAt(line: string, start: number, end: number): [number, number] | undefined {
  const near = marks(line).find((mark) => mark.look && mark.from < Math.max(end, start + 1) && mark.to > start);
  if (near) return near.inner;
  const [first, last] = markable(line);
  let [from, to] = [Math.max(first, start), Math.min(last, end)];
  while (from < to && /\s/.test(line[from]!)) from++;
  while (to > from && /\s/.test(line[to - 1]!)) to--;
  // Half of a bold word, or a piece of an equation: the whole of it.
  for (let k = 0, all = marks(line); k < all.length; k++) {
    const { kind, from: left, to: right, inner } = all[k]!;
    const isIn = from >= inner[0] && to <= inner[1] && !['math', 'code', 'link'].includes(kind);
    if (from >= to || left >= to || right <= from || isIn || (from <= left && to >= right)) continue;
    [from, to] = [Math.min(from, left), Math.max(to, right)];
    k = -1;
  }
  // A tag of HTML is not words.
  if ([from, to].some((at) => /<[^<>]*$/.test(line.slice(0, at)) && /^[^<>]*>/.test(line.slice(at)))) return undefined;
  // A link or a citation could not go between brackets, nor several cells of a table.
  return from < to && !/[[\]]/.test(line.slice(from, to)) && !(/^\s*\|/.test(line) && line.slice(from, to).includes('|')) ? [from, to] : undefined;
}

// ---------------------------------------------------------------- animations

/** Adds an animation after all the others, on a click of its own: the same one for all, or one for each. */
export function animate(lines: string[], deck: Deck, index: number, aims: Aim[], effect: Effect, each = false): string[] {
  const slide = deck.slides[index];
  if (!slide || !aims.length) return lines;
  const all = animationsOf(slide);
  const signs = all.map((one) => ({ ...one, text: writeSign(one, true) }));
  // The numbers move what is after them.
  const moved = (line: number, at: number) => signs.reduce((sum, one) => sum + (one.line === line && one.to <= at ? one.text.length - (one.to - one.from) : 0), at);
  const last = lastClick(all);
  let text = rewrite(lines, signs);
  const numbered = parse(text.join('\n'), deck.themes);
  const place = (aim: Aim) => [aim.line, aim.on === 'words' ? aim.from : 0] as const;
  // From the last one: the others stay where they are.
  for (const [aim, k] of aims.map((aim, k) => [aim, k] as const).sort(([a], [b]) => place(b)[0] - place(a)[0] || place(b)[1] - place(a)[1])) {
    const when = { click: last + 1 + (each ? k : 0), rank: 0 };
    const sign = writeSign({ ...effect, ...when }, true);
    if (aim.on === 'words') text = text.with(aim.line, withWords(text[aim.line]!, moved(aim.line, aim.from), moved(aim.line, aim.to), sign));
    else if (aim.on === 'item') text = addSign(text, aim, sign);
    else {
      // The lines with the layers are under the last picture.
      const selected = chosenOf(text, numbered, aim.on === 'layer' ? { line: aim.line, rank: [...text[aim.line]!.matchAll(picture)].length - 1 } : aim);
      if (aim.on !== 'layer') text = addSign(text, selected, sign);
      else if (selected.part) text = text.toSpliced(selected.part.end + 1, 0, `${writeSign({ ...effect, ...when, does: 'layers' }, true)} ${effect.does === 'hide' ? 'hide' : 'show'} ${aim.name}`);
    }
  }
  return write(text, deck, index);
}

/** The same for several objects, that appear or disappear together: `old` is what each of them did on its own. */
export function animateTogether(lines: string[], deck: Deck, index: number, aims: Aim[], effect: Effect, old: number[]): string[] {
  const places = placesOf(deck.slides[index]!, aims);
  const text = removeAnimations(lines, deck, index, old);
  const now = parse(text.join('\n'), deck.themes);
  const objects = objectsOf(now.slides[index]!);
  return animate(text, now, index, places.map((k) => aimOf(objects[k]!)), effect);
}

/** `[words]{+2}`, or one more animation for words that already have some. */
function withWords(line: string, from: number, to: number, sign: string): string {
  const near = marks(line).find((mark) => mark.look && mark.inner[0] <= from && mark.inner[1] >= to);
  if (near) return `${line.slice(0, near.look![1])} ${sign}${line.slice(near.look![1])}`;
  return `${line.slice(0, from)}[${line.slice(from, to)}]{${sign}}${line.slice(to)}`;
}

/** The same words of a line, once what is written around them has changed. */
export function follow(before: string, after: string, from: number, to: number): [number, number] | undefined {
  const words = before.slice(from, to);
  if (!words) return undefined;
  // What is between braces is not words.
  const clear = (line: string) => line.replace(/\{[^{}]*\}/g, (all) => ' '.repeat(all.length));
  const others = clear(before).slice(0, from).split(words).length;
  let at = -1;
  for (let k = 0; k < others; k++) {
    at = clear(after).indexOf(words, at + 1);
    if (at < 0) return undefined;
  }
  return [at, at + words.length];
}

/** Takes signs out of the text, with the braces and the lines that they leave empty. */
function without(lines: string[], signs: Animation[]): string[] {
  const text: (string | undefined)[] = [...lines];
  for (const { does, line, from, to } of signs.toSorted((a, b) => b.from - a.from)) {
    const now = text[line];
    if (now === undefined) continue;
    if (does === 'layers') {
      text[line] = undefined;
      continue;
    }
    const words = marks(now).find((mark) => mark.look && mark.look[0] <= from && mark.look[1] >= to);
    let [left, right] = [now.slice(0, from).trimEnd(), now.slice(to).trimStart()];
    if (left.endsWith('{') && right.startsWith('}')) {
      if (words) [left, right] = [now.slice(0, words.from) + now.slice(...words.inner), now.slice(words.to)];
      else [left, right] = [left.slice(0, -1).trimEnd(), right.slice(1)];
    } else if (!left.endsWith('{') && !right.startsWith('}')) left += ' ';
    text[line] = left + right;
    if (!(left + right).trim()) text[line] = undefined;
  }
  return text.filter((line) => line !== undefined);
}

/** Takes animations away. The others stay on their clicks. */
export function removeAnimations(lines: string[], deck: Deck, index: number, which: number[]): string[] {
  const text = write(lines, deck, index, true);
  const all = animationsOf(read(text, deck, index));
  return write(without(text, all.filter((_, k) => which.includes(k))), deck, index);
}

/** Another effect, or another color. */
export function changeAnimation(lines: string[], deck: Deck, index: number, which: number, effect: Partial<Effect>): string[] {
  const all = animationsOf(deck.slides[index]!);
  return write(rewrite(lines, all.map((one, k) => ({ ...one, text: writeSign(k === which ? { ...one, ...effect } : one, true) }))), deck, index);
}

/** Moves animations in time. There, a half is between two clicks. */
function retime(lines: string[], deck: Deck, index: number, move: (times: { click: number; rank: number }[]) => void): string[] {
  const all = animationsOf(deck.slides[index]!);
  const times = all.map(({ click, rank }) => ({ click, rank }));
  move(times);
  tidy(times);
  return write(rewrite(lines, all.map((one, k) => ({ ...one, text: writeSign({ ...one, ...times[k]! }, true) }))), deck, index);
}

/** Moves an animation: to the click before or after, right after another one, or to a given place. */
export function moveAnimation(lines: string[], deck: Deck, index: number, which: number, to: Way | [click: number, rank: number]): string[] {
  return retime(lines, deck, index, (times) => {
    const one = times[which];
    if (!one) return;
    const others = times.filter((other) => other !== one);
    const alone = !others.some(({ click }) => click === one.click);
    if (typeof to !== 'string') [one.click, one.rank] = to;
    else if (to !== 'then') {
      const by = to === 'sooner' ? -1 : 1;
      // Nothing further.
      if (alone && (by < 0 ? one.click === 1 : one.click === lastClick(times))) return;
      Object.assign(one, { click: one.click + by || 0.5, rank: 0 });
    } else if (one.rank) Object.assign(one, { click: one.click + 0.5, rank: 0 });
    else {
      const click = alone ? one.click - 1 : one.click;
      if (click) Object.assign(one, { click, rank: 1 + Math.max(...others.filter((other) => other.click === click).map(({ rank }) => rank)) });
    }
  });
}

/** The elements of an object appear one after the other: from the click where it appeared, or after all the others. */
export function oneByOne(lines: string[], deck: Deck, index: number, { line, rank }: Pick<Item, 'line' | 'rank'>): string[] {
  const isWanted = (one: Item) => one.line === line && one.rank === rank;
  const k = objectsOf(deck.slides[index]!).findIndex(isWanted);
  if (k < 0) return lines;
  const old = animatedIn(deck.slides[index]!).flatMap(({ on, object, steps }) => steps.map((step) => ({ mine: step.does === 'appear' && (on === 'object' || on === 'item') && !!object && isWanted(object), how: step.how, click: step.click })));
  const text = removeAnimations(lines, deck, index, old.flatMap(({ mine }, k) => (mine ? [k] : [])));
  const now = parse(text.join('\n'), deck.themes);
  const { group } = objectsOf(now.slides[index]!)[k]!;
  const result = animate(text, now, index, units(group).map((unit): Aim => ({ on: 'item', ...unit })), { does: 'appear', how: old.find(({ mine }) => mine)?.how ?? 'none' }, true);
  if (!old.some(({ mine }) => mine)) return result;
  const from = Math.min(...old.flatMap(({ mine, click }) => (mine ? [click] : [])));
  const others = old.filter(({ mine }) => !mine);
  const before = new Set(others.map(({ click }) => click).filter((click) => click < from)).size;
  // The first one stays with what was on the same click. The next ones come before the click that follows.
  const first = before + (others.some(({ click }) => click === from) ? 1 : 0.5);
  const last = lastClick(animationsOf(now.slides[index]!));
  return retime(result, parse(result.join('\n'), deck.themes), index, (times) => {
    const added = times.filter(({ click }) => click > last);
    for (const one of added) one.click = first + ((one.click - last - 1) / added.length) * 0.5;
  });
}

// ---------------------------------------------------------------- groups

/** Does the same to several objects of a text. From the last one: the lines of the others do not move. */
export function toAll(lines: string[], chosen: Selected[], run: (lines: string[], selected: Selected) => string[]): string[] {
  const place = ({ group, part }: Selected) => part?.line ?? group?.line ?? -1;
  return chosen.toSorted((a, b) => place(b) - place(a) || (b.rank ?? 0) - (a.rank ?? 0)).reduce(run, lines);
}

/** The same, by their places among those of the slide. */
function onEach(lines: string[], deck: Deck, index: number, places: number[], run: (lines: string[], selected: Selected, place: number) => string[]): string[] {
  const now = parse(lines.join('\n'), deck.themes);
  const objects = objectsOf(now.slides[index]!);
  return places.toSorted((a, b) => b - a).reduce((text, place) => run(text, chosenOf(lines, now, objects[place]!), place), lines);
}

/** `A`, `B`… */
export const freeName = (taken: Set<string>): string => {
  for (let k = 0; ; k++) {
    const name = String.fromCharCode(65 + (k % 26)) + (k < 26 ? '' : Math.floor(k / 26) + 1);
    if (!taken.has(name)) return name;
  }
};

const placesOf = (slide: Slide, targets: { line: number; rank?: number }[]): number[] =>
  objectsOf(slide).flatMap((one, k) => (targets.some(({ line, rank }) => line === one.line && rank === one.rank) ? [k] : []));

/** These objects move and appear together from now on. What made each of them appear becomes the same for all: the first one counts. */
export function group(lines: string[], deck: Deck, index: number, targets: Pick<Item, 'line' | 'rank'>[]): string[] {
  const slide = deck.slides[index]!;
  const objects = objectsOf(slide);
  const places = placesOf(slide, targets);
  if (places.length < 2) return lines;
  const names = places.map((k) => nameOf(objects[k]!));
  const name = names.find((one) => one !== undefined) ?? freeName(new Set(groupsIn(slide).keys()));
  const isWhole = (one: Animation) => isShowing(one) && places.some((k) => objects[k]!.attrs.some(({ steps = [], shared = [] }) => [...steps, ...shared].includes(one)));
  const all = animationsOf(slide);
  const old = all.filter(isWhole).sort((a, b) => a.click - b.click || a.rank - b.rank);
  // What has just appeared does not appear again.
  const kept = old.filter(({ does }, k) => does !== old[k - 1]?.does);
  let text = write(lines, deck, index, true);
  text = without(text, animationsOf(read(text, deck, index)).filter((_, k) => old.includes(all[k]!)));
  text = onEach(text, deck, index, places, (now, selected) => setAttributes(now, selected, { group: `group=${/\s/.test(name) ? `"${name}"` : name}` }));
  text = onEach(text, deck, index, [places[0]!], (now, selected) => (kept.length ? addSign(now, selected, kept.map((one) => writeSign(one, true)).join(' ')) : now));
  return write(text, deck, index);
}

/** The objects of these groups are on their own again. Each one keeps what the group did. */
export function ungroup(lines: string[], deck: Deck, index: number, targets: Pick<Item, 'line' | 'rank'>[]): string[] {
  const slide = deck.slides[index]!;
  const objects = objectsOf(slide);
  const names = new Set(placesOf(slide, targets).map((k) => nameOf(objects[k]!)).filter((name) => name !== undefined));
  const places = objects.flatMap((one, k) => (names.has(nameOf(one) ?? '') ? [k] : []));
  if (!places.length) return lines;
  const all = animationsOf(slide);
  let text = write(lines, deck, index, true);
  text = without(text, animationsOf(read(text, deck, index)).filter((_, k) => all[k]!.group !== undefined && names.has(all[k]!.group!)));
  text = onEach(text, deck, index, places, (now, selected, place) => {
    const shared = all.filter((one) => one.group === nameOf(objects[place]!));
    const free = setAttributes(now, selected, { group: undefined });
    if (!shared.length) return free;
    // A line with nothing else in its braces may have gone.
    const again = parse(free.join('\n'), deck.themes);
    return addSign(free, chosenOf(free, again, objectsOf(again.slides[index]!)[place]!), shared.map((one) => writeSign(one, true)).join(' '));
  });
  return write(text, deck, index);
}

/** Takes objects away. What is left of their groups still appears as it did, and an object alone is not a group. */
export function removeObjects(lines: string[], deck: Deck, index: number, targets: Pick<Item, 'line' | 'rank'>[]): Result {
  const slide = deck.slides[index]!;
  const objects = objectsOf(slide);
  const gone = placesOf(slide, targets);
  if (!gone.length) return { lines };
  let text = lines;
  for (const [name, members] of groupsIn(slide)) {
    const places = members.map((one) => objects.findIndex((other) => isSame(one, other)));
    const left = places.filter((k) => !gone.includes(k));
    if (left.length === places.length || !left.length) continue;
    const signs = animationsOf(slide).filter((one) => one.group === name);
    const lost = signs.filter((sign) => places.some((k) => gone.includes(k) && objects[k]!.attrs.some(({ steps }) => steps?.includes(sign))));
    if (left.length > 1 && !lost.length) continue;
    // Written about one that stays.
    const all = animationsOf(slide);
    if (lost.length) {
      text = write(text, deck, index, true);
      text = without(text, animationsOf(read(text, deck, index)).filter((_, k) => lost.includes(all[k]!)));
    }
    text = onEach(text, deck, index, [left[0]!], (now, selected) => {
      const alone = left.length > 1 ? now : setAttributes(now, selected, { group: undefined });
      return lost.length ? addSign(alone, chosenOf(alone, parse(alone.join('\n'), deck.themes), selected.part?.kind === 'pictures' ? { line: selected.part.line, rank: selected.rank } : { line: selected.group!.line }), lost.map((one) => writeSign(one, true)).join(' ')) : alone;
    });
  }
  const now = parse(text.join('\n'), deck.themes);
  const found = objectsOf(now.slides[index]!);
  let result: Result = { lines: text };
  // A picture goes with the text that holds it.
  for (const one of gone.map((k) => found[k]!).filter((one, _, all) => !one.picture || !all.some((other) => !other.picture && other.group === one.group)).reverse()) {
    result = removeObject(result.lines, chosenOf(result.lines, parse(result.lines.join('\n'), deck.themes), one));
  }
  return { ...result, lines: write(result.lines, deck, index) };
}

/** Where the cursor goes to choose what an animation is about. Several for a group. */
export function placesToChoose(lines: string[], slide: Slide, which: number): [Place, Place][] {
  const one = animatedIn(slide).flatMap((one) => one.steps.map(() => one))[which];
  if (!one) return [];
  if (one.on === 'words') return [[[one.line, one.range![0]], [one.line, one.range![1]]]];
  if (one.on === 'item' || one.on === 'layers') return [caret(one.line, item.exec(lines[one.line]!)?.[3] === undefined ? 0 : lines[one.line]!.length - item.exec(lines[one.line]!)![3]!.length)];
  const all = one.on === 'group' ? groupsIn(slide).get(one.name)! : [one.object!];
  return all.map((object) => caretOf(lines, { slides: [slide] }, object));
}
export const caretOf = (lines: string[], deck: Pick<Deck, 'slides'>, one: Pick<Item, 'line' | 'rank'>): [Place, Place] => caret(...spotOf(lines, deck, one));
