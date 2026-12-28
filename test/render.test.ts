import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inline } from '../src/core/inline.ts';
import { page, signature, type Contents } from '../src/core/page.ts';
import { parse } from '../src/core/parse.ts';
import type { FindMedia } from '../src/core/html.ts';
import { render } from '../src/core/render.ts';
import { fontsIn } from '../src/core/fonts.ts';
import { ownThemes, readTheme, writeTheme } from '../src/core/themes.ts';

const context = { math: (tex: string) => `[${tex}]`, cite: (keys: string[]) => `(${keys.join()})` };
const line = (text: string) => inline(text, context);
const find: FindMedia = (name) => (name === 'none.svg' ? { issue: 'file-missing' } : { url: 'media/' + name, ratio: 2 });
const draw = (source: string) => render(parse(source), find);

test('emphasis', () => {
  assert.equal(line('**a** and *b*, ***c***'), '<b>a</b> and <i>b</i>, <b><i>c</i></b>');
  assert.equal(line('*a **b** c*'), '<i>a <b>b</b> c</i>');
  assert.equal(line('2 * 3 * 4 and 5*x'), '2 * 3 * 4 and 5*x');
  assert.equal(line('10^-3^ m, H~2~O, ~10 to ~20'), '10<sup>-3</sup> m, H<sub>2</sub>O, ~10 to ~20');
  assert.equal(line('`a*b*c` \\*no\\* one\\\\two'), '<code>a*b*c</code> *no* one<br class="in">two');
});

test('math inside the text', () => {
  assert.equal(line('density $n_i$, $\\eta$'), 'density [n_i], [\\eta]');
  assert.equal(line('from $5 to $10'), 'from $5 to $10');
  assert.equal(line('$a*b*c$ *d*'), '[a*b*c] <i>d</i>');
});

test('links and colours', () => {
  assert.equal(line('[a *b*](https://x.org/?a=1&b=2)'), '<a href="https://x.org/?a=1&amp;b=2" target="_blank" rel="noopener">a <i>b</i></a>');
  assert.equal(line('[a]{blue} [b]{#f00} [c] [d]{w=3}'), '<span style="color:blue">a</span> <span style="color:#f00">b</span> [c] [d]{w=3}');
});

test('HTML goes through, comparisons do not', () => {
  assert.equal(line('<b>a</b> &eta; <br>'), '<b>a</b> &eta; <br>');
  assert.equal(line('p < 0.05 & a<b'), 'p &lt; 0.05 &amp; a&lt;b');
});

test('a slide', () => {
  const { slides, issues } = draw('## Title {theme=black}\none\ntwo\n\n||| 40%\n- a {+}\n  - b\n- c\n---\n![](f.svg) {w=90}');
  assert.deepEqual(issues, []);
  assert.equal(
    slides[0],
    '<section class="slide" style="--paper:#000000;--wrong:#ff9b7a;--ink:#f2f4f8;--title:#f2f4f8;--accent:#7db3ff" data-line="0"><h2 data-line="0">Title</h2><div class="body across">' +
      '<div class="cell" style="flex-grow:60" data-cell="0"><div class="group" data-line="1"><p data-line="1">one<br>two</p></div></div>' +
      '<div class="cell down" style="flex-grow:40" data-cell="1"><div class="cell" style="flex-grow:50" data-cell="1.0"><div class="group" data-line="5">' +
      '<ul><li class="step" data-steps="1.0:appear" data-line="5">a<ul><li data-line="6">b</li></ul></li><li data-line="7">c</li></ul></div></div>' +
      '<div class="cell" style="flex-grow:50" data-cell="1.1"><div class="group" data-line="9">' +
      '<div class="pictures"><img data-line="9" data-pic="0" data-w="90" data-fixed data-ratio="2" src="media/f.svg" alt=""></div></div></div></div></div><i class="number" style="font-size:20px" data-line="-1" data-setting="numbers" data-room="1">1</i></section>',
  );
});

test('themes and fonts', () => {
  const themes = new Map([...ownThemes, ['mine', readTheme('% x\n# Title slides\ntitle-font: script\nvertical: bottom\n# Normal slides\ntext: red\ntext-align: center\ntext-size: 9999\nmargin: -3\nbullets: dash\nfoo: bar\naccent: nothing')]]);
  const deck = parse('theme: mine\n\n## A {cover}\n## B\na {font=mono}\n## C {bg=black}\n## D {theme=light bg=black}\n## E {theme=white}\n## F {cover theme=dark bg=beige}', themes);
  const { slides } = render(deck, find);
  const style = (k: number) => /^<section class="[^"]*"(?: style="([^"]*)")?/.exec(slides[k]!)![1];
  assert.equal(style(0), "--title-font:'Caveat Variable',cursive;--vertical:safe end;--above:1;--below:0");
  assert.equal(style(1), "--ink:#ff0000;--size:80px;--align:center;--place:center;--list:center;--bullet:'–\\2002';--margin:0px");
  assert.match(slides[1]!, /<p style="font-family:'JetBrains Mono Variable',ui-monospace, monospace"/);
  assert.match(style(2)!, /^--paper:black.*--ink:#f2f4f8;.*--size:80px.*;background:black$/);
  assert.match(style(3)!, /--ink:#f2f4f8/);
  assert.equal(style(4), undefined);
  assert.match(style(5)!, /;background:beige$/);
  assert.doesNotMatch(style(5)!, /--title-shadow|--ink/);
  assert.deepEqual(readTheme(writeTheme(themes.get('mine')!)), themes.get('mine'));
  assert.deepEqual(fontsIn(slides.join('')), ['mono', 'poster', 'script']);
});

test('each theme has its recurring elements', () => {
  const { slides, issues } = draw('## {recurring}\nDay\n\n## {recurring theme=dark}\nNight\n\n## A\n\n## B {theme=dark}\n\n## C {theme=light without=Night}');
  const behind = slides.map((html) => /<div class="recurring">.*?<p>(\w+)<\/p><\/div><\/div>/.exec(html)?.[1]);
  assert.deepEqual([behind.slice(2), issues], [['Day', 'Night', undefined], []]);
});

test('recurring elements are behind every slide', () => {
  const { slides, issues } = draw('## {recurring}\n![Lab](a.svg) {at=90,2 w=8 +}\n\nFoot\n\n## A\n\n## B {without=Lab}\n\n## C {without}\n\n![](none.svg)');
  assert.deepEqual(slides.map((slide) => slide.match(/class="group[^"]*"/g)?.length ?? 0), [2, 2, 1, 1]);
  assert.match(slides[1]!, /^<section class="slide" data-line="5"><div class="recurring"><div class="group away"><div class="pictures away"><img class="free step" style="left:90%;top:2%" data-pic="0".*<\/div><h2/);
  assert.match(slides[2]!, /<div class="recurring"><div class="group free" style="left:5%;top:5%"><p>Foot<\/p><\/div><\/div>/);
  assert.deepEqual(issues.map((issue) => [issue.code, issue.line]), [['file-missing', 11]]);
});

test('how containers place their content', () => {
  const { slides, issues } = draw('## T {bottom right spacing=5 margin=0}\n||| first fit {top}\na\n||| {spread margin=30,10}\nb\n\n## C {cover left bottom}');
  assert.deepEqual(issues, []);
  const [, title, body, cells] = /^<section class="slide"([^>]*)>.*?<div class="body across"([^>]*)>(.*?)<\/div><i/.exec(slides[0]!)!;
  assert.equal(title, ' data-line="0"');
  // The title stays where it is.
  assert.equal(body, ' style="--stack:safe end;text-align:right;--side:end;--place:end;--list:end;gap:5px;margin:0 calc(0px - var(--margin)) calc(0px - var(--margin) * 0.6875)"');
  assert.ok(cells!.startsWith('<div class="cell fit" style="--stack:start" data-cell="0"><div class="group"'));
  assert.ok(cells!.includes('<div class="padded" style="flex-grow:100"><div class="cell" style="padding:10px 30px;--stack:space-between" data-cell="1"><div class="group"'));
  // On the title page, all of it follows.
  assert.match(slides[1]!, /^<section class="slide kind-cover" style="--title-align:left;--align:left;--place:start;--list:stretch;--vertical:safe end;--above:1;--below:0"/);
  assert.match(slides[1]!, /<div class="body">/);
});

test('problems have their line', () => {
  const { slides, issues } = draw('## S\n![](none.svg)\nok\nbad $\\frac{a$ math\n$$ \\nope $$\nsee [@key]');
  assert.deepEqual(issues.map((i) => [i.code, i.line, i.mark]), [
    ['file-missing', 1, 'none.svg'], ['math', 3, '\\frac{a'], ['math', 4, undefined], ['citation', 5, 'key'],
  ]);
  assert.ok(slides[0]!.includes('none.svg'));
});

test('the page holds everything', () => {
  const deck = parse('title: A & *B*\n\n# Part\n## One\n<div>\n\nnote: **Say**\n- this\n  - and that\n## Hidden {hide}\n## Two');
  const html = page(deck, find, { name: 'x', language: 'en', words: { next: '</script>' }, css: 'p{}', font: (name) => `/*${name}*/`, js: 'a="</script>"', read: () => '', bib: new Map() });
  assert.ok(html.slice(0, 1000).includes(signature));
  assert.ok(html.includes('<title>A &amp; B</title>'));
  // Unclosed HTML and words that look like the end of a script stay inside the data.
  assert.equal(html.match(/<\/script>/g)!.length, 2);
  const { slides, words } = JSON.parse(/<script type="application\/json" id="talk">(.*)<\/script>/.exec(html)![1]!) as Contents;
  assert.deepEqual(slides.map(({ section, transition }) => [section, transition]), [['Part', 'none'], ['Part', 'none']]);
  assert.match(slides[0]!.notes, /^<div class="group"[^>]*><p[^>]*><b>Say<\/b><\/p><ul><li[^>]*>this<ul><li[^>]*>and that<\/li><\/ul><\/li><\/ul><\/div>$/);
  assert.equal(words.next, '</script>');
});

test('videos and backgrounds', () => {
  const [film, behind, black, text] = draw('## A\n![](a.mp4) {w=50 loop muted from=2}\n\n![](b.mp4) {paused}\n## B {bg="c d.mp4" notitle}\n## C {bg=black}\n## D {bg=e.png}').slides;
  assert.match(film!, /<video data-line="1" data-pic="0" data-w="50" data-fixed data-ratio="2" src="media\/a.mp4" data-video playsinline preload="auto" loop muted data-from="2"><\/video>/);
  assert.match(film!, /<video class="step" data-steps="1.0:play" [^>]*><\/video>/);
  assert.match(behind!, /><video class="behind" src="media\/c d.mp4"[^>]* loop muted><\/video><div class="body">/);
  assert.match(black!, /--ink:#f2f4f8;.*background:black" data-line="5"><h2/);
  assert.match(text!, /<img class="behind" src="media\/e.png" alt="">/);
});

test('the number of each slide', () => {
  const numbers = (source: string) => draw(source).slides.map((slide) => /<i class="number.*>(.*)<\/i>/.exec(slide)?.[1]);
  assert.deepEqual(numbers('## A\n## B {hide}\n## C'), ['1', undefined, '2']);
  assert.deepEqual(numbers('numbers: off\n## A'), [undefined]);
  assert.deepEqual(numbers('numbers: x/N\n## A {cover}\n# P\n## B {section}\n## C'), [undefined, undefined, '3/3']);
  assert.deepEqual(numbers('numbers: Page x of N, box\n## A'), ['Page 1 of 1, box']);
  const [placed] = draw(`numbers: x/N {at=5,90 size=L font=mono color=red}\n${'## A\n'.repeat(12)}`).slides;
  assert.ok(placed!.endsWith('<i class="number free" style="left:5%;top:90%;font-size:25px;font-family:\'JetBrains Mono Variable\',ui-monospace, monospace;color:red;opacity:1" data-line="0" data-setting="numbers" data-room="12/12">1/12</i></section>'), placed);
});

test('a bar says how far the talk is', () => {
  const bars = (source: string) => draw(source).slides.map((slide) => /<i class="progress" style="(.*?)"/.exec(slide)?.[1]);
  assert.deepEqual(bars('## A'), [undefined]);
  assert.deepEqual(bars('progress: on\n## A {cover}\n## B\n## C {hide}\n## D'), [undefined, 'width:66.67%', undefined, 'width:100%']);
  assert.deepEqual(bars('progress: on {color=red thick=6}\n## A'), ['width:100%;height:6px;background:red']);
});

test('what is placed by hand leaves no room behind it', () => {
  const classes = (source: string) => [...draw(source).slides[0]!.matchAll(/class="((?:group|pictures)[^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(classes('## A\n![](a.svg) {at=1,2}'), ['group away', 'pictures away']);
  assert.deepEqual(classes('## A\n![](a.svg) {at=1,2} ![](b.svg)'), ['group', 'pictures']);
  assert.deepEqual(classes('## A\n{at=1,2}\ntext\n![](a.svg)'), ['group free', 'pictures']);
});

test('equations in HTML', () => {
  const html = (source: string) => render(parse(`## A\n\n${source}`), find).slides[0]!;
  assert.match(html('<div title="$a$">\nis $\\beta$, $$x$$\n</div>'), /<div title="\$a\$">\nis <span class="katex">.*<span class="katex-display">/s);
  assert.ok(!html('<pre>\necho $a $b$\n</pre>').includes('katex'));
  assert.ok(!html('<p>$5 and $6</p>').includes('katex'));
});

test('lines to draw', () => {
  const lines = (source: string) => [...draw(source).slides[0]!.matchAll(/<div class="group[^>]*><div class="rule[^>]*>/g)].map(([html]) => html.replace(/ data-line="\d+"/g, ''));
  assert.deepEqual(lines('## A\n___\n\n|'), ['<div class="group"><div class="rule">', '<div class="group"><div class="rule upright">']);
  assert.match(draw('## A\nText {color=teal}').slides[0]!, /<p style="color:teal" data-line="1">/);
  assert.deepEqual(lines('## A\n___ {w=40 color=teal thick=4 +}'), ['<div class="group"><div class="rule step" style="color:teal;--thick:4px;width:40%" data-steps="1.0:appear">']);
  assert.deepEqual(lines('## A\n| {at=50,20 h=60}'), ['<div class="group away"><div class="rule upright free" style="height:60%;left:50%;top:20%">']);
  // Placed by hand, it has a length.
  assert.deepEqual(lines('## A\n{at=5,5}\n___'), ['<div class="group away"><div class="rule free" style="left:5%;top:5%;width:50%">']);
  const [, slide] = render(parse('## {recurring}\n___\n\n## A'), find).slides;
  assert.match(slide!, /<div class="recurring"><div class="group away"><div class="rule free" style="left:5%;top:16%;width:50%">/);
});
