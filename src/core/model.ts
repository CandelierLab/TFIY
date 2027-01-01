// The presentation as data. Lines are 0-based; `end` is the last line, included.
import type { FontName } from './fonts.ts';
import type { Themes } from './themes.ts';

/** How something appears. `pale`: it is already there, but pale. */
export type Step = 'none' | 'fade' | 'zoom' | 'pale';
/** What an animation does. `dim` makes it pale, `play` starts a video, `layers` shows or hides some layers of an SVG. */
export type Does = 'appear' | 'hide' | 'dim' | 'color' | 'play' | 'layers';
/** It says how much of something can be seen from then on. For a group, it is the same for all its objects. */
export const isShowing = ({ does }: { does: Does }): boolean => does === 'appear' || does === 'hide' || does === 'dim';

/** Something that happens on a click, or by itself right after it. */
export interface Animation {
  does: Does;
  how: Step;
  /** The color that it takes, or `normal` to go back to its own. */
  color?: string;
  /** As written: its click, from 1, and its place among what happens there: 0 with the click, 1 right after it. Without it, it has a click of its own. */
  at?: [click: number, rank: number];
  /** The same, once the whole slide is read. */
  click: number;
  rank: number;
  /** Where it is written: its line, and its characters in it. */
  line: number;
  from: number;
  to: number;
  /** It is the one of all the objects of this group. */
  group?: string;
}
/** The first slide, with the authors, the event and the logos; the title of a section, in large; the list of the works cited; what is behind all the others. */
export const slideKinds = ['cover', 'section', 'references', 'recurring'] as const;
export type SlideKind = (typeof slideKinds)[number];
/** `morph`: what is on both slides moves to its new place. */
export const transitions = ['none', 'fade', 'slide', 'morph'] as const;
export type Transition = (typeof transitions)[number];

/** What can be written between braces, on any level. */
export interface Attrs {
  /** Width in %: of the column, or of the slide when `at` is set. */
  w?: number;
  /** Of a vertical line: its height in %, of the container, or of the slide when `at` is set. */
  h?: number;
  /** Of a line, or of a text. */
  color?: string;
  /** Of a line, in pixels of the slide. */
  thick?: number;
  /** Top left corner, in % of the slide. Without it, the placement is automatic. */
  at?: [number, number];
  /** The level of an object, among those that overlap: 0 without it. On the same one, what is placed by hand is over the rest, and the last one over the others. */
  z?: number;
  /** Of a container: where its content is, from top to bottom. Its parts do the same, unless they say otherwise. */
  vertical?: Vertical;
  /** The same, from left to right. */
  horizontal?: Horizontal;
  /** Of a container, in pixels of the slide: between the things it holds. */
  spacing?: number;
  /** Around them: on each side, then above and below. */
  margin?: [number, number];
  /** Text size factor. */
  size?: number;
  font?: FontName;
  /** What happens to it, on click. */
  steps?: Animation[];
  /** Of an object: those with the same name move and appear together. */
  group?: string;
  /** What happens to its group, wherever it is written. */
  shared?: Animation[];
  /** For a section or a slide: instead of the theme of the presentation. */
  theme?: string;
  /** The slide stays in the text, but is not projected. */
  hide?: boolean;
  /** The title of the slide is not shown. It stays in the structure. */
  notitle?: boolean;
  /** Not an ordinary slide. */
  kind?: SlideKind;
  /** How this slide replaces the one before. */
  transition?: Transition;
  /** Behind the slide: a picture, a video or a color. */
  bg?: string;
  video?: VideoAttrs;
  /** Of a recurring element: what the slides without it say. */
  name?: string;
  /** The recurring elements that this slide does not show, or all of them. */
  without?: string[] | true;
  /** Of the authors: photos with corners. */
  square?: boolean;
  /** Of the authors: where they work, in short after each name, or nowhere. Without it, with numbers, as in an article. */
  affiliations?: 'short' | 'off';
  /** Of the logos: in one row with those of the hosts. */
  together?: boolean;
}

/** How a video is played. Without anything: with its sound, once, as soon as it is on the slide. */
export interface VideoAttrs {
  loop?: boolean;
  muted?: boolean;
  /** It shows its first image, and starts on click. */
  paused?: boolean;
  /** Part to play, in seconds. */
  from?: number;
  to?: number;
  speed?: number;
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
  video: boolean;
  attrs: Attrs;
  /** For an SVG: what the clicks do to its layers. */
  steps?: LayerStep[];
}

export interface LayerStep extends Animation {
  show: string[];
  hide: string[];
}

export interface PicturesPart extends Span {
  kind: 'pictures';
  pictures: Picture[];
}

export interface TablePart extends Span {
  kind: 'table';
  rows: { line: number; cells: string[]; attrs: Attrs }[];
  /** The first row holds titles. */
  header: boolean;
  align: ('' | 'left' | 'center' | 'right')[];
}

export interface HtmlPart extends Span {
  kind: 'html';
  html: string;
}

/** A line drawn on the slide. */
export interface LinePart extends Span {
  kind: 'line';
  vertical: boolean;
  attrs: Attrs;
}

export type Part = TextPart | ListPart | MathPart | PicturesPart | TablePart | HtmlPart | LinePart;

/** Lines without a blank line in between: they stay together on the slide. */
export interface Group extends Span {
  kind: 'group';
  attrs: Attrs;
  parts: Part[];
}

export const verticals = ['top', 'middle', 'bottom', 'spread', 'even'] as const;
export type Vertical = (typeof verticals)[number];
export const horizontals = ['left', 'center', 'right'] as const;
export type Horizontal = (typeof horizontals)[number];

/** A container: a part of the slide, or all of it. It holds groups one under the other, or it is split in other containers. */
export interface Cell extends Span {
  /** Fraction of the container it is in, once those that fit their content have their room. */
  share: number;
  /** It is only as large as its content. */
  fit?: boolean;
  /** How its content is placed. For the whole slide, they are with the title. */
  attrs: Attrs;
  /** Side by side, or one above the other. */
  split?: 'across' | 'down';
  cells: Cell[];
  groups: Group[];
  /** The line in front of it, `|||` or `---`. The first one of a container needs none, unless there is something to say about it. */
  sign?: number;
}

export interface Slide extends Span {
  title: string;
  attrs: Attrs;
  /** Its own, or the one of its section, or the one of the presentation. */
  theme: string;
  /** All its room under the title. */
  cell: Cell;
  /** Lines that split it. */
  signs: number[];
  /** Words of its texts that are animated. */
  words: Words[];
  notes: Note[];
  /** References at the bottom of the slide. */
  cites: Cite[];
}

/** `[words]{+2:crimson}`, in the order of the text. */
export interface Words {
  line: number;
  /** What is between the brackets, and where in the line. */
  text: string;
  inner: [number, number];
  steps: Animation[];
}

export interface Cite extends Span {
  keys: string[];
}

export interface Note extends Span {
  text: string;
}

export interface Section {
  line: number;
  title: string;
  attrs: Attrs;
  /** Index of its first slide. */
  first: number;
}

export type IssueCode =
  | 'attribute'
  | 'width'
  | 'widths'
  | 'first'
  | 'math-open'
  | 'math'
  | 'setting'
  | 'format'
  | 'numbers'
  | 'progress'
  | 'authors'
  | 'affiliation'
  | 'hosts'
  | 'theme'
  | 'font'
  | 'without'
  | 'transition'
  | 'citation'
  | 'background'
  | 'codec'
  | 'layer'
  | 'layers'
  | 'picture'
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

/** The settings drawn on the slides: on all of them, or on the title page. */
export const everywhere = ['numbers', 'progress'] as const;
export const blocks = ['authors', 'event', 'hosts', 'logos'] as const;
export type BlockName = (typeof blocks)[number];
export type DrawnName = (typeof everywhere)[number] | BlockName;

/** One of them, with its attributes. */
export interface Drawn {
  name: DrawnName;
  value: string;
  attrs: Attrs;
  /** Where it is written, if it is. */
  line?: number;
}

export interface Author {
  line: number;
  name: string;
  /** The keys of the places where they work. */
  labs: string[];
  speaker: boolean;
}

/** A place where authors work. Its key says it in short. */
export interface Lab {
  line: number;
  key: string;
  name: string;
}

export interface Deck {
  /** The settings as they are written. */
  settings: Record<string, string>;
  title: string;
  format: Format;
  theme: string;
  /** Those that can be chosen. */
  themes: Themes;
  transition: Transition;
  /** `on`, `off`, or how to write them: `x/N`. */
  numbers: Drawn;
  /** The bar that says how far the talk is: `on` or `off`. */
  progress: Drawn;
  /** How the authors listed one by one are shown. Without such a list: their names, as a text. */
  authors: Drawn;
  event: Drawn;
  /** The logos of the places where the authors work: `on` or `off`. */
  hosts: Drawn;
  /** The other ones: files separated by commas. */
  logos: Drawn;
  people: Author[];
  labs: Lab[];
  sections: Section[];
  slides: Slide[];
  issues: Issue[];
}

export const errors: ReadonlySet<IssueCode> = new Set(['width', 'math-open', 'math', 'file-missing', 'file-outside']);

/** Slide size, in the pixels used to lay it out before scaling. */
export const sizes: Record<Format, [number, number]> = { '16:9': [1280, 720], '4:3': [960, 720] };

/** The theme of a slide that does not choose one: its section's, or the presentation's. */
export const themeAbove = (deck: Deck, { line }: Slide): string => deck.sections[sectionAt(deck, line)]?.attrs.theme ?? deck.theme;

/** What a slide shows, wherever it is in the presentation. */
export const drawingOf = (html: string): string => html.replace(/ data-line="-?\d+"/g, '').replace(/<i class="(?:number|progress)"[^>]*>[^<]*<\/i>/g, '');

/** In `x/N`, `x` is the number of the slide, and `N` the last one. */
const numberSigns = /(?<![\p{L}\d])[xN](?![\p{L}\d])/gu;
export const isNumbering = (value: string): boolean => value === 'on' || value === 'off' || !!value.match(numberSigns)?.includes('x');
export const writeNumber = (value: string, number: number, last: number): string => (value === 'on' ? 'x' : value).replace(numberSigns, (sign) => String(sign === 'x' ? number : last));
/** In pixels of the slide. */
export const numberSize = 20;
/** The settings that are on every slide: with the cursor there, any slide can be looked at. */
export const isEverywhere = (deck: Deck, line: number): boolean => everywhere.some((name) => deck[name].line === line);

/** The setting drawn on the slides that this line is about. */
export function drawnAt(deck: Deck, line: number): Drawn | undefined {
  const name = [...everywhere, ...blocks].find((one) => deck[one].line === line);
  return name ? deck[name] : [...deck.people, ...deck.labs].some((one) => one.line === line) ? deck.authors : undefined;
}

export const displays = ['names', 'photos', 'speaker', 'off'] as const;
export type Display = (typeof displays)[number];
export const isDisplay = (value: string): value is Display => (displays as readonly string[]).includes(value);
/** How the authors listed one by one are shown. */
export const displayOf = ({ authors: { value } }: Deck): Display => (isDisplay(value) ? value : 'names');
/** The one put forward. */
export const speakerOf = ({ people }: Deck): Author | undefined => people.find((one) => one.speaker);

/** The places where the authors work, in the order in which they are numbered. Without a list of authors: all of them. */
export function labsOf({ people, labs }: Deck): Lab[] {
  if (!people.length) return labs;
  return [...new Set(people.flatMap((one) => one.labs))].map((key) => labs.find((one) => one.key === key) ?? { line: people.find((one) => one.labs.includes(key))!.line, key, name: key });
}
export const logosOf = ({ logos }: Deck): string[] => logos.value.split(/\s*,\s*/).filter(Boolean);

/** Where the media of the title page are, and what their files are named after. */
export type Portrait = 'authors' | 'logos';

export const videoFile = /\.(?:mp4|m4v|webm|mov|ogv)$/i;
export const pictureFile = /\.(?:svg|png|jpe?g|gif|webp|avif)$/i;

/** The slide that holds the recurring elements is not one of the presentation. */
export const isRecurring = (slide: Slide): boolean => slide.attrs.kind === 'recurring';
export const isProjected = (slide: Slide): boolean => !slide.attrs.hide && !isRecurring(slide);
/** Titles speak for themselves: they show no number. */
export const isNumbered = (slide: Slide): boolean => isProjected(slide) && slide.attrs.kind !== 'cover' && slide.attrs.kind !== 'section';
/** Its number for the user, from 1. */
export const numberOf = (deck: Deck, index: number): number => deck.slides.slice(0, index + 1).filter((slide) => !isRecurring(slide)).length;

/** Index of the slide shown when the cursor is on this line. The title of a section shows its first slide. */
export function slideAt(deck: Deck, line: number): number {
  const real = (from: number) => Math.max(from, deck.slides.findIndex((slide, k) => k >= from && !isRecurring(slide)));
  const section = deck.sections.find((one) => one.line === line);
  if (section && deck.slides[section.first]) return real(section.first);
  const next = deck.slides.findIndex((slide) => slide.line > line);
  return next === 0 ? real(0) : (next < 0 ? Math.max(1, deck.slides.length) : next) - 1;
}

/** The containers that hold something, or that wait for it: those that are not split. */
export const leavesOf = (cell: Cell): Cell[] => (cell.split ? cell.cells.flatMap(leavesOf) : [cell]);
export const groupsOf = (slide: Slide): Group[] => leavesOf(slide.cell).flatMap((cell) => cell.groups);
/** The container that holds this one. */
export function parentOf(cell: Cell, child: Cell): Cell | undefined {
  if (cell.cells.includes(child)) return cell;
  for (const one of cell.cells) {
    const found = parentOf(one, child);
    if (found) return found;
  }
  return undefined;
}

/** Which container it is: `` for the whole slide, `1.0` for the first part of the second one. */
export function pathOf(cell: Cell, wanted: Cell, path = ''): string | undefined {
  if (cell === wanted) return path;
  for (const [k, one] of cell.cells.entries()) {
    const found = pathOf(one, wanted, path ? `${path}.${k}` : String(k));
    if (found !== undefined) return found;
  }
  return undefined;
}
export const cellAt = (cell: Cell, path: string): Cell | undefined => (path ? path.split('.') : []).reduce((one: Cell | undefined, k) => one?.cells[Number(k)], cell);

export const picturesOf = (slide: Slide): Picture[] => groupsOf(slide).flatMap((group) => group.parts).flatMap((part) => (part.kind === 'pictures' ? part.pictures : []));

/** The recurring elements, by name: all of them, or those of a theme. The slide that holds them says which theme they belong to, as for any slide. */
export const recurringOf = (deck: Deck, theme?: string): { name: string; group: Group; slide: Slide }[] =>
  deck.slides.filter((slide) => isRecurring(slide) && (theme === undefined || slide.theme === theme)).flatMap((slide) => groupsOf(slide).map((group) => ({ name: nameOf(group), group, slide })));

/** The name of a recurring element: the one it was given, or what it shows. */
function nameOf({ attrs, parts }: Group): string {
  const [first] = parts;
  const own = attrs.name ?? (first && 'attrs' in first ? first.attrs.name : undefined);
  if (own) return clean(own);
  if (first?.kind === 'pictures') {
    const { attrs: said, alt, src } = first.pictures[0]!;
    return clean(said.name ?? (alt || src.replace(/^.*\/|\.\w+$/g, '')));
  }
  return clean(first?.kind === 'text' ? first.lines[0]! : first?.kind === 'list' ? first.items[0]!.lines[0]! : '') || first?.kind || '?';
}
/** What can be written after `name=` and in `without=`. */
export const clean = (name: string): string => name.replace(/["{},*`$[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();

/** Index of the section that this line belongs to, or -1 before the first one. */
export const sectionAt = (deck: Deck, line: number): number => deck.sections.findLastIndex((section) => section.line <= line);
