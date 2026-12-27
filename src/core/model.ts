// The presentation as data. Lines are 0-based; `end` is the last line, included.

export type Step = 'none' | 'fade' | 'zoom';

/** What can be written between braces, on any level. */
export interface Attrs {
  /** Width in %: of the column, or of the slide when `at` is set. */
  w?: number;
  /** Top left corner, in % of the slide. Without it, the placement is automatic. */
  at?: [number, number];
  /** Text size factor. */
  size?: number;
  /** Appears on click, with this effect. */
  step?: Step;
  dark?: boolean;
  /** The slide stays in the text, but is not projected. */
  hide?: boolean;
}

export interface Span {
  line: number;
  end: number;
}

export interface TextPart extends Span {
  kind: 'text';
  lines: string[];
  heading: boolean;
  attrs: Attrs;
}

export interface ListItem extends Span {
  depth: number;
  ordered: boolean;
  lines: string[];
  attrs: Attrs;
}

export interface ListPart extends Span {
  kind: 'list';
  items: ListItem[];
}

export interface MathPart extends Span {
  kind: 'math';
  tex: string;
  attrs: Attrs;
}

export interface Picture {
  src: string;
  alt: string;
  attrs: Attrs;
}

export interface PicturesPart extends Span {
  kind: 'pictures';
  pictures: Picture[];
}

export interface HtmlPart extends Span {
  kind: 'html';
  html: string;
}

export type Part = TextPart | ListPart | MathPart | PicturesPart | HtmlPart;

/** Lines without a blank line in between: they stay together on the slide. */
export interface Group extends Span {
  kind: 'group';
  attrs: Attrs;
  parts: Part[];
}

export interface Column extends Span {
  /** Fraction of the available width. */
  width: number;
  attrs: Attrs;
  groups: Group[];
}

export interface Columns extends Span {
  kind: 'columns';
  columns: Column[];
}

export interface Slide extends Span {
  title: string;
  attrs: Attrs;
  blocks: (Group | Columns)[];
  notes: Note[];
}

export interface Note extends Span {
  text: string;
}

export interface Section {
  line: number;
  title: string;
  /** Index of its first slide. */
  first: number;
}

export type IssueCode =
  | 'attribute'
  | 'width'
  | 'widths'
  | 'columns'
  | 'math-open'
  | 'math'
  | 'setting'
  | 'format'
  | 'numbers'
  | 'soon'
  | 'file-missing'
  | 'file-twice'
  | 'file-outside'
  | 'file-online'
  | 'overflow';

export interface Issue {
  code: IssueCode;
  line: number;
  /** Text to underline in the line; the whole line by default. */
  mark?: string;
  /** Completes the message. */
  detail?: string;
}

export type Format = '16:9' | '4:3';

export interface Deck {
  /** The settings as they are written. */
  settings: Record<string, string>;
  title: string;
  format: Format;
  /** Slide numbers are shown. */
  numbers: boolean;
  sections: Section[];
  slides: Slide[];
  issues: Issue[];
}

export const errors: ReadonlySet<IssueCode> = new Set(['width', 'columns', 'math-open', 'math', 'file-missing', 'file-outside']);

/** Slide size, in the pixels used to lay it out before scaling. */
export const sizes: Record<Format, [number, number]> = { '16:9': [1280, 720], '4:3': [960, 720] };

/** Index of the slide shown when the cursor is on this line. */
export function slideAt(deck: Deck, line: number): number {
  const next = deck.slides.findIndex((slide) => slide.line > line);
  return Math.max(0, (next < 0 ? deck.slides.length : next) - 1);
}

/** Index of the section that this line belongs to, or -1 before the first one. */
export const sectionAt = (deck: Deck, line: number): number => deck.sections.findLastIndex((section) => section.line <= line);
