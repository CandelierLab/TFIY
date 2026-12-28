// Text inside a line: emphasis, math, links, HTML.

export interface InlineContext {
  math(tex: string, display: boolean): string;
  /** The works cited in the text, as `Park et al., 2003`. */
  cite(keys: string[]): string;
  /** The attributes of the next words that are animated. */
  steps?(): string;
}

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A title without its markup. */
export const plain = (title: string): string =>
  title.replace(/<[^>]*>/g, '').replace(/\[([^[\]]*)\](?:\([^()]*\)|\{[^{}]*\})/g, '$1').replace(/[*`$]/g, '').trim();

// The first alternative that matches wins, at the leftmost place.
const token = new RegExp(
  [
    /(?<br>\\\\)/,
    /\\(?<escaped>[\\`*$^~{}[\]()#%|<>&!@-])/,
    /`(?<code>[^`]+)`/,
    /\$(?<math>(?=\S)(?:\\.|[^$\\])*?(?<=\S))\$(?!\d)/,
    /(?<html><\/?[a-z][\w-]*(?:\s+[^<>]*)?\/?>|<!--.*?-->|&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/,
    /\[(?<cite>@[^\]\s]+(?:\s*[;,]\s*@[^\]\s]+)*)\]/,
    /\[(?<label>(?:\\.|[^[\]\\])*)\](?:\((?<url>[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)|\{(?<look>(?:#[\da-f]{3,8}|[a-z]+|\+[\w.:#]*)(?:\s+\+[\w.:#]*)*)\})/,
    /\*\*(?<bold>(?=\S)(?:\\.|[^\\])+?(?<=\S))\*\*(?!\*)/,
    /\*(?<italic>(?=[^\s*])(?:\\.|\*\*[^*]+\*\*|[^\\*])+?(?<=\S))\*/,
    /\^(?<sup>[^\s^]+)\^/,
    /~(?<sub>[^\s~]+)~/,
  ]
    .map((part) => part.source)
    .join('|'),
  'gi',
);

/** What is between the braces after words: `crimson`, `+2`, `crimson +2:gray`. */
export function readLook(look: string): { color?: string; signs: string[] } {
  const [first, ...rest] = look.trim().split(/\s+/);
  return first!.startsWith('+') ? { signs: [first!, ...rest] } : { color: first!, signs: rest };
}

export function inline(text: string, context: InlineContext): string {
  let html = '';
  let from = 0;
  for (const match of text.matchAll(token)) {
    const g = match.groups!;
    html += escapeHtml(text.slice(from, match.index));
    from = match.index + match[0].length;
    const inner = (source: string) => inline(source, context);
    if (g.br) html += '<br class="in">'; // Not a line of the source: the preview counts those.
    else if (g.escaped) html += escapeHtml(g.escaped);
    else if (g.code) html += `<code>${escapeHtml(g.code)}</code>`;
    else if (g.math) html += context.math(g.math, false);
    else if (g.html) html += g.html;
    else if (g.cite) {
      html += context.cite(g.cite.split(/\s*[;,]\s*/).map((key) => key.slice(1)));
    } else if (g.url !== undefined) html += `<a href="${escapeHtml(g.url)}" target="_blank" rel="noopener">${inner(g.label!)}</a>`;
    else if (g.look) {
      const { color, signs } = readLook(g.look);
      html += `<span${color ? ` style="color:${color}"` : ''}${(signs.length && context.steps?.()) || ''}>${inner(g.label!)}</span>`;
    }
    else if (g.bold) html += `<b>${inner(g.bold)}</b>`;
    else if (g.italic) html += `<i>${inner(g.italic)}</i>`;
    else if (g.sup) html += `<sup>${inner(g.sup)}</sup>`;
    else if (g.sub) html += `<sub>${inner(g.sub)}</sub>`;
  }
  return html + escapeHtml(text.slice(from));
}

/** Equations in HTML: between the tags, but not in what a browser does not read as text. */
export const mathIn = (html: string, math: InlineContext['math']): string =>
  html.replace(/<(script|style|pre|code|textarea|svg)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]*>|\$\$([\s\S]+?)\$\$|\$((?=\S)(?:\\.|[^$\\<])*?(?<=\S))\$(?!\d)/gi, (all, _, block?: string, tex?: string) => (block ? math(block.trim(), true) : tex ? math(tex, false) : all));

/** `words`: only animated. */
export type MarkKind = 'bold' | 'italic' | 'color' | 'words' | 'sup' | 'sub' | 'math' | 'code' | 'link';

export interface Mark {
  kind: MarkKind;
  from: number;
  to: number;
  /** What is between the signs. */
  inner: [number, number];
  /** Between the braces after it: its color, and its animations. */
  look?: [number, number];
}

/** The marks found in a line, the outer ones first. */
export function marks(text: string, offset = 0): Mark[] {
  const found: Mark[] = [];
  for (const match of text.matchAll(token)) {
    const g = match.groups!;
    const add = (kind: MarkKind, content: string, sign: number, nested = true) => {
      const from = offset + match.index;
      const [start, to] = [from + sign, from + match[0].length];
      found.push({ kind, from, to, inner: [start, start + content.length], ...(g.look ? { look: [to - 1 - g.look.length, to - 1] } : {}) });
      if (nested) found.push(...marks(content, start));
    };
    if (g.code) add('code', g.code, 1, false);
    else if (g.math) add('math', g.math, 1, false);
    else if (g.url !== undefined) add('link', g.label!, 1);
    else if (g.look) add(readLook(g.look).color ? 'color' : 'words', g.label!, 1);
    else if (g.bold) add('bold', g.bold, 2);
    else if (g.italic) add('italic', g.italic, 1);
    else if (g.sup) add('sup', g.sup, 1);
    else if (g.sub) add('sub', g.sub, 1);
  }
  return found;
}
