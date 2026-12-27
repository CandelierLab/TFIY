// What is under the cursor. The selection shared by the text, the preview and the commands is only that.
import type { Attrs, Column, Columns, Deck, Group, Part, Slide, Step } from './model.ts';
import { picture } from './parse.ts';

/** An object is a picture, or a group: lines without a blank line in between. */
export type Kind = 'title' | 'notes' | 'text' | 'list' | 'math' | 'html' | 'picture' | 'column' | 'none';

export interface Selected {
  kind: Kind;
  /** Index of the slide, or -1 outside of the slides. */
  index: number;
  slide?: Slide;
  columns?: Columns;
  column?: Column;
  group?: Group;
  /** For a picture: its line, and its rank in this line. */
  part?: Part;
  rank?: number;
}

export function select(deck: Deck, lines: string[], line: number, character = 0): Selected {
  const index = deck.slides.findIndex((slide) => line >= slide.line && line <= slide.end);
  const slide = deck.slides[index];
  if (!slide) return { kind: 'none', index: -1 };
  if (line === slide.line && /^##/.test(lines[line]!)) return { kind: 'title', index, slide };
  if (slide.notes.some((note) => line >= note.line && line <= note.end)) return { kind: 'notes', index, slide };

  for (const block of slide.blocks) {
    if (line < block.line || line > block.end) continue;
    if (block.kind === 'group') return { index, slide, group: block, ...inside(block, lines, line, character) };
    for (const column of block.columns) {
      if (line < column.line || line > column.end) continue;
      const place = { index, slide, columns: block, column };
      if (line === column.line) return { kind: 'column', ...place };
      const group = column.groups.find((one) => line >= one.line && line <= one.end);
      return group ? { ...place, group, ...inside(group, lines, line, character) } : { kind: 'none', ...place };
    }
  }
  return { kind: 'none', index, slide };
}

function inside(group: Group, lines: string[], line: number, character: number): Pick<Selected, 'kind' | 'part' | 'rank'> {
  const part = group.parts.find((one) => line >= one.line && line <= one.end);
  if (part?.kind === 'pictures') {
    const starts = [...lines[line]!.matchAll(picture)].map((match) => match.index);
    return { kind: 'picture', part, rank: Math.max(0, starts.findLastIndex((start) => start <= character)) };
  }
  const kinds = new Set(group.parts.map((one) => one.kind));
  const only = kinds.size === 1 ? [...kinds][0]! : 'text';
  return { kind: only === 'pictures' ? 'text' : only };
}

/** The only part of a group, when there is only one. */
export const sole = (group: Group): Part | undefined => (group.parts.length === 1 ? group.parts[0] : undefined);

export interface Properties {
  at?: [number, number];
  w?: number;
  size?: number;
  /** At start, on one click, or one element per click. */
  appear: 'start' | 'click' | 'each';
  effect: Step;
  /** It has several elements, that can appear one by one. */
  several: boolean;
}

/** The properties of the selected object. */
export function properties(selected: Selected): Properties | undefined {
  const { group, part, rank } = selected;
  if (!group) return undefined;
  const alone = sole(group);
  if (part?.kind === 'pictures') {
    const own = part.pictures[rank!]!.attrs;
    const step = own.step ?? (alone && part.pictures.length === 1 ? group.attrs.step : undefined);
    return { at: group.attrs.at ?? own.at, w: own.w, appear: step ? 'click' : 'start', effect: step ?? 'none', several: false };
  }
  const own: Attrs = { ...(alone && 'attrs' in alone ? alone.attrs : {}), ...group.attrs };
  const steps = units(group).map((unit) => unit.step);
  const each = !own.step && steps.find(Boolean);
  return {
    at: own.at,
    w: own.w,
    size: own.size,
    appear: own.step ? 'click' : each ? 'each' : 'start',
    effect: own.step ?? (each || 'none'),
    several: steps.length > 1,
  };
}

/** What can appear one by one in a group. `line` is where its attributes are written. */
export function units(group: Group): { line: number; end: number; step?: Step; rank?: number }[] {
  return group.parts.flatMap((part): { line: number; end: number; step?: Step; rank?: number }[] => {
    switch (part.kind) {
      case 'list':
        return part.items.filter((one) => one.depth === 0).map(({ line, end, attrs }) => ({ line, end, step: attrs.step }));
      case 'pictures':
        return part.pictures.map((one, rank) => ({ line: part.line, end: part.end, step: one.attrs.step, rank }));
      case 'html':
        return [];
      default:
        return [{ line: part.end, end: part.end, step: part.attrs.step }];
    }
  });
}
