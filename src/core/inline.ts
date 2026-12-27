// Text inside a line: emphasis, math, links, HTML.

export interface InlineContext {
  math(tex: string, display: boolean): string;
  soon(what: 'citation', mark: string): void;
}

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The first alternative that matches wins, at the leftmost place.
const token = new RegExp(
  [
    /(?<br>\\\\)/,
    /\\(?<escaped>[\\`*$^~{}[\]()#%|<>&!-])/,
    /`(?<code>[^`]+)`/,
    /\$(?<math>(?=\S)(?:\\.|[^$\\])*?(?<=\S))\$(?!\d)/,
    /(?<html><\/?[a-z][\w-]*(?:\s+[^<>]*)?\/?>|<!--.*?-->|&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/,
    /\[(?<cite>@[^\]\s]+(?:\s*[;,]\s*@[^\]\s]+)*)\]/,
    /\[(?<label>(?:\\.|[^[\]\\])*)\](?:\((?<url>[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)|\{(?<color>#[\da-f]{3,8}|[a-z]+)\})/,
    /\*\*(?<bold>(?=\S)(?:\\.|[^\\])+?(?<=\S))\*\*(?!\*)/,
    /\*(?<italic>(?=[^\s*])(?:\\.|\*\*[^*]+\*\*|[^\\*])+?(?<=\S))\*/,
    /\^(?<sup>[^\s^]+)\^/,
    /~(?<sub>[^\s~]+)~/,
  ]
    .map((part) => part.source)
    .join('|'),
  'gi',
);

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
      context.soon('citation', match[0]);
      html += escapeHtml(match[0]);
    } else if (g.url !== undefined) html += `<a href="${escapeHtml(g.url)}" target="_blank" rel="noopener">${inner(g.label!)}</a>`;
    else if (g.color) html += `<span style="color:${g.color}">${inner(g.label!)}</span>`;
    else if (g.bold) html += `<b>${inner(g.bold)}</b>`;
    else if (g.italic) html += `<i>${inner(g.italic)}</i>`;
    else if (g.sup) html += `<sup>${inner(g.sup)}</sup>`;
    else if (g.sub) html += `<sub>${inner(g.sub)}</sub>`;
  }
  return html + escapeHtml(text.slice(from));
}

export type MarkKind = 'bold' | 'italic' | 'color' | 'sup' | 'sub' | 'math' | 'code' | 'link';

export interface Mark {
  kind: MarkKind;
  from: number;
  to: number;
  /** What is between the signs. */
  inner: [number, number];
}

/** The marks found in a line, the outer ones first. */
export function marks(text: string, offset = 0): Mark[] {
  const found: Mark[] = [];
  for (const match of text.matchAll(token)) {
    const g = match.groups!;
    const add = (kind: MarkKind, content: string, sign: number, nested = true) => {
      const from = offset + match.index;
      const start = from + sign;
      found.push({ kind, from, to: from + match[0].length, inner: [start, start + content.length] });
      if (nested) found.push(...marks(content, start));
    };
    if (g.code) add('code', g.code, 1, false);
    else if (g.math) add('math', g.math, 1, false);
    else if (g.url !== undefined) add('link', g.label!, 1);
    else if (g.color) add('color', g.label!, 1);
    else if (g.bold) add('bold', g.bold, 2);
    else if (g.italic) add('italic', g.italic, 1);
    else if (g.sup) add('sup', g.sup, 1);
    else if (g.sub) add('sub', g.sub, 1);
  }
  return found;
}
