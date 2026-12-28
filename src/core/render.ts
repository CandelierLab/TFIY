import katex from 'katex';
import { drawCover } from './cover.ts';
import { animated, attributes, type FindMedia } from './html.ts';
import { escapeHtml, inline, mathIn, type InlineContext } from './inline.ts';
import { longName, shortName, type Bibliography } from './bib.ts';
import { isColor } from './colors.ts';
import { familyOf } from './fonts.ts';
import { isNumbered, isProjected, isRecurring, numberSize, recurringOf, videoFile, writeNumber, type Attrs, type Cell, type Deck, type Group, type Issue, type LinePart, type ListItem, type Part, type PicturesPart, type Slide, type Span, type TablePart, type VideoAttrs } from './model.ts';
import { boxOf, onBackground, placedBy, plainTheme, styleOf } from './themes.ts';

import { parse } from './parse.ts';

/** The notes of a slide, written like any other text. */
export function renderNotes({ notes }: Slide, find: FindMedia, bib: Bibliography = new Map()): string {
  const [slide] = parse(`## \n${notes.map((note) => note.text).join('\n\n')}`).slides;
  return renderSlide({ ...slide!, title: '' }, '', { find, bib, cited: new Set(), recurring: [] }, () => {}).replace(/^.*?<div class="body">|<\/div><\/section>$/gs, '');
}

/** One HTML string per slide, and the problems found on the way. */
export function render(deck: Deck, find: FindMedia, bib: Bibliography = new Map()): { slides: string[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const report = (issue: Issue) => issues.push(issue);
  const sources: Sources = { deck, find, bib, cited: new Set(), recurring: [] };
  // Drawn once, for all the slides.
  sources.recurring = recurringOf(deck).map(({ name, group, slide }) => ({ name, theme: slide.theme, html: draw(slide, sources, () => {}).group(group).replace(/ data-(?:line|steps)="[^"]*"/g, '') }));
  let number = 0;
  const last = deck.slides.filter(isProjected).length;
  const slides = deck.slides.map((slide) => renderSlide(slide, isProjected(slide) ? about(deck, slide, ++number, last) : '', sources, report));
  // Once everything is cited.
  deck.slides.forEach((slide, k) => {
    if (slide.attrs.kind === 'references') slides[k] = slides[k]!.replace(listHere, () => [...sources.cited].map((key) => `<li>${longName(bib.get(key)!, true)}</li>`).join(''));
  });
  return { slides, issues };
}

/** The number of the slide, and the bar that says how far the talk is. */
function about({ numbers, progress }: Deck, slide: Slide, number: number, last: number): string {
  let html = '';
  if (progress.value === 'on' && slide.attrs.kind !== 'cover') {
    const { color, thick } = progress.attrs;
    html += `<i class="progress" style="width:${+((number / last) * 100).toFixed(2)}%${thick ? `;height:${thick}px` : ''}${color ? `;background:${color}` : ''}"></i>`;
  }
  if (numbers.value === 'off' || !isNumbered(slide)) return html;
  const { at, size, font, color, z } = numbers.attrs;
  const style = [
    at && `left:${at[0]}%;top:${at[1]}%`,
    `font-size:${+((size ?? 1) * numberSize).toFixed(1)}px`,
    font && `font-family:${familyOf(font)}`,
    color && `color:${color};opacity:1`,
    z && `--z:${z}`,
  ].filter(Boolean).join(';');
  return `${html}<i class="number${at ? ' free' : ''}" style="${style}" data-line="${numbers.line ?? -1}" data-setting="numbers" data-room="${escapeHtml(writeNumber(numbers.value, last, last))}">${escapeHtml(writeNumber(numbers.value, number, last))}</i>`;
}

interface Sources {
  deck?: Deck;
  find: FindMedia;
  bib: Bibliography;
  /** The works cited so far, in the order of the talk. */
  cited: Set<string>;
  /** What is behind the slides of each theme. */
  recurring: { name: string; theme: string; html: string }[];
}
const listHere = '<!--references-->';

/** Writes what a slide holds. */
function draw(slide: Slide, { find, bib, cited }: Sources, report: (issue: Issue) => void) {
  /** The words of these lines that are animated, in their order. */
  const wordsOf = (line: number, end = line) => {
    const all = isRecurring(slide) ? [] : slide.words.filter((one) => one.line >= line && one.line <= end);
    return () => (all.length ? animated(all.shift()!.steps) : '');
  };
  const context = (line: number, steps = wordsOf(line)): InlineContext => ({
    steps,
    math: (tex, display) => {
      const { html, error } = math(tex, display);
      if (error) report(display ? { code: 'math', line, detail: error } : { code: 'math', line, mark: tex, detail: error });
      return html;
    },
    cite: (keys) => `<span class="cite">(${references(keys, line).map((one) => (typeof one === 'string' ? one : escapeHtml(shortName(one)))).join('; ')})</span>`,
  });
  const references = (keys: string[], line: number) =>
    keys.map((key) => {
      const found = bib.get(key);
      if (found && isProjected(slide)) cited.add(key);
      if (!found) report({ code: 'citation', line, mark: key, detail: key });
      return found ?? `<span class="wrong">${escapeHtml(key)}</span>`;
    });
  /** Each line of the source is a line on the slide. */
  const text = (lines: string[], { line, end }: Span) => {
    const words = wordsOf(line, end);
    return lines.map((one, k) => inline(one, context(line + k, words))).join('<br>');
  };

  const list = (items: ListItem[]): string => {
    const first = items[0]!;
    let html = first.ordered ? '<ol>' : '<ul>';
    for (let k = 0; k < items.length; ) {
      const entry = items[k++]!;
      const from = k;
      while (k < items.length && items[k]!.depth > entry.depth) k++;
      const nested = items.slice(from, k);
      html += `<li${attributes(entry.attrs, entry.line)}>${text(entry.lines, entry)}${nested.length ? list(nested) : ''}</li>`;
    }
    return html + (first.ordered ? '</ol>' : '</ul>');
  };

  const pictures = ({ pictures: all, line }: PicturesPart): string => {
    const share = 100 / all.length;
    const html = all.map((picture, k) => {
      const media = find(picture.src);
      if (media.issue) report({ code: media.issue, line, mark: picture.src, detail: picture.src });
      const { w, at } = picture.attrs;
      const width = w ?? (at ? 50 : share);
      const place = ` data-pic="${k}"`;
      if (media.url === undefined) return `<span${attributes(picture.attrs, line, 'missing')}${place}>${escapeHtml(picture.src || '?')}</span>`;
      const data = ` data-w="${width}"${w === undefined ? '' : ' data-fixed'}${media.ratio ? ` data-ratio="${media.ratio}"` : ''}`;
      const start = `${attributes({ ...picture.attrs, w: undefined }, line)}${place}${data} src="${escapeHtml(media.url)}"`;
      if (picture.steps) {
        const names = media.layers?.();
        for (const step of picture.steps) {
          for (const name of [...step.show, ...step.hide]) if (names && !names.includes(name)) report({ code: 'layer', line: step.line, mark: name, detail: name });
        }
        const layers = picture.steps.map(({ show, hide, click, rank }) => ({ show, hide, click, rank }));
        const holder = `${attributes({ ...picture.attrs, w: undefined }, line, 'layered')}${place}${data} data-src="${escapeHtml(media.url)}"`;
        return `<div${holder} data-layers="${escapeHtml(JSON.stringify(layers))}" role="img" aria-label="${escapeHtml(picture.alt)}"></div>`;
      }
      return picture.video ? `<video${start}${playing(picture.attrs.video)}></video>` : `<img${start} alt="${escapeHtml(picture.alt)}">`;
    });
    return `<div class="pictures${all.every((picture) => picture.attrs.at) ? ' away' : ''}">${html.join('')}</div>`;
  };

  const table = ({ rows, header, align, line }: TablePart): string => {
    const width = Math.max(...rows.map((row) => row.cells.length), 0);
    const drawn = rows.map(({ cells, attrs, line: at }, k) => {
      const tag = header && !k ? 'th' : 'td';
      const words = wordsOf(at);
      const row = Array.from({ length: width }, (_, n) => `<${tag}${align[n] ? ` style="text-align:${align[n]}"` : ''}>${inline(cells[n]?.replace(/\\\|/g, '|') ?? '', context(at, words))}</${tag}>`);
      return `<tr${attributes(attrs, at)}>${row.join('')}</tr>`;
    });
    return `<table data-line="${line}">${header ? `<thead>${drawn.shift()}</thead>` : ''}<tbody>${drawn.join('')}</tbody></table>`;
  };

  const rule = ({ vertical, attrs, line }: LinePart): string => {
    const { color, thick, at, w = at && 50, h = at && 50, ...others } = attrs;
    const style = [color && `color:${color}`, thick !== undefined && `--thick:${thick}px`, vertical && h !== undefined && `height:${h}%`].filter(Boolean).join(';');
    return `<div${attributes({ ...others, at, w: vertical ? undefined : w }, line, vertical ? 'rule upright' : 'rule', style)}></div>`;
  };

  const part = (p: Part): string => {
    switch (p.kind) {
      case 'line':
        return rule(p);
      case 'table':
        return table(p);
      case 'text': {
        const tag = p.heading ? 'h3' : 'p';
        return `<${tag}${attributes(p.attrs, p.line)}>${text(p.lines, p)}</${tag}>`;
      }
      case 'list':
        return list(p.items);
      case 'math':
        return `<div${attributes(p.attrs, p.line, 'math')}>${context(p.line).math(p.tex, true)}</div>`;
      case 'html':
        return `<div${attributes({}, p.line, 'html')}>${mathIn(p.html, (tex, display) => context(p.line).math(tex, display))}</div>`;
      case 'pictures':
        return pictures(p);
    }
  };

  const group = (g: Group) => {
    const [first] = g.parts;
    if (first?.kind === 'line' && g.parts.length === 1) {
      // Alone in its group, it has all the attributes.
      const attrs: Attrs = { ...(isRecurring(slide) ? { at: [5, 16] } : {}), ...first.attrs, ...g.attrs };
      return `<div class="group${attrs.at ? ' away' : ''}" data-line="${g.line}">${rule({ ...first, attrs })}</div>`;
    }
    const away = g.parts.length > 0 && g.parts.every(isAway) && !g.attrs.at;
    // What is behind the slides is always placed by hand.
    const attrs: Attrs = isRecurring(slide) && !away ? { at: [5, 5], ...g.attrs } : g.attrs;
    return `<div${attributes(attrs, g.line, away ? 'group away' : 'group')}>${g.parts.map(part).join('')}</div>`;
  };
  return { context, references, group };
}

function renderSlide(slide: Slide, around: string, sources: Sources, report: (issue: Issue) => void): string {
  const { deck, find } = sources;
  const { context, references, group } = draw(slide, sources, report);
  /** `path` tells the preview which container it is. */
  const inside = ({ cells, groups }: Cell, path: string): string => (cells.length ? cells.map((one, k) => cell(one, path ? `${path}.${k}` : String(k))).join('') : groups.map(group).join(''));
  const cell = (one: Cell, path: string): string => {
    const { attrs: { margin }, fit, split, share } = one;
    const grow = fit ? '' : `flex-grow:${+(share * 100).toFixed(2)}`;
    const draw = (name: string, ...styles: (string | false)[]) => {
      const style = styles.filter(Boolean).join(';');
      return `<div class="cell${split ? ` ${split}` : ''}${name}"${style ? ` style="${style}"` : ''} data-cell="${path}">${inside(one, path)}</div>`;
    };
    if (!margin) return draw(fit ? ' fit' : '', grow, boxOf(one.attrs));
    // In a box of its own: its size does not count in the one of the part.
    return `<div class="padded${fit ? ' fit' : ''}"${grow && ` style="${grow}"`}>${draw('', `padding:${margin[1]}px ${margin[0]}px`, boxOf(one.attrs))}</div>`;
  };

  const { bg, notitle, kind, without } = slide.attrs;
  let behind = '';
  if (bg && !isColor(bg)) {
    const media = find(bg);
    if (media.issue) report({ code: media.issue, line: slide.line, mark: bg, detail: bg });
    const src = media.url && ` class="behind" src="${escapeHtml(media.url)}"`;
    if (src) behind = videoFile.test(bg) ? `<video${src}${playing({ loop: true, muted: true })}></video>` : `<img${src} alt="">`;
  }

  const title = slide.title && !notitle ? `<h2 data-line="${slide.line}">${inline(slide.title, context(slide.line))}</h2>` : '';
  const body = inside(slide.cell, '');
  const cites = slide.cites.map(({ keys, line }) => `<p data-line="${line}">${references(keys, line).map((one) => (typeof one === 'string' ? one : longName(one))).join('<br>')}</p>`);
  const after = [
    slide.attrs.kind === 'references' ? `<ol class="references">${listHere}</ol>` : '',
    slide.attrs.kind === 'cover' && deck ? drawCover(deck, find, (text, line) => inline(text, context(line)), report) : '',
    cites.length ? `<footer>${cites.join('')}</footer>` : '',
  ].join('');
  const shown = isRecurring(slide) || without === true ? [] : sources.recurring.filter(({ name, theme }) => theme === slide.theme && !without?.includes(name));
  const recurring = shown.length ? `<div class="recurring">${shown.map(({ html }) => html).join('')}</div>` : '';
  const name = kind === 'cover' || kind === 'section' ? 'title' : 'normal';
  const usual = (deck?.themes.get(slide.theme) ?? plainTheme)[name];
  const look = name === 'title' ? placedBy(usual, slide.attrs) : usual;
  const style = styleOf(bg && isColor(bg) ? onBackground(look, bg) : look, name) + (bg && isColor(bg) ? `;background:${bg}` : '');
  const placed = name === 'title' ? '' : [boxOf(slide.attrs), marginOf(slide.attrs, !!title, !!after)].filter(Boolean).join(';');
  return `<section class="slide${kind ? ` kind-${kind}` : ''}"${style ? ` style="${style.replace(/^;/, '')}"` : ''} data-line="${slide.line}">${behind}${recurring}${title}<div class="body${slide.cell.split ? ` ${slide.cell.split}` : ''}"${placed && ` style="${placed}"`}>${body}</div>${after}${around}</section>`;
}

/** Instead of the margin of the theme, under the title that stays where it is, and over what is at the bottom. */
function marginOf({ margin }: Attrs, above: boolean, below: boolean): string {
  if (!margin) return '';
  const [x, y] = margin;
  const by = (size: number, usual: string) => `calc(${size}px - ${usual})`;
  const [side, end] = [by(x, 'var(--margin)'), by(y, 'var(--margin) * 0.6875')];
  return `margin:${above ? 0 : end} ${side} ${below ? 0 : end}`;
}

/** How the engine plays a video. */
function playing({ loop, muted, from, to, speed }: VideoAttrs = {}): string {
  const data = Object.entries({ from, to, speed }).map(([name, value]) => (value === undefined ? '' : ` data-${name}="${value}"`));
  return ` data-video playsinline preload="auto"${loop ? ' loop' : ''}${muted ? ' muted' : ''}${data.join('')}`;
}

/** Placed by hand: it leaves no room behind it. */
const isAway = (p: Part): boolean => (p.kind === 'pictures' ? p.pictures.every((one) => one.attrs.at) : (p.kind === 'text' || p.kind === 'math' || p.kind === 'line') && !!p.attrs.at);

const cache = new Map<string, { html: string; error?: string }>();

function math(tex: string, display: boolean): { html: string; error?: string } {
  const key = (display ? 'D' : 'I') + tex;
  let result = cache.get(key);
  if (!result) {
    try {
      result = { html: katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: false }) };
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/^KaTeX parse error:\s*/, '') : String(error);
      result = { html: `<span class="wrong">${escapeHtml(tex)}</span>`, error: message };
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, result);
  }
  return result;
}
