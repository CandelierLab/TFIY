import type { Attrs, Column, Columns, Deck, Group, Issue, IssueCode, ListItem, Part, Picture, Slide } from './model.ts';

export const comment = /^\s*%/;
export const blank = /^\s*$/;
export const heading = /^(#{1,2})(?:\s+(.*))?$/;
export const bars = /^\|\|\|\s*(.*)$/;
const note = /^note:\s?(.*)$/i;
const setting = /^([a-z][\w-]*)\s*:\s*(.*)$/i;
export const item = /^(\s*)(?:-|(\d+)\.)\s+(.*)$/;
/** Attributes at the end of a line. */
export const trailing = /(?:^|\s)\{([^{}]*)\}\s*$/;
const pictures = /^\s*(?:!\[[^\]]*\]\([^)]*\)\s*(?:\{[^{}]*\}\s*)?)+$/;
export const picture = /!\[([^\]]*)\]\(([^)]*)\)\s*(?:\{([^{}]*)\})?/g;
const htmlBlock = /^\s*<(?:!--|\/?(?:address|article|aside|audio|blockquote|canvas|center|details|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|iframe|main|nav|object|ol|p|picture|pre|script|section|style|svg|table|ul|video)\b)/i;
const videos = /\.(mp4|webm|mov|m4v|ogv)$/i;
/** Attributes alone on their line: they are those of the group. */
export const alone = /^\s*\{([^{}]*)\}\s*$/;
export const namedSizes: Record<string, number> = { XS: 0.65, S: 0.8, M: 1, L: 1.25, XL: 1.6 };

export const linesOf = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);

/** Reads the source text. Never throws: what is wrong is listed in `issues`. */
export function parse(text: string): Deck {
  const lines = linesOf(text);
  const deck: Deck = { settings: {}, title: '', format: '16:9', numbers: true, sections: [], slides: [], issues: [] };
  const report = (code: IssueCode, line: number, mark?: string, detail?: string) => {
    const issue: Issue = { code, line };
    if (mark) issue.mark = mark;
    if (detail) issue.detail = detail;
    deck.issues.push(issue);
  };

  /** Splits `text {attributes}`. */
  const split = (source: string, line: number): [string, Attrs] => {
    const found = trailing.exec(source);
    return found ? [source.slice(0, found.index).trimEnd(), readAttrs(found[1]!, line, report)] : [source.trimEnd(), {}];
  };

  let slide: Slide | undefined;
  let columns: Columns | undefined;
  let group: Group | undefined;

  const openSlide = (line: number, title: string, attrs: Attrs): Slide => {
    columns = group = undefined;
    slide = { line, end: line, title, attrs, blocks: [], notes: [] };
    deck.slides.push(slide);
    return slide;
  };
  const openGroup = (line: number): Group => {
    if (group) return group;
    const current = slide ?? openSlide(line, '', {});
    group = { kind: 'group', line, end: line, attrs: {}, parts: [] };
    (columns ? columns.columns.at(-1)!.groups : current.blocks).push(group);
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
      const [title, attrs] = split(head[2] ?? '', i);
      if (head[1] === '##') openSlide(i, title, attrs);
      else {
        deck.sections.push({ line: i, title, first: deck.slides.length });
        slide = columns = group = undefined;
      }
      continue;
    }

    const bar = bars.exec(line);
    if (bar) {
      group = undefined;
      const [width, attrs] = split(bar[1]!, i);
      if (!width) {
        if (columns) columns.columns.at(-1)!.end = i - 1;
        else report('columns', i);
        columns = undefined;
        continue;
      }
      if (!columns) {
        columns = { kind: 'columns', line: i, end: i, columns: [] };
        (slide ?? openSlide(i, '', {})).blocks.push(columns);
      }
      columns.columns.push({ line: i, end: -1, width: readWidth(width, i, report), attrs, groups: [] });
      continue;
    }

    const noted = note.exec(line);
    if (noted) {
      group = undefined;
      const start = i;
      const text = [noted[1]!];
      while (i + 1 < lines.length && !isBreak(lines[i + 1]!)) if (!comment.test(lines[++i]!)) text.push(lines[i]!);
      (slide ?? openSlide(i, '', {})).notes.push({ line: start, end: i, text: text.join('\n').trim() });
      continue;
    }

    if (!group?.parts.length && htmlBlock.test(line)) {
      const start = i;
      const html = [line];
      while (i + 1 < lines.length && !blank.test(lines[i + 1]!) && !heading.test(lines[i + 1]!)) if (!comment.test(lines[++i]!)) html.push(lines[i]!);
      add({ kind: 'html', line: start, end: i, html: html.join('\n') });
      continue;
    }

    const shared = alone.exec(line);
    if (shared) {
      const target = openGroup(i);
      Object.assign(target.attrs, readAttrs(shared[1]!, i, report));
      target.end = i;
      continue;
    }

    if (/^\s*\$\$/.test(line)) {
      i = readMath(lines, i, add, split, report);
      continue;
    }

    if (pictures.test(line)) {
      const found: Picture[] = [];
      for (const [, alt, src, attrs] of line.matchAll(picture)) {
        if (videos.test(src!)) report('soon', i, src, 'video');
        else found.push({ alt: alt!, src: src!.trim(), attrs: attrs === undefined ? {} : readAttrs(attrs, i, report) });
      }
      if (found.length) add({ kind: 'pictures', line: i, end: i, pictures: found });
      continue;
    }

    if (/^@\s/.test(line)) {
      report('soon', i, undefined, 'animation');
      continue;
    }
    if (/^\s*\|/.test(line)) {
      report('soon', i, undefined, 'table');
      continue;
    }

    const last = group?.parts.at(-1);
    const bullet = item.exec(line);
    if (bullet) {
      const [content, attrs] = split(bullet[3]!, i);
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
    if (last?.kind === 'list' && /^\s/.test(line)) {
      const entry = last.items.at(-1)!;
      entry.lines.push(content.trim());
      Object.assign(entry.attrs, attrs);
      entry.end = last.end = group!.end = i;
      continue;
    }
    const title = /^###\s+(.*)$/.exec(content);
    if (title) add({ kind: 'text', heading: true, line: i, end: i, lines: [title[1]!], attrs });
    else if (last?.kind === 'text' && !last.heading) {
      last.lines.push(content.trim());
      Object.assign(last.attrs, attrs);
      last.end = group!.end = i;
    } else add({ kind: 'text', heading: false, line: i, end: i, lines: [content.trim()], attrs });
  }

  close(deck, lines.length - 1, report);
  return deck;
}

type Report = (code: IssueCode, line: number, mark?: string, detail?: string) => void;

const isBreak = (line: string) => blank.test(line) || heading.test(line) || bars.test(line) || note.test(line);

/** A `name: value` line, at the top of the file. */
export const readSetting = (line: string): [name: string, value: string] | undefined => {
  const found = note.test(line) ? null : setting.exec(line);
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
    } else if (name === 'numbers') {
      if (value === 'on' || value === 'off') deck.numbers = value === 'on';
      else report('numbers', i, value);
    } else report('setting', i, name, name);
  }
  return i;
}

function readAttrs(source: string, line: number, report: Report): Attrs {
  const attrs: Attrs = {};
  for (const token of source.split(/\s+/).filter(Boolean)) {
    const [name, value] = token.split(/=(.*)/s) as [string, string?];
    const number = value !== undefined && /^\d+(\.\d+)?%?$/.test(value) ? parseFloat(value) : NaN;
    const point = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(value ?? '');
    if (token === '+') attrs.step = 'none';
    else if (token === '+fade') attrs.step = 'fade';
    else if (token === '+zoom') attrs.step = 'zoom';
    else if (token === 'dark') attrs.dark = true;
    else if (token === 'hide') attrs.hide = true;
    else if (name === 'w' && number > 0) attrs.w = number;
    else if (name === 'at' && point) attrs.at = [Number(point[1]), Number(point[2])];
    else if (name === 'size' && number > 0) attrs.size = number;
    else if (name === 'size' && value && namedSizes[value]) attrs.size = namedSizes[value];
    else report('attribute', line, token, token);
  }
  return attrs;
}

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
  let text = lines[start]!.trim().slice(2);
  let i = start;
  while (!text.includes('$$')) {
    const next = lines[i + 1];
    if (next === undefined || blank.test(next) || heading.test(next) || bars.test(next)) {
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

/** Last lines of slides and columns, once everything is known. */
function close(deck: Deck, last: number, report: Report): void {
  const starts = [...deck.slides, ...deck.sections].map((x) => x.line).sort((a, b) => a - b);
  for (const slide of deck.slides) {
    slide.end = (starts.find((line) => line > slide.line) ?? last + 1) - 1;
    for (const block of slide.blocks) {
      if (block.kind !== 'columns') continue;
      const { columns } = block;
      columns.forEach((column: Column, k) => {
        if (column.end < 0) column.end = columns[k + 1] ? columns[k + 1]!.line - 1 : slide.end;
      });
      block.end = columns.at(-1)!.end;
      if (columns.reduce((sum, column) => sum + column.width, 0) > 1.01) report('widths', block.line);
    }
  }
  if (!deck.title) deck.title = deck.slides[0]?.title ?? '';
}
