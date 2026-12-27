import katex from 'katex';
import { escapeHtml, inline, type InlineContext } from './inline.ts';
import type { Attrs, Columns, Deck, Group, Issue, ListItem, Part, PicturesPart, Slide } from './model.ts';

/** Where a file named in the source really is, or what is wrong with it. */
export type Media = { url: string; ratio?: number; issue?: Issue['code'] } | { url?: undefined; issue: Issue['code'] };
export type FindMedia = (name: string) => Media;

/** One HTML string per slide, and the problems found on the way. */
export function render(deck: Deck, find: FindMedia): { slides: string[]; issues: Issue[] } {
  const issues: Issue[] = [];
  let number = 0;
  const slides = deck.slides.map((slide) => {
    if (!slide.attrs.hide) number++;
    return renderSlide(slide, deck.numbers && !slide.attrs.hide ? number : 0, find, (issue) => issues.push(issue));
  });
  return { slides, issues };
}

function renderSlide(slide: Slide, number: number, find: FindMedia, report: (issue: Issue) => void): string {
  const context = (line: number): InlineContext => ({
    math: (tex, display) => {
      const { html, error } = math(tex, display);
      if (error) report(display ? { code: 'math', line, detail: error } : { code: 'math', line, mark: tex, detail: error });
      return html;
    },
    soon: (what, mark) => report({ code: 'soon', line, mark, detail: what }),
  });
  /** Each line of the source is a line on the slide. */
  const text = (lines: string[], line: number) => lines.map((one, k) => inline(one, context(line + k))).join('<br>');

  const list = (items: ListItem[]): string => {
    const first = items[0]!;
    let html = first.ordered ? '<ol>' : '<ul>';
    for (let k = 0; k < items.length; ) {
      const entry = items[k++]!;
      const from = k;
      while (k < items.length && items[k]!.depth > entry.depth) k++;
      const nested = items.slice(from, k);
      html += `<li${attributes(entry.attrs, entry.line)}>${text(entry.lines, entry.line)}${nested.length ? list(nested) : ''}</li>`;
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
      return `<img${attributes({ ...picture.attrs, w: undefined }, line)}${place}${data} src="${escapeHtml(media.url)}" alt="${escapeHtml(picture.alt)}">`;
    });
    return `<div class="pictures${all.every((picture) => picture.attrs.at) ? ' away' : ''}">${html.join('')}</div>`;
  };

  const part = (p: Part): string => {
    switch (p.kind) {
      case 'text': {
        const tag = p.heading ? 'h3' : 'p';
        return `<${tag}${attributes(p.attrs, p.line)}>${text(p.lines, p.line)}</${tag}>`;
      }
      case 'list':
        return list(p.items);
      case 'math':
        return `<div${attributes(p.attrs, p.line, 'math')}>${context(p.line).math(p.tex, true)}</div>`;
      case 'html':
        return `<div${attributes({}, p.line, 'html')}>${p.html}</div>`;
      case 'pictures':
        return pictures(p);
    }
  };

  const group = (g: Group) =>
    `<div${attributes(g.attrs, g.line, g.parts.length && g.parts.every(isAway) && !g.attrs.at ? 'group away' : 'group')}>${g.parts.map(part).join('')}</div>`;
  const columns = (c: Columns) =>
    `<div class="columns">${c.columns
      .map((one) => `<div${attributes(one.attrs, one.line, 'column', `--share:${+one.width.toFixed(4)}`)}>${one.groups.map(group).join('')}</div>`)
      .join('')}</div>`;

  const title = slide.title ? `<h2 data-line="${slide.line}">${inline(slide.title, context(slide.line))}</h2>` : '';
  const body = slide.blocks.map((block) => (block.kind === 'group' ? group(block) : columns(block))).join('');
  return `<section class="slide${slide.attrs.dark ? ' dark' : ''}" data-line="${slide.line}"${number ? ` data-number="${number}"` : ''}>${title}<div class="body">${body}</div></section>`;
}

/** Placed by hand: it leaves no room behind it. */
const isAway = (p: Part): boolean => (p.kind === 'pictures' ? p.pictures.every((one) => one.attrs.at) : (p.kind === 'text' || p.kind === 'math') && !!p.attrs.at);

function attributes(attrs: Attrs, line: number, name = '', style = ''): string {
  const classes = [name, attrs.at && 'free', attrs.step && `step ${attrs.step}`].filter(Boolean).join(' ');
  const styles = [
    style,
    attrs.at && `left:${attrs.at[0]}%;top:${attrs.at[1]}%`,
    attrs.w !== undefined && `width:${attrs.w}%`,
    attrs.size !== undefined && `font-size:${attrs.size}em`,
  ].filter(Boolean);
  return (
    (classes ? ` class="${classes}"` : '') + (styles.length ? ` style="${styles.join(';')}"` : '') + ` data-line="${line}"`
  );
}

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
