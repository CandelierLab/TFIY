import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inline } from '../src/core/inline.ts';
import { page, signature } from '../src/core/page.ts';
import { parse } from '../src/core/parse.ts';
import { render, type FindMedia } from '../src/core/render.ts';

const context = { math: (tex: string) => `[${tex}]`, soon: () => {} };
const line = (text: string) => inline(text, context);
const find: FindMedia = (name) => (name === 'none.svg' ? { issue: 'file-missing' } : { url: 'media/' + name, ratio: 2 });
const draw = (source: string) => render(parse(source), find);

test('emphasis', () => {
  assert.equal(line('**a** and *b*, ***c***'), '<b>a</b> and <i>b</i>, <b><i>c</i></b>');
  assert.equal(line('*a **b** c*'), '<i>a <b>b</b> c</i>');
  assert.equal(line('2 * 3 * 4 and 5*x'), '2 * 3 * 4 and 5*x');
  assert.equal(line('10^-3^ m, H~2~O, ~10 to ~20'), '10<sup>-3</sup> m, H<sub>2</sub>O, ~10 to ~20');
  assert.equal(line('`a*b*c` \\*no\\* one\\\\two'), '<code>a*b*c</code> *no* one<br>two');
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
  const { slides, issues } = draw('## Title {dark}\none\ntwo\n\n||| 1/2\n- a {+}\n  - b\n- c\n||| 1/2\n![](f.svg) {w=90}');
  assert.deepEqual(issues, []);
  assert.equal(
    slides[0],
    '<section class="slide dark" data-line="0"><h2 data-line="0">Title</h2><div class="body">' +
      '<div class="group" data-line="1"><p data-line="1">one<br>two</p></div>' +
      '<div class="columns"><div class="column" style="--share:0.5" data-line="4"><div class="group" data-line="5">' +
      '<ul><li class="step none" data-line="5">a<ul><li data-line="6">b</li></ul></li><li data-line="7">c</li></ul></div></div>' +
      '<div class="column" style="--share:0.5" data-line="8"><div class="group" data-line="9">' +
      '<div class="pictures"><img data-line="9" data-w="90" data-fixed data-ratio="2" src="media/f.svg" alt=""></div></div></div></div></div></section>',
  );
});

test('problems have their line', () => {
  const { slides, issues } = draw('## S\n![](none.svg)\nok\nbad $\\frac{a$ math\n$$ \\nope $$\nsee [@key]');
  assert.deepEqual(issues.map((i) => [i.code, i.line, i.mark]), [
    ['file-missing', 1, 'none.svg'], ['math', 3, '\\frac{a'], ['math', 4, undefined], ['soon', 5, '[@key]'],
  ]);
  assert.ok(slides[0]!.includes('none.svg'));
});

test('the page holds everything', () => {
  const html = page({ title: 'A & B', format: '16:9', slides: ['<section>1</div></section>', '<section>2</section>'], css: 'p{}', js: 'a="</script>"' });
  assert.ok(html.slice(0, 1000).includes(signature));
  assert.ok(html.includes('<title>A &amp; B</title>'));
  assert.equal(html.match(/<template class="source">/g)!.length, 2);
  assert.equal(html.match(/<\/script>/g)!.length, 1);
});
