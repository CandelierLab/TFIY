import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeSign } from '../src/core/clicks.ts';
import { groupsOf, leavesOf, numberOf, recurringOf, slideAt, type Cell, type Group, type LayerStep } from '../src/core/model.ts';
import { parse } from '../src/core/parse.ts';
import { languageFor } from '../src/i18n.ts';

const codes = (source: string) => parse(source).issues.map((issue) => [issue.code, issue.line]);
/** The animations in short: when, and how it is written without a number. */
function brief<T>(one: T): T {
  if (typeof one !== 'object' || !one) return one;
  if ('click' in one) {
    const step = one as unknown as LayerStep;
    const said = `${step.click}.${step.rank} ${writeSign(step, false)}`;
    return (step.does === 'layers' ? [said, step.line, step.show, step.hide] : said) as T;
  }
  return (Array.isArray(one) ? one.map(brief) : Object.fromEntries(Object.entries(one).map(([key, value]) => [key, brief(value)]))) as T;
}
const groups = (source: string): Group[] => brief(groupsOf(parse(source).slides[0]!));
/** `|(a, -(b:40, c))`: the containers, what they hold, and their sizes when they are not equal. */
function shape(cell: Cell, equal = 1): string {
  const size = Math.abs(cell.share - equal) < 0.004 ? '' : `:${Math.round(cell.share * 100)}`;
  if (cell.split) return `${cell.split === 'across' ? '|' : '-'}(${cell.cells.map((one) => shape(one, 1 / cell.cells.length)).join(', ')})${size}`;
  return cell.groups.map((group) => group.parts.map((part) => (part.kind === 'text' ? part.lines.join(' ') : part.kind)).join(' ')).join('+') + size;
}
const cellIn = (source: string) => shape(parse(source).slides[0]!.cell);

test('settings, sections and slides', () => {
  const deck = parse('title: My talk\nformat: 4:3\n\n# Intro\n## One\ntext\n## Two {theme=dark}\n\n# Results\n\n## Three\nend');
  assert.equal(deck.title, 'My talk');
  assert.equal(deck.format, '4:3');
  assert.deepEqual(deck.sections, [{ line: 3, title: 'Intro', attrs: {}, first: 0 }, { line: 8, title: 'Results', attrs: {}, first: 2 }]);
  assert.deepEqual(deck.slides.map((s) => [s.title, s.line, s.end]), [['One', 4, 5], ['Two', 6, 7], ['Three', 10, 11]]);
  assert.equal(deck.slides[1]!.attrs.theme, 'dark');
  assert.deepEqual(deck.issues, []);
});

test('the slide shown follows the cursor', () => {
  const deck = parse('title: T\n\n## One\na\n# Part\n## Two\nb');
  assert.deepEqual([0, 2, 3, 4, 5, 6].map((line) => slideAt(deck, line)), [0, 0, 0, 1, 1, 1]);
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
  assert.ok(!JSON.stringify(parse('% a secret\n## S {hide}\n$$\nx\n% secret\n$$\nnote: n\n% secret\n- b\n% secret')).includes('secret'));
});

test('a blank line separates groups', () => {
  assert.equal(groups('## S\none\n\n\n\ntwo\n- a\n- b').length, 2);
});

test('attributes', () => {
  const [group] = groups('## S\nsome text {at=50,15.5 w=45% size=L +fade}');
  assert.deepEqual(group!.parts[0], {
    kind: 'text', heading: false, line: 1, end: 1, lines: ['some text'], attrs: { at: [50, 15.5], w: 45, size: 1.25, steps: ['1.0 +fade'] },
  });
  assert.deepEqual(groups('## S\n{size=S +}\none\ntwo')[0]!.attrs, { size: 0.8, steps: ['1.0 +'] });
  assert.deepEqual(parse('## S\ntext {w=abc foo}').issues, [
    { code: 'attribute', line: 1, mark: 'w=abc', detail: 'w=abc' },
    { code: 'attribute', line: 1, mark: 'foo', detail: 'foo' },
  ]);
  // Braces stuck to the text belong to the text.
  assert.deepEqual(codes('## S\na [word]{blue}\nand x_{i}'), []);
});

test('containers', () => {
  assert.equal(cellIn('## S\na\n\nb'), 'a+b');
  assert.equal(cellIn('## S\na\n\nb\n\n|||\n\nc'), '|(a+b, c)');
  assert.equal(cellIn('## S\na\n|||\nb\n|||\nc'), '|(a, b, c)');
  assert.equal(cellIn('## S\n|||'), '|(, )');
  assert.equal(cellIn('a\n||| 40%\nb'), '|(a:60, b:40)');
  assert.equal(cellIn('## S\na\n||| 1/4\nb\n|||\nc'), '|(a:38, b:25, c:38)');
  // The longest sign splits first, and the bars before the dashes.
  assert.equal(cellIn('## S\na\n|||\nb\n---\nc'), '|(a, -(b, c))');
  assert.equal(cellIn('## S\na\n---\nb\n||\nc\n---\nd'), '-(a, |(b, c), d)');
  assert.equal(cellIn('## S\na\n---\nb\n||||\nc'), '|(-(a, b), c)');
  assert.equal(cellIn('## S\na\n|||\nb\n---\nc\n||\nd\n--\ne'), '|(a, -(b, |(c, -(d, e))))');
});

test('a sign in front of the first container, or after the last one, can be written too', () => {
  assert.equal(cellIn('## S\n||| 1/3\n\na\n\n||| 2/3\n\nb\n|||\n\nnote: n'), '|(a:33, b:67)');
  assert.equal(cellIn('## S\n||| 1/2\n||| 1/2'), '|(, )');
  assert.deepEqual(codes('## S\n||| 1/3\na\n||| 2/3\nb\n|||'), []);
  assert.equal(cellIn('## S\n||| 100%\na'), 'a');
  assert.deepEqual(codes('## S\ntop\n||| 1/2\na\n||| 1/2\nb\n||| 3/2\nc\n||| wide\nd'), [['width', 6], ['width', 8], ['widths', 2]]);
});

test('where containers start and end', () => {
  const lines = (source: string) => leavesOf(parse(source).slides[0]!.cell).map((cell) => [cell.sign, cell.line, cell.end]);
  assert.deepEqual(lines('## S\na\n|||\nb\n\n---\n\nc\n\n## T'), [[undefined, 1, 1], [undefined, 3, 4], [5, 6, 8]]);
  assert.deepEqual(lines('## S\n||| 1/2\na\n||| 1/2\n\n|||\n\n## T'), [[1, 2, 2], [3, 4, 4]]);
  assert.deepEqual(lines('a\n---\nb'), [[undefined, 0, 0], [1, 2, 2]]);
});

test('how containers place their content', () => {
  const cells = (source: string) => leavesOf(parse(source).slides[0]!.cell).map(({ attrs, fit, share, groups }) => [groups.length, fit ? 'fit' : Math.round(share * 100), attrs]);
  assert.deepEqual(parse('## S {middle right spacing=0 margin=60,20 bg=black}\na').slides[0]!.cell.attrs, { vertical: 'middle', horizontal: 'right', spacing: 0, margin: [60, 20], bg: 'black' });
  assert.deepEqual(cells('## S {top}\n||| first {bottom}\na\n||| 40% {margin=10}\nb'), [[1, 60, { vertical: 'bottom' }], [1, 40, { margin: [10, 10] }]]);
  assert.deepEqual(cells('--- first fit\na\n---\nb\n--- 1/3\nc'), [[1, 'fit', {}], [1, 67, {}], [1, 33, {}]]);
  assert.deepEqual(cells('||| {left}\na\n|||\nb'), [[0, 33, {}], [1, 33, { horizontal: 'left' }], [1, 33, {}]]);
  // Alone, it is the whole slide.
  assert.deepEqual(parse('## S {bottom}\n||| first {spread}\na').slides[0]!.cell.attrs, { vertical: 'bottom' });
  // A part that is split again, and its own first part.
  const [left, right] = parse('||| first {spacing=5}\n-- first {top}\na\n--\nb\n|||\nc').slides[0]!.cell.cells;
  assert.deepEqual([left!.split, left!.attrs, left!.cells.map((one) => one.attrs), right!.groups.length], ['down', { spacing: 5 }, [{ vertical: 'top' }, {}], 1]);
  assert.deepEqual(codes('## S\na\n||| first {top}\nb\n--- {w=40 middle spacing=x}\nc'), [['attribute', 4], ['attribute', 4], ['first', 2]]);
  assert.deepEqual(codes('## S\na {middle}\n\n- b {center}'), [['attribute', 1], ['attribute', 3]]);
});

test('what looks like a sign, but is not', () => {
  assert.equal(cellIn('## S\n|| 3 |\n| | 4 |'), 'table');
  assert.equal(cellIn('## S\n-- a thought --'), '-- a thought --');
  assert.equal(cellIn('## S\n- one\n- two'), 'list');
  assert.equal(cellIn('## S\n| a |\n|---|\n| b |'), 'table');
});

test('lists', () => {
  const [group] = groups('## S\nwhere:\n- a {+}\n  more\n  - b\n    - c\n  - d\n- e');
  assert.equal(group!.parts.length, 2);
  const list = group!.parts[1]!;
  assert.ok(list.kind === 'list');
  assert.deepEqual(list.items.map((i) => [i.lines.join('/'), i.depth]), [['a/more', 0], ['b', 1], ['c', 2], ['d', 1], ['e', 0]]);
  assert.deepEqual(list.items[0]!.attrs, { steps: ['1.0 +'] });
  const ordered = groups('## S\n1. a\n2. b')[0]!.parts[0]!;
  assert.ok(ordered.kind === 'list' && ordered.items.every((i) => i.ordered));
});

test('equations', () => {
  const math = (source: string) => groups('## S\n' + source).flatMap((g) => g.parts).map((p) => (p.kind === 'math' ? [p.tex, p.attrs, p.line, p.end] : p.kind));
  assert.deepEqual(math('$$ a = \\frac{b}{c} $$ {+}'), [['a = \\frac{b}{c}', { steps: ['1.0 +'] }, 1, 1]]);
  assert.deepEqual(math('$$\na\nb\n$$ {size=S}'), [['a\nb', { size: 0.8 }, 1, 4]]);
  // Being typed: the rest of the presentation is not swallowed.
  const deck = parse('## S\n$$ a\n\ntext\n## T');
  assert.deepEqual(deck.issues, [{ code: 'math-open', line: 1, mark: '$$' }]);
  assert.equal(deck.slides.length, 2);
});

test('parentheses in the name of a file', () => {
  const [part] = groups('## A\n![](a (1).png) {w=50} ![](b(2)(3).svg) ![](c(d.svg)')[0]!.parts;
  assert.ok(part?.kind === 'pictures');
  assert.deepEqual(part.pictures.map(({ src, attrs }) => [src, attrs]), [['a (1).png', { w: 50 }], ['b(2)(3).svg', {}], ['c(d.svg', {}]]);
});

test('a picture in a text is reported', () => {
  const issues = (line: string) => parse(`## A\n${line}`).issues.map(({ code, mark }) => [code, mark]);
  assert.deepEqual(issues('See ![](a.svg) here'), [['picture', '![](a.svg)']]);
  assert.deepEqual(issues('- ![](a.svg)'), [['picture', '![](a.svg)']]);
  assert.deepEqual(issues('Write `![](a.svg)`, or [a](b)!'), []);
});

test('pictures', () => {
  const part = groups('## S\n![](a.svg) {w=50} ![Alt](b c.png)')[0]!.parts[0]!;
  assert.ok(part.kind === 'pictures');
  assert.deepEqual(part.pictures, [{ src: 'a.svg', alt: '', video: false, attrs: { w: 50 } }, { src: 'b c.png', alt: 'Alt', video: false, attrs: {} }]);
});

test('videos', () => {
  const part = groups('## S\n![](My film.mp4) {w=50 loop muted from=1:05 to=70.5 speed=2 +} ![](b.webm) {paused}')[0]!.parts[0]!;
  assert.ok(part.kind === 'pictures');
  assert.deepEqual(part.pictures.map(({ video, attrs }) => [video, attrs]), [
    [true, { w: 50, steps: ['1.0 +'], video: { loop: true, muted: true, from: 65, to: 70.5, speed: 2 } }],
    [true, { video: { paused: true }, steps: ['2.0 paused'] }],
  ]);
  assert.deepEqual(codes('## S\n![](a.mp4) {from=x}'), [['attribute', 1]]);
});

test('layers of a figure, one click per line', () => {
  const [part] = groups('## S\n![](a.svg) ![](b.svg) {w=50}\n@ show Layer 1, b\n@ hide Layer 1, show c, d\ntext')[0]!.parts;
  assert.ok(part?.kind === 'pictures');
  assert.deepEqual([part.line, part.end, part.pictures[0]!.steps, part.pictures[1]!.steps], [1, 3, undefined, [
    ['1.0 @', 2, ['Layer 1', 'b'], []],
    ['2.0 @', 3, ['c', 'd'], ['Layer 1']],
  ]]);
  assert.deepEqual(codes('## S\n![](a.png)\n@ show a\n\n@ show b'), [['layers', 2], ['layers', 4]]);
});

test('a background: a color, a picture or a video', () => {
  const deck = parse('# P {theme=light}\n## A {bg="My film.mp4" notitle}\n## B {bg=#123}\n## C {bg=beige theme=dark}\n## D {bg=beige}\n## E {bg=black}\n# N {theme=dark}\n## F {bg=black}\n## G {bg=white}');
  assert.deepEqual(deck.slides[0]!.attrs, { bg: 'My film.mp4', notitle: true });
  assert.deepEqual(deck.slides.map((slide) => slide.theme), ['light', 'light', 'dark', 'light', 'light', 'dark', 'dark']);
  assert.deepEqual(deck.issues, []);
  assert.deepEqual(codes('## A {bg=blak}\n## B {bg}'), [['background', 0], ['attribute', 1]]);
});

test('speaker notes stay out of the slide', () => {
  const slide = parse('## S\ntext\nnote: say this\nand that\n\nmore').slides[0]!;
  assert.deepEqual(slide.notes, [{ line: 2, end: 3, text: 'say this\nand that' }]);
  assert.ok(!JSON.stringify(slide.cell).includes('that'));
  assert.equal(slide.cell.groups.length, 2);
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

test('what is not understood is said', () => {
  assert.deepEqual(codes('authors: me\n\n## S\n@ show a'), [['layers', 3]]);
});

test('hidden slides, slide numbers and settings as written', () => {
  const deck = parse('title: T\nnumbers: off\n\n## One {hide theme=dark}');
  assert.deepEqual([deck.slides[0]!.attrs, deck.numbers, deck.settings, deck.issues], [{ hide: true, theme: 'dark' }, { name: 'numbers', value: 'off', attrs: {}, line: 1 }, { title: 'T', numbers: 'off' }, []]);
  assert.deepEqual(codes('numbers: maybe'), [['numbers', 0]]);
  assert.deepEqual(codes('numbers: x/N {w=3 at=1,2 +}\nprogress: 1 {at=1,2 thick=3}'), [['attribute', 0], ['attribute', 0], ['progress', 1], ['attribute', 1]]);
  const { numbers, progress } = parse('numbers: {size=2}\nprogress: on {thick=3}');
  assert.deepEqual([numbers, progress], [{ name: 'numbers', value: 'on', attrs: { size: 2 }, line: 0 }, { name: 'progress', value: 'on', attrs: { thick: 3 }, line: 1 }]);
});

test('a theme for the presentation, a section, a slide', () => {
  const deck = parse('theme: light\n\n## A\n# P {theme=dark}\n## B\n## C {theme=black}\n# Q\n## D');
  assert.deepEqual([deck.slides.map((slide) => slide.theme), deck.sections.map((one) => one.title), deck.issues], [['light', 'dark', 'black', 'light'], ['P', 'Q'], []]);
  assert.equal(parse('## A').slides[0]!.theme, 'white');
  assert.deepEqual(codes('theme: pink\n\n# P {theme=pink}\n## A {theme}'), [['theme', 0], ['theme', 2], ['attribute', 3]]);
});

test('recurring elements and their names', () => {
  const deck = parse('title: T\n\n## {recurring}\n![](lab/logo.png) {at=90,4 w=8}\n\n{at=5,94 name="The foot" size=S}\nTalk, 2026\n\n- **a** b\n\n# P\n\n## One {without=logo,Other}\n\n## Two {without}');
  assert.deepEqual(recurringOf(deck).map((one) => one.name), ['logo', 'The foot', 'a b']);
  assert.deepEqual(deck.slides.map((slide) => slide.attrs.without), [undefined, ['logo', 'Other'], true]);
  // The slide that holds them is not one of the presentation.
  assert.deepEqual([0, 3, 5, 10, 12, 14].map((line) => slideAt(deck, line)), [1, 0, 0, 1, 1, 2]);
  assert.deepEqual([numberOf(deck, 1), numberOf(deck, 2), deck.issues.map((issue) => [issue.code, issue.line, issue.mark])], [1, 2, [['without', 12, 'Other']]]);
});

test('fonts', () => {
  assert.deepEqual(groups('## S\na {font=mono}')[0]!.parts[0], { kind: 'text', heading: false, line: 1, end: 1, lines: ['a'], attrs: { font: 'mono' } });
  assert.deepEqual(codes('## S\na {font=Papyrus}'), [['font', 1]]);
});

test('attributes above an HTML block', () => {
  const [group] = groups('## S\n{w=50}\n<div>\na\n</div>');
  assert.deepEqual([group!.attrs, group!.parts.map((p) => p.kind)], [{ w: 50 }, ['html']]);
});

test('the interface speaks the language of VS Code, unless one is chosen', () => {
  assert.deepEqual([['auto', 'fr'], ['auto', 'fr-ca'], ['auto', 'de'], ['en', 'fr'], ['fr', 'en']].map(([chosen, editor]) => languageFor(chosen!, editor!)), ['fr', 'fr', 'en', 'en', 'fr']);
});

test('kinds of slides, and transitions', () => {
  const deck = parse('title: T\ntransition: fade\n# *One*\n## {section bg=black}\n## Its own {section}\n## {cover references}\n## A {transition=morph}\n## B {transition=x}');
  assert.deepEqual(deck.slides.map((slide) => [slide.title, slide.attrs.kind]), [['*One*', 'section'], ['Its own', 'section'], ['', 'references'], ['A', undefined], ['B', undefined]]);
  assert.equal(deck.transition, 'fade');
  assert.equal(deck.slides[3]!.attrs.transition, 'morph');
  assert.deepEqual(deck.issues.map(({ code, line }) => [code, line]), [['transition', 7]]);
  assert.equal(parse('transition: x').issues[0]!.code, 'transition');
});

test('an HTML comment can hide whole slides', () => {
  const deck = parse('## A\ntext\n<!-- off\n\n## B\n--> \n## C\n<!-- one --> two\n\n<!-- never closed\n## D');
  assert.deepEqual(deck.slides.map(({ title, line }) => [title, line]), [['A', 0], ['C', 6], ['D', 10]]);
});

test('lines to draw', () => {
  const only = (source: string) => {
    const [group, ...others] = groups(source);
    assert.equal(others.length, 0);
    return group!.parts.map((part) => (part.kind === 'line' ? [part.vertical, { ...part.attrs, ...group!.attrs }] : part.kind));
  };
  assert.deepEqual(only('## A\n___'), [[false, {}]]);
  assert.deepEqual(only('## A\n_____ {w=50 color=#c03 thick=4 +fade}'), [[false, { w: 50, color: '#c03', thick: 4, steps: ['1.0 +fade'] }]]);
  assert.deepEqual(only('## A\n| {at=50,20 h=60}'), [[true, { at: [50, 20], h: 60 }]]);
  assert.deepEqual(only('## A\n{at=50,20 h=60}\n|'), [[true, { at: [50, 20], h: 60 }]]);
  assert.deepEqual(only('## A\nTitle\n___\nText'), ['text', [false, {}], 'text']);
  // In a table, it is a row; and two of them split the slide.
  assert.deepEqual(only('## A\n| a | b |\n|'), ['table']);
  assert.equal(parse('## A\n||').slides[0]!.signs.length, 1);
  assert.deepEqual(only('## A\n__init__'), ['text']);
  // What makes no sense is said.
  assert.deepEqual(codes('## A\n___ {h=5}\n\n| {w=5}\n\n___ {color=nothing}\n\nText {color=no}\n\nText {thick=3}'), [['attribute', 1], ['attribute', 3], ['attribute', 5], ['attribute', 7], ['attribute', 9]]);
});
