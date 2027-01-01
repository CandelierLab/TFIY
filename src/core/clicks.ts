// What happens on each click of a slide: how it is written, and when it comes.
import { isColor } from './colors.ts';
import { plain } from './inline.ts';
import { groupsOf, isShowing, type Animation, type Attrs, type Group, type LayerStep, type Picture, type Slide } from './model.ts';

/** What an animation says, without the place where it is written. */
export type Effect = Pick<Animation, 'does' | 'how' | 'color' | 'at'>;
type When = Pick<Animation, 'click' | 'rank'>;

/** `+`, `+2`, `+2.1`, `+fade`, `+2:crimson`: the click, then what it does. Without a number, it is the next click. */
export function readSign(token: string): Effect | undefined {
  const [, click, rank = 0, said] = /^\+(?:([1-9]\d*)(?:\.(\d+))?(?::|$))?:?(.*)$/.exec(token) ?? [];
  if (said === undefined) return undefined;
  const at: Pick<Effect, 'at'> = click ? { at: [Number(click), Number(rank)] } : {};
  if (!said) return { does: 'appear', how: 'none', ...at };
  if (said === 'fade' || said === 'zoom' || said === 'pale') return { does: 'appear', how: said, ...at };
  if (said === 'hide' || said === 'dim' || said === 'play') return { does: said, how: 'none', ...at };
  return said === 'normal' || isColor(said) ? { does: 'color', how: 'none', color: said, ...at } : undefined;
}

/** `2`, or `2.1` when it comes by itself right after the click. */
const number = ({ click, rank }: When): string => (rank ? `${click}.${rank}` : String(click));

/** How an animation is written, with its number or without. */
export function writeSign({ does, how, color, ...when }: Pick<Animation, 'does' | 'how' | 'color'> & When, numbered: boolean): string {
  if (does === 'layers') return `@${numbered ? number(when) : ''}`;
  if (does === 'play' && !numbered) return 'paused';
  const said = does === 'color' ? color! : does === 'appear' ? (how === 'none' ? '' : how) : does;
  return `+${numbered ? number(when) : ''}${numbered && said ? ':' : ''}${said}`;
}

/** An object of a slide: a picture, or a group of lines. */
export interface Item {
  group: Group;
  picture?: Picture;
  line: number;
  /** Of a picture, in its line. */
  rank?: number;
  /** What is written about it as a whole. The first one that names its group is the one that is drawn with it. */
  attrs: Attrs[];
}

export type ItemKind = 'text' | 'list' | 'math' | 'table' | 'html' | 'line' | 'picture' | 'video';
/** What it is made of. */
export function kindOf({ group, picture }: Item): ItemKind {
  if (picture) return picture.video ? 'video' : 'picture';
  const [first, ...others] = new Set(group.parts.map((part) => part.kind));
  return !first || others.length || first === 'pictures' ? 'text' : first;
}

/** The objects of a slide, in the order of the text. */
export const objectsOf = (slide: Slide): Item[] =>
  groupsOf(slide).flatMap((group): Item[] => {
    const [first] = group.parts;
    const only = group.parts.length === 1 ? first : undefined;
    const pictures = group.parts.flatMap((part) =>
      part.kind === 'pictures' ? part.pictures.map((picture, rank): Item => ({ group, picture, line: part.line, rank, attrs: [...(only && part.pictures.length === 1 ? [group.attrs] : []), picture.attrs] })) : [],
    );
    if (group.parts.length && group.parts.every((part) => part.kind === 'pictures')) return pictures;
    return [{ group, line: group.line, attrs: [group.attrs, ...(only && 'attrs' in only ? [only.attrs] : [])] }, ...pictures];
  });
/** The group that an object belongs to. */
export const nameOf = ({ attrs }: Item): string | undefined => attrs.find((one) => one.group)?.group;

/** The objects that go together, by the name of their group. */
export function groupsIn(slide: Slide): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const one of objectsOf(slide)) {
    const name = nameOf(one);
    if (name !== undefined) groups.set(name, [...(groups.get(name) ?? []), one]);
  }
  return groups;
}

/** Something of a slide that is animated. */
export interface Animated {
  /** `group`: several objects, that appear together. */
  on: 'group' | 'object' | 'item' | 'words' | 'layers';
  what: ItemKind;
  /** What it says, its file, or the name of the group. Nothing for an equation, a line, or a whole list. */
  name: string;
  /** The object that it is, or that holds it. A title has none. */
  object?: Item;
  line: number;
  /** Of words: what is between the brackets. */
  range?: [number, number];
  steps: Animation[];
}

/** What is animated on a slide, in the order in which it is drawn. */
export function animatedIn(slide: Slide): Animated[] {
  const found: Animated[] = [];
  const objects = objectsOf(slide);
  const add = (on: Animated['on'], what: ItemKind, name: string, line: number, steps: Animation[] | undefined, object?: Item, range?: [number, number]) => {
    const [shared, own] = [steps?.filter((one) => one.group) ?? [], steps?.filter((one) => !one.group) ?? []];
    if (shared.length) found.push({ on: 'group', what, name: shared[0]!.group!, line, steps: shared, object });
    if (own.length) found.push({ on, what, name: plain(name), line, steps: own, ...(object ? { object } : {}), ...(range ? { range } : {}) });
  };
  const words = (line: number, end: number, object?: Item) => {
    for (const one of slide.words) if (one.line >= line && one.line <= end) add('words', 'text', one.text, one.line, one.steps, object, one.inner);
  };
  if (slide.title && !slide.attrs.notitle) words(slide.line, slide.line);
  for (const group of groupsOf(slide)) {
    const whole = objects.find((one) => one.group === group && !one.picture) ?? objects.find((one) => one.group === group);
    const { parts, attrs } = group;
    const [first] = parts;
    // Alone, a line has the attributes of its group.
    if (first?.kind === 'line' && parts.length === 1) {
      add('object', 'line', '', group.line, attrs.steps ?? first.attrs.steps, whole);
      continue;
    }
    add('object', whole ? kindOf(whole) : 'text', titleOf(group), group.line, attrs.steps?.filter(({ does }) => does !== 'play'), whole);
    for (const part of parts) {
      if (part.kind === 'text') {
        add('object', 'text', part.lines[0]!, group.line, part.attrs.steps, whole);
        words(part.line, part.end, whole);
      } else if (part.kind === 'math' || part.kind === 'line') add('object', part.kind, '', group.line, part.attrs.steps, whole);
      else if (part.kind === 'list') {
        for (const { line, end, lines, attrs } of part.items) {
          add('item', 'list', lines[0]!, line, attrs.steps, whole);
          words(line, end, whole);
        }
      } else if (part.kind === 'table') {
        for (const { line, cells, attrs } of part.rows) {
          add('item', 'table', cells.filter(Boolean).join(' · '), line, attrs.steps, whole);
          words(line, line, whole);
        }
      } else if (part.kind === 'pictures') {
        part.pictures.forEach((picture) => {
          const object = objects.find((one) => one.picture === picture)!;
          const file = picture.src.replace(/^.*\//, '');
          const what = picture.video ? 'video' : 'picture';
          add('object', what, file, part.line, picture.attrs.steps?.filter(({ does }) => does !== 'color' && (does !== 'play' || picture.video)), object);
          for (const step of picture.steps ?? []) add('layers', what, `${layersIn(step)} · ${file}`, step.line, [step], object);
        });
      }
    }
  }
  return found;
}
const layersIn = ({ show, hide }: LayerStep): string => [...show, ...hide].join(', ');
const titleOf = ({ parts: [first] }: Group): string => (first?.kind === 'text' ? first.lines[0]! : '');

/** Every animation of a slide, in the same order. */
export const animationsOf = (slide: Slide): Animation[] => animatedIn(slide).flatMap((one) => one.steps);

/** The clicks go from 1, without holes, and what comes by itself needs something before it. */
export function tidy(all: When[]): void {
  const clicks = [...new Set(all.map((one) => one.click))].sort((a, b) => a - b);
  const wanted = clicks.map((click) => {
    const mine = all.filter((one) => one.click === click);
    const ranks = [...new Set(mine.map((one) => one.rank))].sort((a, b) => a - b);
    return { mine, ranks };
  });
  wanted.forEach(({ mine, ranks }, k) => mine.forEach((one) => Object.assign(one, { click: k + 1, rank: ranks.indexOf(one.rank) })));
}

/** Says when each animation comes, once the slide is read. What is written about a group is for all its objects. */
export function settle(slide: Slide): void {
  for (const [name, members] of groupsIn(slide)) {
    if (members.length < 2) continue;
    const shared = members.flatMap(({ attrs }) => attrs.flatMap(({ steps = [] }) => steps.filter(isShowing)));
    shared.forEach((one) => (one.group = name));
    if (shared.length) for (const { attrs } of members) attrs.find((one) => one.group)!.shared = shared;
  }
  const all = animationsOf(slide);
  let last = 0;
  for (const one of all) {
    [one.click, one.rank] = one.at ?? [last + 1, 0];
    last = Math.max(last, one.click);
  }
  tidy(all);
}

/** Without numbers, each animation has a click of its own, in the order of the slide. */
export const isSimple = (all: When[]): boolean => all.every(({ click, rank }, k) => click === k + 1 && !rank);
export const lastClick = (all: When[]): number => Math.max(0, ...all.map((one) => one.click));
