import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slideAt, type Group } from '../src/core/model.ts';
import { parse } from '../src/core/parse.ts';

const codes = (source: string) => parse(source).issues.map((issue) => [issue.code, issue.line]);
const groups = (source: string) => parse(source).slides[0]!.blocks as Group[];

test('settings, sections and slides', () => {
  const deck = parse('title: My talk\nformat: 4:3\n\n# Intro\n## One\ntext\n## Two {dark}\n\n# Results\n\n## Three\nend');
  assert.equal(deck.title, 'My talk');
  assert.equal(deck.format, '4:3');
  assert.deepEqual(deck.sections, [{ line: 3, title: 'Intro', first: 0 }, { line: 8, title: 'Results', first: 2 }]);
  assert.deepEqual(deck.slides.map((s) => [s.title, s.line, s.end]), [['One', 4, 5], ['Two', 6, 7], ['Three', 10, 11]]);
  assert.equal(deck.slides[1]!.attrs.dark, true);
  assert.deepEqual(deck.issues, []);
});

test('the slide shown follows the cursor', () => {
  const deck = parse('title: T\n\n## One\na\n# Part\n## Two\nb');
  assert.deepEqual([0, 2, 3, 4, 5, 6].map((line) => slideAt(deck, line)), [0, 0, 0, 0, 1, 1]);
  assert.equal(slideAt(parse(''), 0), 0);
});

test('text without a slide makes one', () => {
  const deck = parse('Hello');
  assert.equal(deck.slides.length, 1);
  assert.equal(deck.slides[0]!.title, '');
});

test('comments never show and do not cut a group', () => {
  const [group] = groups('## S\none\n% secret\n  % secret too\ntwo');
  assert.deepEqual(group!.parts, [{ kind: 'text', heading: false, line: 1, end: 4, lines: ['one', 'two'], attrs: {} }]);
  assert.ok(!JSON.stringify(parse('% a secret\n## S {dark}\n$$\nx\n% secret\n$$\nnote: n\n% secret\n- b\n% secret')).includes('secret'));
});

test('a blank line separates groups', () => {
  assert.equal(groups('## S\none\n\n\n\ntwo\n- a\n- b').length, 2);
});

test('attributes', () => {
  const [group] = groups('## S\nsome text {at=50,15.5 w=45% size=L +fade}');
  assert.deepEqual(group!.parts[0], {
    kind: 'text', heading: false, line: 1, end: 1, lines: ['some text'], attrs: { at: [50, 15.5], w: 45, size: 1.25, step: 'fade' },
  });
  assert.deepEqual(groups('## S\n{size=S +}\none\ntwo')[0]!.attrs, { size: 0.8, step: 'none' });
  assert.deepEqual(parse('## S\ntext {w=abc foo}').issues, [
    { code: 'attribute', line: 1, mark: 'w=abc', detail: 'w=abc' },
    { code: 'attribute', line: 1, mark: 'foo', detail: 'foo' },
  ]);
  // Braces stuck to the text belong to the text.
  assert.deepEqual(codes('## S\na [word]{blue}\nand x_{i}'), []);
});

test('columns', () => {
  const deck = parse('## S\nbefore\n||| 1/3\nleft\n\nleft again\n||| 2/3 {size=S}\nright\n|||\nafter');
  const [before, columns, after] = deck.slides[0]!.blocks;
  assert.equal(before!.kind, 'group');
  assert.equal(after!.kind, 'group');
  assert.ok(columns?.kind === 'columns');
  assert.deepEqual(columns.columns.map((c) => [c.groups.length, +c.width.toFixed(2), c.line, c.end]), [[2, 0.33, 2, 5], [1, 0.67, 6, 7]]);
  assert.deepEqual(deck.issues, []);
  assert.deepEqual(codes('## S\n|||\n||| 3/2\na\n||| 60%\nb\n## T\n|||'), [['columns', 1], ['width', 2], ['columns', 7], ['widths', 2]]);
});

test('lists', () => {
  const [group] = groups('## S\nwhere:\n- a {+}\n  more\n  - b\n    - c\n  - d\n- e');
  assert.equal(group!.parts.length, 2);
  const list = group!.parts[1]!;
  assert.ok(list.kind === 'list');
  assert.deepEqual(list.items.map((i) => [i.lines.join('/'), i.depth]), [['a/more', 0], ['b', 1], ['c', 2], ['d', 1], ['e', 0]]);
  assert.equal(list.items[0]!.attrs.step, 'none');
  const ordered = groups('## S\n1. a\n2. b')[0]!.parts[0]!;
  assert.ok(ordered.kind === 'list' && ordered.items.every((i) => i.ordered));
});

test('equations', () => {
  const math = (source: string) => groups('## S\n' + source).flatMap((g) => g.parts).map((p) => (p.kind === 'math' ? [p.tex, p.attrs, p.line, p.end] : p.kind));
  assert.deepEqual(math('$$ a = \\frac{b}{c} $$ {+}'), [['a = \\frac{b}{c}', { step: 'none' }, 1, 1]]);
  assert.deepEqual(math('$$\na\nb\n$$ {size=S}'), [['a\nb', { size: 0.8 }, 1, 4]]);
  // Being typed: the rest of the presentation is not swallowed.
  const deck = parse('## S\n$$ a\n\ntext\n## T');
  assert.deepEqual(deck.issues, [{ code: 'math-open', line: 1, mark: '$$' }]);
  assert.equal(deck.slides.length, 2);
});

test('pictures', () => {
  const part = groups('## S\n![](a.svg) {w=50} ![Alt](b c.png)')[0]!.parts[0]!;
  assert.ok(part.kind === 'pictures');
  assert.deepEqual(part.pictures, [{ src: 'a.svg', alt: '', attrs: { w: 50 } }, { src: 'b c.png', alt: 'Alt', attrs: {} }]);
});

test('speaker notes stay out of the slide', () => {
  const slide = parse('## S\ntext\nnote: say this\nand that\n\nmore').slides[0]!;
  assert.deepEqual(slide.notes, ['say this\nand that']);
  assert.ok(!JSON.stringify(slide.blocks).includes('that'));
  assert.equal(slide.blocks.length, 2);
});

test('HTML blocks are kept as they are', () => {
  const part = groups('## S\n<table>\n  <tr><td>- a</td></tr>\n% secret\n</table>\n\ntext')[0]!.parts[0]!;
  assert.ok(part.kind === 'html');
  assert.equal(part.html, '<table>\n  <tr><td>- a</td></tr>\n</table>');
});

test('Windows line ends and byte order mark', () => {
  const deck = parse('\uFEFF## One\r\ntext\r\n\r\n## Two');
  assert.deepEqual(deck.slides.map((s) => s.title), ['One', 'Two']);
});

test('what is not ready yet is said', () => {
  assert.deepEqual(codes('author: me\n\n## S\n![](film.mp4)\n@ show a\n| a | b |'), [['setting', 0], ['soon', 3], ['soon', 4], ['soon', 5]]);
});
