import type { Bibliography } from './bib.ts';
import { escapeHtml, plain } from './inline.ts';
import { fontsIn, type FontName } from './fonts.ts';
import { isProjected, picturesOf, sectionAt, sizes, type Deck, type Transition } from './model.ts';
import { render, renderNotes } from './render.ts';
import type { FindMedia } from './html.ts';

/** Written in every generated page, so that TFIY never overwrites a file that is not its own. */
export const signature = '<meta name="generator" content="The Floor Is Yours (TFIY)">';

export interface PageOptions {
  /** When the presentation has no title. */
  name: string;
  language: string;
  words: Record<string, string>;
  css: string;
  /** The stylesheet of a font. */
  font(name: FontName): string;
  js: string;
  bib: Bibliography;
  /** The content of a file named in the text. */
  read(name: string): string;
}

/** What the script of the page finds in it. */
export interface Contents {
  slides: Source[];
  /** The pictures with layers, by their address. */
  files: Record<string, string>;
  words: Record<string, string>;
}
export interface Source {
  html: string;
  section: string;
  notes: string;
  transition: Transition;
}

/** The whole presentation in one page. Only the media stay outside. */
export function page(deck: Deck, find: FindMedia, { name, language, words, css, font, js, read, bib }: PageOptions): string {
  const slides = render(deck, find, bib).slides.flatMap((html, k): Source[] => {
    const slide = deck.slides[k]!;
    if (!isProjected(slide)) return [];
    const section = plain(deck.sections[sectionAt(deck, slide.line)]?.title ?? '');
    const { transition = deck.transition } = slide.attrs;
    const notes = slide.notes.length ? renderNotes(slide, find, bib) : '';
    return [{ html, section, notes, transition }];
  });
  // The page cannot read the files next to it, and the layers of a picture have to be reached.
  const files: Record<string, string> = {};
  for (const { src, steps } of deck.slides.filter(isProjected).flatMap(picturesOf)) {
    const { url } = find(src);
    if (steps && url) files[url] = read(src);
  }
  // As data: HTML that is not closed in a slide cannot damage the rest of the page.
  const data = JSON.stringify({ slides, files, words } satisfies Contents).replace(/</g, '\\u003c');
  const styles = [css, ...fontsIn(slides.map(({ html, notes }) => html + notes).join('')).map(font)].join('\n');
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
${signature}
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(plain(deck.title) || name)}</title>
<style>${styles.replace(/<\/style/gi, '<\\/style')}</style>
</head>
<body data-size="${sizes[deck.format].join('x')}">
<script type="application/json" id="talk">${data}</script>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
}
