import { readSign, settle } from './clicks.ts';
import { isColor } from './colors.ts';
import { fontNames, isFont } from './fonts.ts';
import { marks } from './inline.ts';
import { alignOf, cellsOf, isRule } from './table.ts';
import { firstTheme, ownThemes, type Themes } from './themes.ts';
import { blocks, everywhere, horizontals, isDisplay, isNumbering, isRecurring, pictureFile, recurringOf, sectionAt, slideKinds, themeAbove, transitions, verticals, videoFile, type Animation, type Attrs, type Cell, type Deck, type Drawn, type DrawnName, type Group, type Issue, type IssueCode, type LayerStep, type ListItem, type Part, type Picture, type Slide, type TablePart } from './model.ts';

export const comment = /^\s*%/;
export const blank = /^\s*$/;
export const heading = /^(#{1,2})(?:\s+(.*))?$/;
/** A line that splits a container: `|||` puts what follows on the right, `---` puts it below. The longest sign splits first. */
export interface Sign {
  split: 'across' | 'down';
  /** Its place in the order: `|||`, `---`, `||`, `--`. */
  level: number;
  /** Size of what follows, as written: `1/3`, `40%`, or `fit`. */
  size: string;
  /** What follows is the first part: it is written only when there is something to say about it. */
  first: boolean;
  /** What is between its braces. */
  own?: string;
}
export function signOf(line: string): Sign | undefined {
  const [, sign = '', first, size = '', own] =
    /^(\|{2,})\s*(first\b)?\s*([^|{}]*?)\s*(?:\{([^{}]*)\})?\s*$/.exec(line) ?? /^(-{2,})(?:\s+(first))?(?:\s+([\d.]+%|\d+\/\d+|fit))?\s*(?:\{([^{}]*)\})?\s*$/.exec(line) ?? [];
  return sign ? { split: sign[0] === '|' ? 'across' : 'down', level: sign.length * 2 + (sign[0] === '|' ? 1 : 0), first: !!first, size, ...(own === undefined ? {} : { own }) } : undefined;
}
/** The sign of this level. */
export const signFor = (level: number): string => (level % 2 ? '|' : '-').repeat(level >> 1);
/** `## Title`: a slide starts there. */
export const startsSlide = (line: string): boolean => heading.exec(line)?.[1] === '##';
const note = /^note:\s?(.*)$/i;
export const cite = /^cite:\s*(.*)$/i;
export const keysOf = (list: string): string[] => list.split(/[\s,;]+/).map((key) => key.replace(/^@/, '')).filter(Boolean);
const setting = /^([a-z][\w-]*)\s*:\s*(.*)$/i;
export const item = /^(\s*)(?:-|(\d+)\.)\s+(.*)$/;
/** Attributes at the end of a line. */
export const trailing = /(?:^|\s)\{([^{}]*)\}\s*$/;
/** The name of a file can have parentheses: `image (1).png`. */
const pictures = /^\s*(?:!\[[^\]]*\]\((?:\([^()]*\)|[^)])*\)\s*(?:\{[^{}]*\}\s*)?)+$/;
export const picture = /!\[([^\]]*)\]\(((?:\([^()]*\)|[^)])*)\)\s*(?:\{([^{}]*)\})?/g;
/** A line to draw: `___`, or a single `|`. */
export const rule = /^\s*(_{3,}|\|)(?:\s+\{[^{}]*\})?\s*$/;
/** Lines under an SVG: `@ show Arrows`, or `@2.1 show Arrows` with the number of the click. */
export const animation = /^\s*@(?:([1-9]\d*)(?:\.(\d+))?)?(?=\s|$)/;
export const htmlBlock = /^\s*<(?:!--|\/?(?:address|article|aside|audio|blockquote|canvas|center|details|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|iframe|main|nav|object|ol|p|picture|pre|script|section|style|svg|table|ul|video)\b)/i;
/** Attributes alone on their line: they are those of the group. */
export const alone = /^\s*\{([^{}]*)\}\s*$/;
/** One by one, with what is between quotes in one piece: `bg="Maze complex.mp4"`. */
export const tokensOf = (attributes: string): string[] => attributes.match(/(?:"[^"]*"?|[^\s"])+/g) ?? [];
export const namedSizes: Record<string, number> = { XS: 0.65, S: 0.8, M: 1, L: 1.25, XL: 1.6 };

export const linesOf = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);

/** `<!-- … -->` on several lines, often around whole slides: comments too. */
export function withoutComments(lines: string[]): string[] {
  let end = -1;
  return lines.map((line, i) => {
    if (i <= end) return '%';
    if (!/^\s*<!--/.test(line) || line.includes('-->')) return line;
    end = lines.findIndex((one, k) => k > i && one.includes('-->'));
    return end < 0 ? line : '%';
  });
}

/** What is written in a slide, before its containers are known. */
interface Draft {
  slide: Slide;
  /** The first line of its content. */
  start: number;
  signs: { line: number; split: 'across' | 'down'; level: number; first: boolean; share?: number; fit: boolean; own?: Attrs }[];
  /** The groups between the signs. */
  pieces: Group[][];
}

/** Reads the source text. Never throws: what is wrong is listed in `issues`. */
export function parse(text: string, themes: Themes = ownThemes): Deck {
  const lines = withoutComments(linesOf(text));
  const drawn = (name: DrawnName, value = ''): Drawn => ({ name, value, attrs: {} });
  const deck: Deck = {
    settings: {}, title: '', format: '16:9', theme: firstTheme, themes, transition: 'none',
    numbers: drawn('numbers', 'on'), progress: drawn('progress', 'off'), authors: drawn('authors'), event: drawn('event'), hosts: drawn('hosts', 'on'), logos: drawn('logos'),
    people: [], labs: [], sections: [], slides: [], issues: [],
  };
  const report = (code: IssueCode, line: number, mark?: string, detail?: string) => {
    const issue: Issue = { code, line };
    if (mark) issue.mark = mark;
    if (detail) issue.detail = detail;
    deck.issues.push(issue);
  };

  /** Splits `text {attributes}`. */
  const split = (source: string, line: number, on?: Holder): [string, Attrs] => {
    const found = trailing.exec(source);
    if (!found) return [source.trimEnd(), {}];
    // The source goes to the end of the line.
    const from = lines[line]!.length - source.length + found.index + found[0].indexOf('{') + 1;
    return [source.slice(0, found.index).trimEnd(), readAttrs(found[1]!, { line, from }, themes, report, on)];
  };

  /** Notes the words that are animated in a text of this line. */
  const findWords = (text: string, line: number, from = lines[line]!.indexOf(text)) => {
    if (!/\]\{[^}]*\+/.test(text)) return;
    for (const { inner, look } of marks(text, from)) {
      if (!look) continue;
      const steps: Animation[] = [];
      for (const { 0: sign, index } of lines[line]!.slice(...look).matchAll(/\+\S*/g)) {
        const said = readSign(sign);
        if (said && said.does !== 'play') steps.push({ ...said, click: 0, rank: 0, line, from: look[0] + index, to: look[0] + index + sign.length });
        else report('attribute', line, sign, sign);
      }
      if (steps.length) slideHere(line).words.push({ line, text: lines[line]!.slice(...inner), inner, steps });
    }
  };

  const drafts: Draft[] = [];
  let draft: Draft | undefined;
  let group: Group | undefined;

  const openSlide = (line: number, title = '', attrs: Attrs = {}, start = line): Draft => {
    group = undefined;
    const cell: Cell = { line, end: line, share: 1, attrs, cells: [], groups: [] };
    draft = { slide: { line, end: line, title, attrs, theme: '', cell, signs: [], words: [], notes: [], cites: [] }, start, signs: [], pieces: [[]] };
    drafts.push(draft);
    deck.slides.push(draft.slide);
    return draft;
  };
  const slideHere = (line: number): Slide => (draft ?? openSlide(line)).slide;
  const openGroup = (line: number): Group => {
    if (group) return group;
    const current = draft ?? openSlide(line);
    group = { kind: 'group', line, end: line, attrs: {}, parts: [] };
    current.pieces.at(-1)!.push(group);
    return group;
  };
  const add = (part: Part) => {
    const target = openGroup(part.line);
    target.parts.push(part);
    target.end = part.end;
  };

  let i = readSettings(lines, deck, report);
  for (; i < lines.length; i++) {
    const line = lines[i]!;
    if (comment.test(line)) continue;
    if (blank.test(line)) {
      group = undefined;
      continue;
    }

    const head = heading.exec(line);
    if (head) {
      const [title, attrs] = split(head[2] ?? '', i, head[1] === '##' ? 'slide' : undefined);
      if (head[1] === '##') {
        openSlide(i, title, attrs, i + 1);
        findWords(title, i);
      } else {
        deck.sections.push({ line: i, title, attrs, first: deck.slides.length });
        draft = group = undefined;
      }
      continue;
    }

    const sign = signOf(line);
    if (sign) {
      group = undefined;
      const { signs, pieces } = draft ?? openSlide(i);
      const { split, level, first, size, own } = sign;
      const fit = size === 'fit';
      signs.push({ line: i, split, level, first, fit, ...(size && !fit ? { share: readWidth(size, i, report) } : {}), ...(own === undefined ? {} : { own: readAttrs(own, { line: i, from: 0 }, themes, report, 'container') }) });
      pieces.push([]);
      continue;
    }

    const noted = note.exec(line);
    if (noted) {
      group = undefined;
      const start = i;
      const text = [noted[1]!];
      while (i + 1 < lines.length && !isBreak(lines[i + 1]!)) if (!comment.test(lines[++i]!)) text.push(lines[i]!);
      slideHere(start).notes.push({ line: start, end: i, text: text.join('\n').trim() });
      continue;
    }

    const cited = cite.exec(line);
    if (cited) {
      group = undefined;
      slideHere(i).cites.push({ line: i, end: i, keys: keysOf(cited[1]!) });
      continue;
    }

    if (!group?.parts.length && htmlBlock.test(line)) {
      const start = i;
      const html = [line];
      while (i + 1 < lines.length && !blank.test(lines[i + 1]!) && !heading.test(lines[i + 1]!) && !signOf(lines[i + 1]!)) if (!comment.test(lines[++i]!)) html.push(lines[i]!);
      add({ kind: 'html', line: start, end: i, html: html.join('\n') });
      continue;
    }

    const shared = alone.exec(line);
    if (shared) {
      const target = openGroup(i);
      const near = target.parts.at(-1);
      join(target.attrs, readAttrs(shared[1]!, { line: i, from: line.indexOf('{') + 1 }, themes, report, near?.kind === 'line' ? (near.vertical ? 'vertical' : 'horizontal') : near ? undefined : ruleOf(lines[i + 1])));
      target.end = i;
      continue;
    }

    if (/^\s*\$\$/.test(line)) {
      // Even if it is not closed: it is about to be.
      slideHere(i);
      i = readMath(lines, i, add, split, report);
      continue;
    }

    // In a table, it is a row still empty.
    const drawn = group?.parts.at(-1)?.kind === 'table' ? undefined : ruleOf(line);
    if (drawn) {
      add({ kind: 'line', vertical: drawn === 'vertical', line: i, end: i, attrs: split(line, i, drawn)[1] });
      continue;
    }

    if (pictures.test(line)) {
      const found: Picture[] = [];
      for (const { 0: all, 1: alt, 2: src, 3: written, index } of line.matchAll(picture)) {
        const attrs = written === undefined ? {} : readAttrs(written, { line: i, from: index + all.length - 1 - written.length }, themes, report);
        for (const { does, from, to } of attrs.steps ?? []) if (does === 'color') report('attribute', i, line.slice(from, to), line.slice(from, to));
        found.push({ alt: alt!, src: src!.trim(), video: videoFile.test(src!.trim()), attrs });
      }
      add({ kind: 'pictures', line: i, end: i, pictures: found });
      continue;
    }

    if (animation.test(line)) {
      const above = group?.parts.at(-1);
      const figure = above?.kind === 'pictures' && above.pictures.at(-1);
      if (figure && /\.svg$/i.test(figure.src)) {
        (figure.steps ??= []).push(readLayers(line, i));
        above.end = group!.end = i;
      } else report('layers', i);
      continue;
    }
    // What follows is text: a picture in it would not be drawn.
    const lost = /!\[[^\]]*\]\([^)]*\)/.exec(line.replace(/`[^`]*`/g, (code) => ' '.repeat(code.length)));
    if (lost) report('picture', i, lost[0]);

    const last = group?.parts.at(-1);
    if (/^\s*\|/.test(line)) {
      const [content, attrs] = split(line, i);
      const cells = cellsOf(content).map((cell) => cell.text);
      const table: TablePart = last?.kind === 'table' ? last : { kind: 'table', line: i, end: i, rows: [], header: false, align: [] };
      if (table !== last) add(table);
      if (isRule(cells) && table.rows.length <= 1) {
        table.header = table.rows.length === 1;
        table.align = cells.map(alignOf);
      } else {
        table.rows.push({ line: i, cells, attrs });
        for (const { text, from } of cellsOf(content)) findWords(text, i, from + line.slice(from).search(/\S/));
      }
      table.end = group!.end = i;
      continue;
    }

    const bullet = item.exec(line);
    if (bullet) {
      const [content, attrs] = split(bullet[3]!, i);
      findWords(content, i);
      const indent = bullet[1]!.replace(/\t/g, '    ').length;
      const entry: ListItem = { line: i, end: i, depth: 0, ordered: bullet[2] !== undefined, lines: [content], attrs };
      if (last?.kind === 'list') {
        entry.depth = depthOf(indent, last.items, lines);
        last.items.push(entry);
        last.end = group!.end = i;
      } else add({ kind: 'list', line: i, end: i, items: [entry] });
      continue;
    }

    const [content, attrs] = split(line, i);
    findWords(content.trim(), i);
    if (last?.kind === 'list' && /^\s/.test(line)) {
      const entry = last.items.at(-1)!;
      entry.lines.push(content.trim());
      join(entry.attrs, attrs);
      entry.end = last.end = group!.end = i;
      continue;
    }
    const title = /^###\s+(.*)$/.exec(content);
    if (title) add({ kind: 'text', heading: true, line: i, end: i, lines: [title[1]!], attrs });
    // Lines of the same text are one thing, unless each one comes on its own click.
    else if (last?.kind === 'text' && !last.heading && !(last.attrs.steps && attrs.steps)) {
      last.lines.push(content.trim());
      join(last.attrs, attrs);
      last.end = group!.end = i;
    } else add({ kind: 'text', heading: false, line: i, end: i, lines: [content.trim()], attrs });
  }

  close(deck, drafts, lines.length - 1, report);
  return deck;
}

/** What is written further about the same thing. */
function join(attrs: Attrs, more: Attrs): void {
  const steps = [...(attrs.steps ?? []).filter(({ does }) => !more.steps?.some((one) => one.does === does)), ...(more.steps ?? [])];
  Object.assign(attrs, more, steps.length ? { steps } : {});
}

const isOne = <T extends string>(all: readonly T[], name = ''): name is T => (all as readonly string[]).includes(name);

/** What the attributes are about, when it is not like the others. */
type Holder = 'horizontal' | 'vertical' | 'slide' | 'container' | DrawnName;
const ruleOf = (line = ''): 'horizontal' | 'vertical' | undefined => (rule.test(line) ? (line.trim().startsWith('_') ? 'horizontal' : 'vertical') : undefined);

type Report = (code: IssueCode, line: number, mark?: string, detail?: string) => void;

const isBreak = (line: string) => blank.test(line) || heading.test(line) || !!signOf(line) || note.test(line) || cite.test(line);

/** A `name: value` line, at the top of the file. */
export const readSetting = (line: string): [name: string, value: string] | undefined => {
  const found = note.test(line) || cite.test(line) ? null : setting.exec(line);
  return found ? [found[1]!, found[2]!.trim()] : undefined;
};

/** Reads the settings. Returns the first line after them. */
function readSettings(lines: string[], deck: Deck, report: Report): number {
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i]!;
    if (blank.test(line) || comment.test(line)) continue;
    const found = readSetting(line);
    if (!found) break;
    const [name, value] = found;
    deck.settings[name] = value;
    if (name === 'title') deck.title = value;
    else if (name === 'format') {
      if (value === '16:9' || value === '4:3') deck.format = value;
      else report('format', i, value);
    } else if (isDrawn(name)) {
      const found = trailing.exec(value);
      const said = value.slice(0, found?.index).trim() || (name in canBe ? 'on' : '');
      if (canBe[name]?.(said) === false) report(name as 'numbers', i, said);
      else deck[name].value = said;
      Object.assign(deck[name], { line: i, attrs: found ? readAttrs(found[1]!, { line: i, from: 0 }, deck.themes, report, name) : {} });
    } else if (name === 'author') {
      const found = trailing.exec(value);
      const keys = keysIn(found?.[1] ?? '');
      const who = value.slice(0, found?.index).trim();
      if (who) deck.people.push({ line: i, name: who, labs: [...new Set(keys.filter((key) => key !== 'speaker'))], speaker: keys.includes('speaker') });
    } else if (name === 'affiliation') {
      // Without a name, it is its own.
      const [, key = '', full = key] = /^([^=]*?)\s*(?:=\s*(.*))?$/.exec(value)!;
      if (key && !deck.labs.some((one) => one.key === key)) deck.labs.push({ line: i, key, name: full || key });
    } else if (name === 'theme') {
      if (deck.themes.has(value)) deck.theme = value;
      else report('theme', i, value, [...deck.themes.keys()].join(', '));
    } else if (name === 'transition') {
      if (isOne(transitions, value)) deck.transition = value;
      else report('transition', i, value, transitions.join(', '));
    } else report('setting', i, name, name);
  }
  for (const { line, labs } of deck.people) for (const key of labs) if (!deck.labs.some((one) => one.key === key)) report('affiliation', line, key, key);
  const { line, value } = deck.authors;
  if (deck.people.length && value && !isDisplay(value)) report('authors', line!, value);
  return i;
}

const isDrawn = (name: string): name is DrawnName => ([...everywhere, ...blocks] as string[]).includes(name);
const isSwitch = (value: string): boolean => value === 'on' || value === 'off';
/** Those that are not a text. */
const canBe: Partial<Record<DrawnName, (value: string) => boolean>> = { numbers: isNumbering, progress: isSwitch, hosts: isSwitch };

/** `LPC IML speaker`, or with commas. */
const keysIn = (source: string): string[] => tokensOf(source).flatMap((token) => (token.startsWith('"') ? [token.replace(/^"|",?$/g, '')] : token.split(','))).filter(Boolean);

/** What can be said of the settings drawn on the slides. */
export const drawnWith: Partial<Record<Holder, string[]>> & Record<DrawnName | 'container', string[]> = {
  container: [...verticals, ...horizontals, 'spacing', 'margin'],
  numbers: ['at', 'z', 'size', 'font', 'color'],
  progress: ['color', 'thick'],
  authors: ['affiliations', 'square', 'at', 'w', 'z', 'size', 'font', 'color'],
  event: ['at', 'w', 'z', 'size', 'font', 'color'],
  hosts: ['at', 'w', 'z', 'size'],
  logos: ['together', 'at', 'w', 'z', 'size'],
};

/** `from`: where the source starts in its line. */
function readAttrs(source: string, { line, from }: { line: number; from: number }, themes: Themes, report: Report, on?: Holder): Attrs {
  const attrs: Attrs = {};
  const steps: Animation[] = [];
  let place = 0;
  const known = on && drawnWith[on];
  const holds = on === 'slide' || on === 'container';
  for (const token of tokensOf(source)) {
    const at = (place = source.indexOf(token, place));
    place += token.length;
    const [name, written] = token.split(/=(.*)/s) as [string, string?];
    if (known && !known.includes(name)) {
      report('attribute', line, token, token);
      continue;
    }
    const value = written?.replace(/^"(.*)"$/, '$1');
    const video = () => (attrs.video ??= {});
    const time = seconds(value);
    const number = value !== undefined && /^\d+(\.\d+)?%?$/.test(value) ? parseFloat(value) : NaN;
    const point = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(value ?? '');
    const sides = /^(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?$/.exec(value ?? '');
    const said = token === 'paused' ? { does: 'play' as const, how: 'none' as const } : readSign(token);
    if (said) {
      steps.push({ ...said, click: 0, rank: 0, line, from: from + at, to: from + at + token.length });
      if (said.does === 'play') video().paused = true;
    } else if (token === 'hide' || token === 'notitle') attrs[token] = true;
    else if (isOne(slideKinds, token)) attrs.kind = token;
    else if (holds && isOne(verticals, token)) attrs.vertical = token;
    else if (holds && isOne(horizontals, token)) attrs.horizontal = token;
    else if (holds && name === 'spacing' && sides && !sides[2]) attrs.spacing = number;
    else if (holds && name === 'margin' && sides) attrs.margin = [Number(sides[1]), Number(sides[2] ?? sides[1])];
    else if (token === 'loop' || token === 'muted') video()[token] = true;
    else if ((name === 'from' || name === 'to') && time !== undefined) video()[name] = time;
    else if (name === 'speed' && number > 0) video().speed = number;
    else if (name === 'bg' && value && (isColor(value) || pictureFile.test(value) || videoFile.test(value))) attrs.bg = value;
    else if (name === 'bg' && value) report('background', line, value, value);
    else if (name === (on === 'vertical' ? 'h' : 'w') && number > 0) attrs[name as 'w' | 'h'] = number;
    else if (on && !holds && name === 'thick' && number > 0) attrs.thick = number;
    else if (name === 'color' && value && isColor(value)) attrs.color = value;
    else if (name === 'at' && point) attrs.at = [Number(point[1]), Number(point[2])];
    else if (name === 'z' && /^-?\d{1,3}$/.test(value ?? '')) attrs.z = Number(value);
    else if (name === 'size' && number > 0) attrs.size = number;
    else if (name === 'size' && value && namedSizes[value]) attrs.size = namedSizes[value];
    else if (name === 'theme' && themes.has(value!)) attrs.theme = value!;
    else if (name === 'theme' && value) report('theme', line, value, [...themes.keys()].join(', '));
    else if (name === 'font' && value && isFont(value)) attrs.font = value;
    else if (name === 'font' && value) report('font', line, value, fontNames.join(', '));
    else if (name === 'name' && value) attrs.name = value;
    else if (name === 'group' && value) attrs.group = value;
    else if (known && (token === 'square' || token === 'together')) attrs[token] = true;
    else if (known && name === 'affiliations' && (value === 'short' || value === 'off')) attrs.affiliations = value;
    else if (token === 'without') attrs.without = true;
    else if (name === 'without' && value) attrs.without = value.split(',').map((one) => one.trim()).filter(Boolean);
    else if (name === 'transition' && isOne(transitions, value)) attrs.transition = value;
    else if (name === 'transition' && value) report('transition', line, value, transitions.join(', '));
    else report('attribute', line, token, token);
  }
  // `paused` alone: it appears first, wherever that is written.
  if (steps.length) attrs.steps = steps.sort((a, b) => Number(isPaused(a)) - Number(isPaused(b)));
  return attrs;
}
const isPaused = ({ does, at }: Animation): boolean => does === 'play' && !at;

/** `@ show Arrows, Legend, hide Grid`: all at once. */
function readLayers(source: string, line: number): LayerStep {
  const [sign, click, rank = 0] = animation.exec(source)!;
  const from = source.indexOf('@');
  const step: LayerStep = { does: 'layers', how: 'none', ...(click ? { at: [Number(click), Number(rank)] } : {}), click: 0, rank: 0, line, from, to: from + sign.trim().length, show: [], hide: [] };
  let verb: 'show' | 'hide' = 'show';
  for (const one of source.replace(animation, '').split(',')) {
    const [, said, name] = /^\s*(?:(show|hide)(?:\s+|$))?(.*?)\s*$/i.exec(one)!;
    if (said) verb = said.toLowerCase() as typeof verb;
    if (name) step[verb].push(name);
  }
  return step;
}

/** `12.5`, `1:05`. */
const seconds = (time = ''): number | undefined => {
  const [, minutes = 0, rest] = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(time) ?? [];
  return rest === undefined ? undefined : Number(minutes) * 60 + Number(rest);
};

/** `1/2`, `40%`. */
function readWidth(source: string, line: number, report: Report): number {
  const [, a, b, percent] = /^(?:(\d+)\/(\d+)|(\d+(?:\.\d+)?)%)$/.exec(source) ?? [];
  const width = percent ? Number(percent) / 100 : Number(a) / Number(b);
  if (width > 0 && width <= 1) return width;
  report('width', line, source, source);
  return 0.5;
}

/** `$$ … $$` on one or several lines. A blank line ends it, as in LaTeX. Returns its last line. */
function readMath(
  lines: string[],
  start: number,
  add: (part: Part) => void,
  split: (source: string, line: number) => [string, Attrs],
  report: Report,
): number {
  let text = lines[start]!.trimStart().slice(2);
  let i = start;
  while (!text.includes('$$')) {
    const next = lines[i + 1];
    if (next === undefined || blank.test(next) || heading.test(next) || signOf(next)) {
      report('math-open', start, '$$');
      return i;
    }
    i++;
    if (!comment.test(next)) text += '\n' + next;
  }
  const close = text.indexOf('$$');
  const [rest, attrs] = split(text.slice(close + 2), i);
  add({ kind: 'math', line: start, end: i, tex: text.slice(0, close).trim(), attrs });
  if (rest.trim()) add({ kind: 'text', heading: false, line: i, end: i, lines: [rest.trim()], attrs: {} });
  return i;
}

/** Depth of an item, from its indent compared with the items above. */
function depthOf(indent: number, items: ListItem[], lines: string[]): number {
  for (let k = items.length - 1; k >= 0; k--) {
    const above = items[k]!;
    const other = /^\s*/.exec(lines[above.line]!)![0].replace(/\t/g, '    ').length;
    if (indent > other) return above.depth + 1;
    if (indent === other) return above.depth;
  }
  return 0;
}

/** Last lines of slides, containers and themes, once everything is known. */
function close(deck: Deck, drafts: Draft[], last: number, report: Report): void {
  const starts = [...deck.slides, ...deck.sections].map((x) => x.line).sort((a, b) => a - b);
  for (const { slide, start, signs, pieces } of drafts) {
    slide.end = (starts.find((line) => line > slide.line) ?? last + 1) - 1;
    slide.theme = slide.attrs.theme ?? themeAbove(deck, slide);
    // The title of its section does not have to be written twice.
    if (slide.attrs.kind === 'section' && !slide.title) slide.title = deck.sections[sectionAt(deck, slide.line)]?.title ?? '';
    slide.signs = signs.map((sign) => sign.line);
    slide.cell = split(0, pieces.length - 1);
    slide.cell.attrs = { ...slide.cell.attrs, ...slide.attrs };
    if (!isRecurring(slide)) settle(slide);

    /** The container made of these pieces. */
    function split(from: number, to: number): Cell {
      const inner = signs.slice(from, to);
      const before = signs[from - 1];
      const span: Omit<Cell, 'cells' | 'groups'> = { line: before ? before.line + 1 : start, end: (signs[to]?.line ?? slide.end + 1) - 1, share: 1, attrs: {}, sign: before?.line };
      if (!inner.length) return { ...span, cells: [], groups: pieces[from]! };
      const level = Math.max(...inner.map((sign) => sign.level));
      const cuts = inner.flatMap((sign, k) => (sign.level === level ? [from + k] : []));
      const opening = signs[cuts[0]!]!;
      const opened = opening.first && cuts[0] === from && !pieces[from]!.length;
      for (const cut of opened ? cuts.slice(1) : cuts) if (signs[cut]!.first) report('first', signs[cut]!.line, 'first');
      const starts = [...(opened ? [] : [from]), ...cuts.map((cut) => cut + 1)];
      const cells = starts.map((start): Cell => {
        const cell = split(start, cuts.find((cut) => cut >= start) ?? to);
        const sign = start === from ? undefined : signs[start - 1];
        return { ...cell, sign: sign?.line, attrs: { ...cell.attrs, ...sign?.own }, ...(sign?.fit ? { fit: true } : {}) };
      });
      const sizes = starts.map((start) => (start === from ? undefined : signs[start - 1]!.share));
      // The others share what is left. One that is empty, without any room, does not count: `||| 1/2` in front of each half can be written too.
      const left = 1 - sizes.reduce((sum: number, size) => sum + (size ?? 0), 0);
      const kept = cells.map((_, k) => k).filter((k) => left > 0.01 || sizes[k] !== undefined || cells[k]!.fit || cells[k]!.split || cells[k]!.groups.length);
      const others = kept.filter((k) => sizes[k] === undefined && !cells[k]!.fit).length;
      if (others ? left <= 0.01 : left < -0.01) report('widths', opening.line);
      if (kept.length === 1) return { ...cells[kept[0]!]!, share: 1, fit: undefined, sign: span.sign };
      kept.forEach((k) => (cells[k]!.share = sizes[k] ?? (cells[k]!.fit ? 1 / cells.length : left > 0.01 ? left / others : 1 / cells.length)));
      return { ...span, split: opening.split, cells: kept.map((k) => cells[k]!), groups: [] };
    }
  }
  const names = recurringOf(deck).map((one) => one.name);
  for (const { line, attrs: { without } } of deck.slides) {
    for (const name of Array.isArray(without) ? without : []) if (!names.includes(name)) report('without', line, name, name);
  }
  if (!deck.title) deck.title = deck.slides.find((slide) => !isRecurring(slide))?.title ?? '';
}
