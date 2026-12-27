import { escapeHtml } from './inline.ts';
import { sizes, type Format } from './model.ts';

/** Written in every generated page, so that TFIY never overwrites a file that is not its own. */
export const signature = '<meta name="generator" content="The Floor Is Yours (TFIY)">';

/** The whole presentation in one page. Only the media stay outside. */
export function page(options: { title: string; format: Format; slides: string[]; css: string; js: string }): string {
  const [width, height] = sizes[options.format];
  // Each slide is in a <template>: unclosed HTML in one of them cannot damage the next ones.
  const slides = options.slides.map((slide) => `<template class="source">${slide}</template>`).join('\n');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
${signature}
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(options.title)}</title>
<style>${options.css.replace(/<\/style/gi, '<\\/style')}
html, body { height: 100%; margin: 0; overflow: hidden; }
#stage { position: absolute; left: 50%; top: 50%; width: ${width}px; height: ${height}px; }
</style>
</head>
<body>
<div id="stage"></div>
${slides}
<script>${options.js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
}
