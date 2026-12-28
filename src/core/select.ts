// What is under the cursor. The selection shared by the text, the preview and the commands is only that.
import type { FontName } from './fonts.ts';
import { drawnAt, groupsOf, leavesOf, parentOf, type Attrs, type Author, type BlockName, type Cell, type Deck, type Drawn, type Group, type Horizontal, type Lab, type LinePart, type Part, type Section, type Slide, type Vertical, type VideoAttrs } from './model.ts';
import { picture, startsSlide } from './parse.ts';
import { placedBy, plainTheme } from './themes.ts';

/** An object is a picture, or a group: lines without a blank line in between. */
export type Kind = 'section' | 'title' | 'notes' | 'text' | 'list' | 'math' | 'table' | 'html' | 'line' | 'cite' | 'picture' | 'video' | 'number' | BlockName | 'split' | 'none';

export interface Selected {
  kind: Kind;
  /** Index of the slide, or -1 outside of the slides. */
  index: number;
  /** The section whose title has the cursor. */
  section?: Section;
  slide?: Slide;
  /** The container with the cursor. On a line that splits one, it is the one split. */
  cell?: Cell;
  group?: Group;
  /** What is written in the settings, and drawn on the slides: their number, or a block of the title page. */
  drawn?: Drawn;
  /** On the line of an author, or of an affiliation. */
  author?: Author;
  lab?: Lab;
  /** For a picture: its line, and its rank in this line. */
  part?: Part;
  rank?: number;
}

export function select(deck: Deck, lines: string[], line: number, character = 0): Selected {
  const index = deck.slides.findIndex((slide) => line >= slide.line && line <= slide.end);
  const slide = deck.slides[index];
  const section = deck.sections.find((one) => one.line === line);
  if (section) return { kind: 'section', index: -1, section };
  const drawn = drawnAt(deck, line);
  if (drawn && drawn.name !== 'progress' && drawn.value !== 'off') {
    const [author, lab] = [deck.people.find((one) => one.line === line), deck.labs.find((one) => one.line === line)];
    return { kind: drawn.name === 'numbers' ? 'number' : drawn.name, index: -1, drawn, ...(author ? { author } : {}), ...(lab ? { lab } : {}) };
  }
  if (!slide) return { kind: 'none', index: -1 };
  // Outside of the containers, it is the slide as a whole.
  const { cell } = slide;
  if (line === slide.line && startsSlide(lines[line]!)) return { kind: 'title', index, slide, cell };
  if (slide.notes.some((note) => line >= note.line && line <= note.end)) return { kind: 'notes', index, slide, cell };
  if (slide.cites.some((cite) => cite.line === line)) return { kind: 'cite', index, slide, cell };
  if (slide.signs.includes(line)) return { kind: 'split', index, slide, cell: splitBy(cell, line) ?? cell };
  const leaf = leavesOf(cell).find((one) => line >= one.line && line <= one.end) ?? cell;
  const group = leaf.groups.find((one) => line >= one.line && line <= one.end);
  return group ? { index, slide, cell: leaf, group, ...inside(group, lines, line, character) } : { kind: 'none', index, slide, cell: leaf };
}

/** Where the cursor goes to select an object. `rank`: that of a picture, in its line. */
export function spotOf(lines: string[], { slides }: Pick<Deck, 'slides'>, { line, rank }: { line: number; rank?: number | undefined }): [line: number, character: number] {
  if (rank !== undefined) return [line, [...lines[line]!.matchAll(picture)][rank]?.index ?? 0];
  // A text can start with pictures, that are objects of their own.
  const slide = slides.find((one) => line >= one.line && line <= one.end);
  const parts = slide && groupsOf(slide).find((one) => one.line === line)?.parts;
  return [(parts?.[0]?.line === line && parts.find(({ kind }) => kind !== 'pictures')?.line) || line, 0];
}

/** The container that this line splits. */
function splitBy(cell: Cell, line: number): Cell | undefined {
  if (cell.cells.some((one) => one.sign === line)) return cell;
  for (const one of cell.cells) {
    const found = splitBy(one, line);
    if (found) return found;
  }
  return undefined;
}

function inside(group: Group, lines: string[], line: number, character: number): Pick<Selected, 'kind' | 'part' | 'rank'> {
  const part = group.parts.find((one) => line >= one.line && line <= one.end);
  if (part?.kind === 'pictures') {
    const starts = [...lines[line]!.matchAll(picture)].map((match) => match.index);
    // The lines under it belong to the last one.
    const rank = line > part.line ? part.pictures.length - 1 : Math.max(0, starts.findLastIndex((start) => start <= character));
    return { kind: part.pictures[rank]!.video ? 'video' : 'picture', part, rank };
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
  font?: FontName;
  color?: string;
  /** The objects with the same name move and appear together. */
  group?: string;
  video?: VideoAttrs;
  /** For a line. Its length is `w`, even when it is vertical. */
  line?: { vertical: boolean; thick?: number };
}

const lineIn = ({ group }: Selected): LinePart | undefined => {
  const only = group && sole(group);
  return only?.kind === 'line' ? only : undefined;
};
/** The attribute that says how long the selected object is. */
export const lengthOf = (selected: Selected): 'w' | 'h' => (lineIn(selected)?.vertical ? 'h' : 'w');

/** The properties of the selected object. */
export function properties(selected: Selected): Properties | undefined {
  const { group, part, rank, drawn } = selected;
  if (drawn) {
    const { at, w, size, font, color } = drawn.attrs;
    return { at, w, size, font, color };
  }
  if (!group) return undefined;
  const alone = sole(group);
  if (part?.kind === 'pictures') {
    const { attrs: own, video } = part.pictures[rank!]!;
    const name = own.group ?? (alone && part.pictures.length === 1 ? group.attrs.group : undefined);
    return { at: group.attrs.at ?? own.at, w: own.w, ...(name ? { group: name } : {}), ...(video ? { video: own.video ?? {} } : {}) };
  }
  const own: Attrs = { ...(alone && 'attrs' in alone ? alone.attrs : {}), ...group.attrs };
  const line = lineIn(selected);
  return {
    at: own.at,
    w: own[lengthOf(selected)],
    ...(line ? { line: { vertical: line.vertical, thick: own.thick } } : {}),
    size: own.size,
    font: own.font,
    color: own.color,
    ...(own.group ? { group: own.group } : {}),
  };
}

/** How a container places its content. */
export interface Placing {
  /** What is written for it. */
  own: Pick<Attrs, 'vertical' | 'horizontal' | 'spacing' | 'margin'>;
  /** What applies: its own, or the one of what is around it, or the one of the theme. */
  used: Required<Placing['own']>;
}

export function placing(deck: Deck, slide: Slide, cell: Cell): Placing {
  const isTitle = slide.attrs.kind === 'cover' || slide.attrs.kind === 'section';
  const look = (deck.themes.get(slide.theme) ?? plainTheme)[isTitle ? 'title' : 'normal'];
  const { margin, spacing, vertical, 'text-align': horizontal } = isTitle ? placedBy(look, slide.attrs) : look;
  const said = (key: 'vertical' | 'horizontal', one: Cell | undefined): string | undefined => one && (one.attrs[key] ?? said(key, parentOf(slide.cell, one)));
  // The pictures alone are in the middle.
  const alone = !cell.split && cell.groups.length > 0 && cell.groups.every(({ parts }) => parts.every((part) => part.kind === 'pictures' || part.kind === 'line'));
  const { attrs } = cell;
  return {
    own: { vertical: attrs.vertical, horizontal: attrs.horizontal, spacing: attrs.spacing, margin: attrs.margin },
    used: {
      vertical: (said('vertical', cell) as Vertical) ?? (alone ? 'middle' : vertical),
      horizontal: (said('horizontal', cell) as Horizontal) ?? horizontal,
      spacing: attrs.spacing ?? (cell.split === 'across' ? 48 : spacing),
      margin: attrs.margin ?? (cell === slide.cell ? [margin, Math.round(margin * 0.6875)] : [0, 0]),
    },
  };
}

/** What can appear one by one in a group: the line where its attributes are written, and its rank for a picture. */
export function units(group: Group): { line: number; rank?: number }[] {
  return group.parts.flatMap((part): { line: number; rank?: number }[] => {
    switch (part.kind) {
      case 'list':
        return part.items.filter((one) => one.depth === 0).map(({ line }) => ({ line }));
      case 'pictures':
        return part.pictures.map((_, rank) => ({ line: part.line, rank }));
      case 'table':
        return part.rows.slice(part.header ? 1 : 0).map(({ line }) => ({ line }));
      case 'html':
        return [];
      case 'text':
        // Its attributes are for all its lines, but for the way it appears.
        if (part.end - part.line === part.lines.length - 1 && !Object.keys(part.attrs).some((key) => key !== 'steps') && !part.attrs.steps?.some(({ does }) => does !== 'appear')) return part.lines.map((_, k) => ({ line: part.line + k }));
        // With what already happens to it: on another line, it would be another text.
        return [{ line: part.attrs.steps?.[0]?.line ?? part.end }];
      default:
        return [{ line: part.end }];
    }
  });
}
