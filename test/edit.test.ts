import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addRecurring, addSection, addSign, addSlide, change, changes, deleteSection, deleteSlide, dropTheme, duplicateSection, duplicateSlide, elementsOf, enterCell, extract, giveElements, insertObject, insertPictures, insertSlides, marksAt, mergeCell, moveSection, moveSlide,
  notesOf, removeObject, removeRecurring, renameRecurring, renameTheme, renameTitle, scale, setAttributes, setCell, setDrawn, setSetting, setShares, setTitle, setWithout, shiftItems, splitCell, toggleList, toggleMark, useTheme, writing, type CellKey, type Change, type Drop, type Result,
} from '../src/core/edit.ts';
import { cellAt, leavesOf, pathOf } from '../src/core/model.ts';
import { linesOf, parse } from '../src/core/parse.ts';
import { properties, select } from '../src/core/select.ts';
import { ownThemes, plainTheme } from '../src/core/themes.ts';

/** The cursor is at `¦`, in the text given and in the result. */
function at(source: string) {
  const before = source.split('¦')[0]!.split('\n');
  const lines = linesOf(source.replace('¦', ''));
  const line = before.length - 1;
  const deck = parse(lines.join('\n'));
  return { lines, deck, line, selected: select(deck, lines, line, before.at(-1)!.length) };
}
const text = (lines: string[]) => lines.join('\n');
const mark = ({ lines, select: chosen }: Result) => {
  const [line, character] = chosen![0];
  return text(lines.with(line, lines[line]!.slice(0, character) + '¦' + lines[line]!.slice(character)));
};

test('what is under the cursor', () => {
  const kind = (source: string) => at(source).selected.kind;
  assert.equal(kind('# P¦\n## S'), 'section');
  assert.equal(kind('## S¦\ntext'), 'title');
  assert.equal(kind('## S\ntext\n¦$$ a $$'), 'text');
  assert.equal(kind('## S\n¦$$ a $$ {+}'), 'math');
  assert.equal(kind('## S\n{size=S¦}\n- a\n- b'), 'list');
  assert.equal(kind('## S\n||| 1/2¦\na'), 'split');
  assert.equal(kind('## S\n||| 1/2\na\n¦\n'), 'none');
  assert.equal(kind('## S\nnote: a\nb¦'), 'notes');
  assert.deepEqual([at('## S\n![](a) ![](¦b)').selected.kind, at('## S\n![](a) ![](¦b)').selected.rank], ['picture', 1]);
  assert.equal(at('## S\n![](¦a) ![](b)').selected.rank, 0);
});

test('attributes are written in the right place', () => {
  const set = (source: string, tokens: Parameters<typeof setAttributes>[2]) => { const { lines, selected } = at(source); return text(setAttributes(lines, selected, tokens)); };
  assert.equal(set('## S\n![](a.svg)¦', { w: 'w=50' }), '## S\n![](a.svg) {w=50}');
  assert.equal(set('## S\n![](a.svg) {w=90 +fade}¦', { w: 'w=50', at: 'at=1,2' }), '## S\n![](a.svg) {w=50 +fade at=1,2}');
  assert.equal(set('## S\n![](a) {w=9} ![](b)¦ ![](c)', { w: 'w=5' }), '## S\n![](a) {w=9} ![](b) {w=5} ![](c)');
  assert.equal(set('## S\n![](a.svg) {w=50}¦', { w: undefined }), '## S\n![](a.svg)');
  assert.equal(set('## S\n$$ a $$¦', { size: 'size=L' }), '## S\n$$ a $$ {size=L}');
  assert.equal(set('## S\n$$\na¦\n$$', { size: 'size=L' }), '## S\n$$\na\n$$ {size=L}');
  assert.equal(set('## S\none¦', { at: 'at=1,2' }), '## S\none {at=1,2}');
  assert.equal(set('## S\none¦\ntwo', { at: 'at=1,2', w: 'w=30' }), '## S\n{at=1,2 w=30}\none\ntwo');
  assert.equal(set('## S\n{at=1,2 w=30}\none¦\ntwo', { at: undefined, w: undefined }), '## S\none\ntwo');
  assert.equal(set('## S\n{at=1,2 w=30}\none¦\ntwo', { at: undefined, w: 'w=5' }), '## S\n{w=5}\none\ntwo');
  assert.equal(set('## S\n- a {+}\n- b¦', { size: 'size=S' }), '## S\n{size=S}\n- a {+}\n- b');
  // A picture in a group placed by hand moves with it.
  assert.equal(set('## S\n{at=1,2}\ntext\n![](a)¦', { at: 'at=3,4' }), '## S\n{at=3,4}\ntext\n![](a)');
});

test('slides and sections: theme, hidden', () => {
  const set = (source: string, key: 'theme' | 'hide', token?: string) => { const { lines, selected } = at(source); return text(setTitle(lines, selected.section ?? selected.slide!, key, token)); };
  assert.equal(set('## S¦', 'theme', 'theme=dark'), '## S {theme=dark}');
  assert.equal(set('## S {theme=dark hide}¦', 'theme'), '## S {hide}');
  assert.equal(set('text¦', 'hide', 'hide'), '## {hide}\ntext');
  assert.equal(set('# P {theme=dark}¦\n## S', 'theme', 'theme=light'), '# P {theme=light}\n## S');
});

test('settings', () => {
  const set = (source: string, name: string, value: string) => text(setSetting(linesOf(source), name, value));
  assert.equal(set('% c\ntitle: A\n\n## S', 'title', 'B'), '% c\ntitle: B\n\n## S');
  assert.equal(set('title: A\n\n## S', 'format', '4:3'), 'title: A\nformat: 4:3\n\n## S');
  assert.equal(set('title: A\nformat: 4:3\n\n## S', 'format', ''), 'title: A\n\n## S');
  assert.equal(set('## S', 'title', 'B'), 'title: B\n\n## S');
  assert.equal(set('', 'title', 'B'), 'title: B');
});

test('the numbers and the bar', () => {
  assert.equal(at('title: T\nnumbers: ¦on\n\n## A').selected.kind, 'number');
  assert.equal(at('numbers: ¦off\n\n## A').selected.kind, 'none');
  const { lines, selected } = at('title: T\nnumbers: x/N {at=1,2}¦\n\n## A');
  assert.equal(setAttributes(lines, selected, { at: undefined, size: 'size=L' })[1], 'numbers: x/N {size=L}');
  assert.equal(scale(lines, selected, 1)[1], 'numbers: x/N {at=1,2 size=L}');
  assert.equal(removeObject(lines, selected).lines, lines);
  assert.deepEqual(properties(selected)?.at, [1, 2]);
  const drawn = (source: string, ...rest: Parameters<typeof setDrawn> extends [string[], ...infer R] ? R : never) => mark(setDrawn(linesOf(source), ...rest));
  assert.equal(drawn('title: T\n\n## A', 'numbers', {}), 'title: T\n¦numbers: on\n\n## A');
  assert.equal(drawn('## A', 'numbers', { at: 'at=1,2' }), '¦numbers: on {at=1,2}\n\n## A');
  assert.equal(drawn('numbers: on {at=1,2}\n## A', 'numbers', { value: 'x/N' }), '¦numbers: x/N {at=1,2}\n## A');
  assert.equal(drawn('numbers: off\n## A', 'progress', { value: 'on' }), 'numbers: off\n¦progress: on\n## A');
  assert.equal(drawn('progress: on {thick=8}\n## A', 'progress', { thick: undefined }), '¦progress: on\n## A');
});

test('new slides and sections', () => {
  const slide = (source: string) => { const { lines, deck, line } = at(source); return mark(addSlide(lines, deck, line, 'New')); };
  assert.equal(slide('## A¦\ntext\n\n## B'), '## A\ntext\n\n## ¦New\n\n## B');
  assert.equal(slide('## A¦\ntext\n'), '## A\ntext\n\n## ¦New\n');
  assert.equal(slide('# P¦\n\n## A'), '# P\n\n## ¦New\n\n## A');
  assert.equal(slide('¦'), '## ¦New');
  assert.equal(slide('title: T\n¦'), 'title: T\n\n## ¦New');
  const section = (source: string) => { const { lines, deck, line } = at(source); return mark(addSection(lines, deck, line, 'New')); };
  assert.equal(section('title: T\n\n## A¦\n\n## B'), 'title: T\n\n# ¦New\n\n## A\n\n## B');
  assert.equal(section('# P\n\n## A¦\n\n## B\n\n# Q'), '# P\n\n## A\n\n## B\n\n# ¦New\n\n# Q');
});

test('duplicating, deleting and moving', () => {
  const source = '# P\n\n## A\na\n\n## B\nb\n\n# Q\n\n## C\nc';
  const { lines, deck } = at(source + '¦');
  const [a, b] = deck.slides;
  assert.equal(mark(duplicateSlide(lines, a!)), '# P\n\n## A\na\n\n¦## A\na\n\n## B\nb\n\n# Q\n\n## C\nc');
  assert.equal(mark(deleteSlide(lines, b!)), '# P\n\n## A\na\n\n¦# Q\n\n## C\nc');
  const slide = (index: number, drop: Drop) => mark(moveSlide(lines, deck, index, drop));
  assert.equal(slide(0, { after: 'slide', index: 1 }), '# P\n\n## B\nb\n\n¦## A\na\n\n# Q\n\n## C\nc');
  assert.equal(slide(2, { after: 'section', index: 0 }), '# P\n\n¦## C\nc\n\n## A\na\n\n## B\nb\n\n# Q\n');
  assert.equal(slide(0, { after: 'section', index: 1 }), '# P\n\n## B\nb\n\n# Q\n\n¦## A\na\n\n## C\nc');
  assert.equal(slide(2, { after: 'start' }), '¦## C\nc\n\n# P\n\n## A\na\n\n## B\nb\n\n# Q\n');
  assert.deepEqual(moveSlide(lines, deck, 1, { after: 'slide', index: 0 }), { lines });
  assert.equal(mark(moveSection(lines, deck, 1, -1)), '¦# Q\n\n## C\nc\n\n# P\n\n## A\na\n\n## B\nb\n');
  assert.equal(mark(moveSection(lines, deck, 0, 1)), '# Q\n\n## C\nc\n\n¦# P\n\n## A\na\n\n## B\nb');
});

test('slides taken from another presentation', () => {
  const from = at('title: X\n\n# M\n\n## A\na\n\n## B\nb\n\n# N\n\n## C\nc¦');
  const take = (sections: number[], slides: number[]) => extract(from.lines, from.deck, sections, slides);
  assert.equal(text(take([], [2, 0])), '## A\na\n\n## C\nc');
  assert.equal(text(take([1], [0, 2])), '## A\na\n\n# N\n\n## C\nc');
  const to = at('# P\n\n## Y¦\ny\n\n## Z\n\n# Q\n');
  assert.equal(mark(insertSlides(to.lines, to.deck, to.line, take([], [0]))), '# P\n\n## Y\ny\n\n¦## A\na\n\n## Z\n\n# Q\n');
  assert.equal(mark(insertSlides(to.lines, to.deck, to.line, take([1], []))), '# P\n\n## Y\ny\n\n## Z\n\n¦# N\n\n## C\nc\n\n# Q\n');
  assert.equal(mark(insertSlides(to.lines, to.deck, to.line, take([], [0]), { after: 'sectionEnd', index: 1 })), '# P\n\n## Y\ny\n\n## Z\n\n# Q\n\n¦## A\na\n');
});

test('splitting a container', () => {
  const split = (source: string, way?: 'across' | 'down') => { const { lines, selected } = at(source); const result = splitCell(lines, selected, way); return result.select ? mark(result) : text(result.lines); };
  assert.equal(split('## S¦'), '## S\n\n|||\n¦');
  assert.equal(split('## S\n\n¦\n\n## T'), '## S\n\n|||\n¦\n\n\n## T');
  assert.equal(split('## S\ntext¦\n\nnote: n'), '## S\ntext\n\n|||\n¦\nnote: n');
  assert.equal(split('## S\ntext¦', 'down'), '## S\ntext\n\n---\n¦');
  // Text on one side, pictures on the other; or what follows the selected object.
  assert.equal(split('## S¦\ntext\n\n![](a)\n\n## T'), '## S\ntext\n\n|||\n\n![](a)\n\n## T');
  assert.equal(split('## S\none¦\n\ntwo\n\nthree'), '## S\none\n\n|||\n\ntwo\n\nthree');
  // In turn: side by side, then one above the other.
  assert.equal(split('## S\na\n\n|||\n\nb¦'), '## S\na\n\n|||\n\nb\n\n---\n¦');
  assert.equal(split('## S\na\n|||\nb\n---\nc¦'), '## S\na\n|||\nb\n---\nc\n\n||\n¦');
  // In the same way: one more part, or half of it.
  assert.equal(split('## S\na\n|||\nb¦', 'across'), '## S\na\n||| 1/4\nb\n\n||| 1/4\n¦');
  assert.equal(split('## S¦\na\n|||\nb', 'across'), '## S\na\n|||\nb\n\n|||\n¦');
  // The slide as a whole: the signs inside get shorter.
  assert.equal(split('## S¦\na\n|||\nb'), '## S\na\n||\nb\n\n---\n¦');
  assert.equal(split('## S\na\n|||¦\nb\n--\nc\n\nnote: n'), '## S\na\n||\nb\n--\nc\n\n---\n¦\nnote: n');
  assert.equal(split('## S\n\n|||¦\n\n---\n\n||\n\n--\n'), '## S\n\n|||\n\n---\n\n||\n\n--\n\n----\n¦');
  assert.equal(split('## S\n||| 1/3\na\n||| 2/3\nb¦'), '## S\n\na\n||| 2/3\nb\n\n---\n¦');
});

test('taking a container away, turning it, sizing it', () => {
  const merge = (source: string) => { const { lines, selected } = at(source); return text(mergeCell(lines, selected).lines); };
  assert.equal(merge('## S\na\n\n|||\n\nb¦'), '## S\na\n\nb');
  assert.equal(merge('## S\na¦\n\n|||\n\nb'), '## S\na\n\nb');
  assert.equal(merge('## S\na\n|||\nb¦\n|||\nc'), '## S\na\n\nb\n||| 1/3\nc');
  assert.equal(merge('## S\na\n|||\nb¦\n---\nc'), '## S\na\n|||\nb\n\nc');
  assert.equal(merge('## S¦\na\n|||\nb\n---\nc'), '## S\na\n\nb\n\nc');
  assert.equal(merge('## S\na¦'), '## S\na');
  const share = (source: string, shares: number[]) => { const { lines, selected } = at(source); return text(setShares(lines, selected, selected.slide!.cell, shares).lines); };
  assert.equal(share('## S¦\na\n|||\nb', [0.62, 0.38]), '## S\na\n||| 38%\nb');
  assert.equal(share('## S¦\na\n||| 38%\nb', [0.5, 0.5]), '## S\na\n|||\nb');
  assert.equal(share('## S¦\na\n|||\nb\n|||\nc', [0.5, 0.25, 0.25]), '## S\na\n||| 1/4\nb\n||| 1/4\nc');
});

test('how a container places its content', () => {
  const place = (source: string, key: CellKey, token?: string) => { const { lines, selected } = at(source); const result = setCell(lines, selected, key, token); return result.select ? mark(result) : text(result.lines); };
  // The whole slide: with its title.
  assert.equal(place('## S¦\na', 'vertical', 'middle'), '## S {middle}\na');
  assert.equal(place('a¦', 'vertical', 'middle'), '## {middle}\na');
  assert.equal(place('## S {top bg=black}\na¦', 'vertical', 'bottom'), '## S {bottom bg=black}\na');
  assert.equal(place('## S {top}\na¦', 'vertical'), '## S\na');
  // A part: in its sign. The first one gets one, and loses it.
  assert.equal(place('## S\na\n\n||| 1/3\n\nb¦', 'margin', 'margin=20,10'), '## S\na\n\n||| 1/3 {margin=20,10}\n\nb');
  assert.equal(place('## S\na¦\n\n||| 1/3\n\nb', 'vertical', 'middle'), '## S\n\n||| first {middle}\n\na\n\n||| 1/3\n\nb');
  assert.equal(place('## S\n\n||| first {middle}\n\na¦\n\n||| 1/3\n\nb', 'vertical'), '## S\n\na\n\n||| 1/3\n\nb');
  assert.equal(place('## S\n\n¦\n\n|||\n\nb', 'horizontal', 'center'), '## S\n\n||| first {center}\n¦\n\n\n|||\n\nb');
  // A container and its first part: both say something.
  assert.equal(place('## S\n\n||| first {middle}\n\na¦\n\n--\n\nb\n\n|||\n\nc', 'vertical', 'top'), '## S\n\n||| first {middle}\n\n-- first {top}\n\na\n\n--\n\nb\n\n|||\n\nc');
  // They stay when the containers change.
  const split = (source: string, way?: 'across' | 'down') => { const { lines, selected } = at(source); return text(splitCell(lines, selected, way).lines); };
  assert.equal(split('## S\na\n||| 1/3 {top}\nb¦'), '## S\na\n||| 1/3 {top}\nb\n\n---\n');
  assert.equal(split('## S\na\n||| {top}\nb¦', 'across'), '## S\na\n||| 1/4 {top}\nb\n\n||| 1/4 {top}\n');
  const merge = (source: string) => { const { lines, selected } = at(source); return text(mergeCell(lines, selected).lines); };
  assert.equal(merge('## S {top}\na¦\n||| {bottom}\nb\n||| {middle}\nc'), '## S {top}\n\n||| first {bottom}\n\na\n\nb\n||| 1/3 {middle}\nc');
  assert.equal(merge('## S {top}\na¦\n||| {bottom}\nb'), '## S {top}\na\n\nb');
  // As large as its content.
  const share = (source: string, shares: (number | 'fit')[]) => { const { lines, selected } = at(source); return text(setShares(lines, selected, selected.slide!.cell, shares).lines); };
  assert.equal(share('## S¦\na\n---\nb', ['fit', 0.5]), '## S\n\n--- first fit\n\na\n---\nb');
  assert.equal(share('## S¦\na\n--- fit {top}\nb\n---\nc', [0.75, 'fit', 0.25]), '## S\na\n--- fit {top}\nb\n--- 1/4\nc');
  assert.equal(share('## S¦\n--- first fit\na\n---\nb', [0.5, 0.5]), '## S\n\na\n---\nb');
});

test('going into a container', () => {
  const go = (source: string, rank: number) => { const { lines, selected } = at(source); return mark(enterCell(lines, selected.slide!, leavesOf(selected.slide!.cell)[rank]!)); };
  assert.equal(go('## S¦\na\n\n|||\n\nb', 0), '## S\na\n¦\n|||\n\nb');
  assert.equal(go('## S¦\na\n\n|||\n\nb', 1), '## S\na\n\n|||\n\n¦b');
  assert.equal(go('## S¦\n|||\n---', 1), '## S\n|||\n¦\n---');
});

test('recurring elements', () => {
  const source = 'title: T\n\n# P\n\n## One¦\n\n## Two {without=Logo}';
  const { lines, deck } = at(source);
  const add = (from: string[], name: string) => addRecurring(from, parse(text(from)), 'white', name, (free) => [`Text {at=5,94 name=${free.replace(' ', '_')}}`]);
  const one = add(lines, 'Logo');
  assert.equal(text(one.lines), 'title: T\n\n## {recurring}\n\nText {at=5,94 name=Logo}\n\n# P\n\n## One\n\n## Two {without=Logo}');
  assert.equal(one.lines[one.line], 'Text {at=5,94 name=Logo}');
  const two = add(one.lines, 'Logo').lines;
  assert.match(text(two), /name=Logo}\n\nText {at=5,94 name=Logo_2}\n\n# P/);
  const now = parse(text(two));
  const [, first, second] = now.slides;
  const titles = (after: string[]) => after.filter((line) => /^## \w/.test(line));
  assert.deepEqual(titles(setWithout(two, now, first!, 'Logo_2', false)), ['## One {without=Logo_2}', '## Two {without=Logo}']);
  assert.deepEqual(titles(setWithout(two, now, second!, 'Logo_2', false)), ['## One', '## Two {without}']);
  assert.deepEqual(titles(setWithout(two, now, second!, 'Logo', true)), ['## One', '## Two']);
  assert.deepEqual(titles(setWithout(two, now, first!, undefined, false)), ['## One {without}', '## Two {without=Logo}']);
  const renamed = renameRecurring(two, now, 'Logo', 'Our lab');
  assert.match(text(renamed), /name="Our lab"}[^]*## Two {without="Our lab"}/);
  const gone = removeRecurring(two, now, 'white', 'Logo').lines;
  assert.deepEqual([titles(gone), parse(text(gone)).issues], [['## One', '## Two'], []]);
  assert.equal(text(removeRecurring(gone, parse(text(gone)), 'white', 'Logo_2').lines), 'title: T\n\n# P\n\n## One\n\n## Two');
  // A name is written as soon as a slide needs it.
  const bare = at('## {recurring}\n\nFoot, 2026\nmore\n\n## One¦');
  assert.equal(text(setWithout(bare.lines, bare.deck, bare.deck.slides[1]!, 'Foot 2026', false)), '## {recurring}\n\n{name="Foot 2026"}\nFoot, 2026\nmore\n\n## One {without}');
  assert.equal(deck.slides.length, 2);
});

test('each theme has its recurring elements', () => {
  const source = '## {recurring}\n\nFoot {name=Foot}\n\n## {recurring theme=dark}\n\nNight {name=Foot}\n\nMoon\n\n## A¦\n\n## B {theme=dark without=Moon}';
  const { lines, deck } = at(source);
  const titles = (after: string[]) => after.filter((line) => /^##/.test(line));
  // The names are those of the theme of the slide.
  assert.deepEqual(titles(setWithout(lines, deck, deck.slides[2]!, 'Foot', false)).slice(2), ['## A {without}', '## B {theme=dark without=Moon}']);
  assert.deepEqual(titles(setWithout(lines, deck, deck.slides[3]!, 'Foot', false)).slice(2), ['## A', '## B {theme=dark without}']);
  assert.match(text(setWithout(lines, deck, deck.slides[3]!, 'Foot', false)), /^Foot {name=Foot}$/m);
  // One more, for a theme without any, then for one that has some.
  const more = (theme: string) => text(addRecurring(lines, deck, theme, 'Foot', (name) => [name]).lines);
  assert.ok(more('light').startsWith('## {recurring theme=light}\n\nFoot\n\n## {recurring}\n'));
  assert.match(more('dark'), /Moon\n\nFoot 2\n\n## A/);
  // Renamed everywhere, taken away from one.
  assert.equal(renameRecurring(lines, deck, 'Foot', 'Base').filter((line) => line.includes('name=Base')).length, 2);
  assert.match(text(removeRecurring(lines, deck, 'dark', 'Foot').lines), /^## {recurring}\n\nFoot {name=Foot}\n\n## {recurring theme=dark}\n\nMoon\n\n## A/);
  assert.deepEqual(titles(removeRecurring(lines, deck, 'dark', 'Moon').lines).at(-1), '## B {theme=dark}');
  assert.deepEqual(elementsOf(lines, deck, 'dark'), ['', 'Night {name=Foot}', '', 'Moon']);
  assert.deepEqual(elementsOf(lines, deck, 'light'), []);
  const given = giveElements(lines, deck, 'light', elementsOf(lines, deck, 'dark'));
  assert.ok(text(given).startsWith('## {recurring theme=light}\n\nNight {name=Foot}\n\nMoon\n\n## {recurring}\n'));
});

test('another theme for the presentation', () => {
  const change = (source: string, name: string) => { const lines = linesOf(source); return text(useTheme(lines, parse(source), name)); };
  // The recurring elements follow.
  assert.equal(change('## {recurring}\n\nFoot\n\n## A', 'dark'), 'theme: dark\n\n## {recurring}\n\nFoot\n\n## A');
  assert.equal(change('theme: dark\n\n## A', 'white'), 'theme: white\n\n## A');
  assert.equal(change('title: T\n\n## A', 'white'), 'title: T\n\n## A');
  // Unless the new theme has its own. And back.
  const two = 'title: T\n\n## {recurring}\n\nFoot\n\n## {recurring theme=dark}\n\nMoon\n\n## A';
  const dark = change(two, 'dark');
  assert.equal(dark, 'title: T\ntheme: dark\n\n## {recurring theme=white}\n\nFoot\n\n## {recurring}\n\nMoon\n\n## A');
  assert.equal(change(dark, 'white'), 'title: T\ntheme: white\n\n## {recurring}\n\nFoot\n\n## {recurring theme=dark}\n\nMoon\n\n## A');
});

test('a theme that does not exist any more', () => {
  const themes = new Map([...ownThemes, ['Lab', ownThemes.get('dark')!]]);
  const drop = (source: string) => text(dropTheme(linesOf(source), parse(source, themes), 'Lab'));
  assert.equal(drop('theme: dark\n\n## {recurring theme=Lab}\n\nMoon\n\n# P {theme=Lab}\n\n## A {hide theme=Lab}\n\n## B'), 'theme: dark\n\n# P\n\n## A {hide}\n\n## B');
  // Those of the presentation follow.
  assert.equal(drop('title: T\ntheme: Lab\n\n## {recurring}\n\nFoot\n\n## A'), 'title: T\n\n## {recurring}\n\nFoot\n\n## A');
  assert.equal(drop('title: T\ntheme: Lab\n\n## {recurring}\n\nFoot\n\n## {recurring theme=white}\n\nMoon\n\n## A'), 'title: T\n\n## {recurring}\n\nMoon\n\n## A');
});

test('objects go after the selected one, or where there is room', () => {
  const add = (source: string) => { const { lines, selected, line } = at(source); return text(insertObject(lines, selected, line, ['NEW']).lines); };
  assert.equal(add('## S\na¦\nb\n\nc'), '## S\na\nb\n\nNEW\n\nc');
  assert.equal(add('## S¦\na\n\nnote: n'), '## S\na\n\nNEW\n\nnote: n');
  assert.equal(add('## S¦'), '## S\n\nNEW');
  assert.equal(add('## S¦\n\n||| 1/2\n\na\n\n||| 1/2'), '## S\n\n||| 1/2\n\na\n\n||| 1/2\n\nNEW');
  assert.equal(add('## S\n\n¦||| 1/2\n\n||| 1/2'), '## S\n\n||| 1/2\n\nNEW\n\n||| 1/2');
  assert.equal(add('## S\na\n\n¦\n\nb'), '## S\na\n\nNEW\n\n\nb');
});

test('notes', () => {
  const go = (source: string) => { const { lines, selected } = at(source); return mark(notesOf(lines, selected.slide!)); };
  assert.equal(go('## S¦\na\n\n## T'), '## S\na\n\nnote: ¦\n\n## T');
  assert.equal(go('## S¦\nnote: one\ntwo\n'), '## S\nnote: one\ntwo¦\n');
});

test('marks inside the text', () => {
  const set = (line: string, from: number, to: number, ...how: [Parameters<typeof toggleMark>[3], string?]) => {
    const { lines, select: chosen } = toggleMark([line], [0, from], [0, to], ...how);
    return [lines[0], lines[0]!.slice(chosen![0][1], chosen![1][1])];
  };
  assert.deepEqual(set('a local b', 2, 7, 'bold'), ['a **local** b', 'local']);
  assert.deepEqual(set('a **local** b', 4, 9, 'bold'), ['a local b', 'local']);
  assert.deepEqual(set('a **local** b', 4, 9, 'italic'), ['a ***local*** b', 'local']);
  assert.deepEqual(set('a local b', 4, 4, 'italic'), ['a *local* b', 'local']);
  assert.deepEqual(set('- a b {+}', 0, 9, 'bold')[0], '- **a b {+}**');
  assert.deepEqual(set('see here', 4, 8, 'link'), ['see [here](https://)', 'https://']);
  assert.deepEqual(set('a b', 2, 3, 'color', 'red'), ['a [b]{red}', 'b']);
  assert.deepEqual(set('a [b]{red}', 3, 4, 'color', 'blue'), ['a [b]{blue}', 'b']);
  assert.deepEqual(set('a [b]{red}', 3, 4, 'color'), ['a b', 'b']);
  assert.deepEqual(set('', 0, 0, 'math'), ['$$', '']);
  assert.deepEqual(toggleMark(['- one', '- two {+}'], [0, 0], [1, 9], 'bold').lines, ['- **one**', '- **two {+}**']);
  assert.deepEqual(marksAt('a **b *c* d** e', 7, 8), ['bold', 'italic']);
  assert.deepEqual(marksAt('a **b** c', 0, 1), []);
});

test('lists', () => {
  assert.deepEqual(toggleList(['a', '', '  b'], 0, 2, false), ['- a', '', '  - b']);
  assert.deepEqual(toggleList(['- a', '- b'], 0, 1, false), ['a', 'b']);
  assert.deepEqual(toggleList(['- a', '- b'], 0, 1, true), ['1. a', '2. b']);
  assert.deepEqual(toggleList([''], 0, 0, false), ['- ']);
});

test('levels of a list', () => {
  const list = ['- a', '- b', '  - c', '    more', '- d', '', '- e'];
  assert.deepEqual(shiftItems(list, 1, 1, true), ['- a', '  - b', '    - c', '      more', '- d', '', '- e']);
  assert.deepEqual(shiftItems(list, 1, 4, true), ['- a', '  - b', '    - c', '      more', '  - d', '', '- e']);
  // With those that are already there, whatever their indent.
  assert.deepEqual(shiftItems(['- a', '    - b', '- c'], 2, 2, true), ['- a', '    - b', '    - c']);
  assert.deepEqual(shiftItems(list, 2, 2, false), ['- a', '- b', '- c', '  more', '- d', '', '- e']);
  assert.deepEqual(shiftItems(list, 3, 3, false), ['- a', '- b', '- c', '  more', '- d', '', '- e']);
  // A whole list is already as deep as it can be.
  assert.deepEqual(shiftItems(list, 0, 4, true), list);
  // Nothing above, or already under the one above.
  for (const [line, deeper] of [[0, true], [2, true], [6, true], [0, false], [5, true]] as const) assert.deepEqual(shiftItems(list, line, line, deeper), list);
  // In the notes, and a bullet still empty.
  assert.deepEqual(shiftItems(['note: To say', '1. a', '2.'], 2, 2, true), ['note: To say', '1. a', '  2.']);
  assert.deepEqual(shiftItems(['note: To say', '1. a', '2.'], 1, 1, true), ['note: To say', '1. a', '2.']);
});

/** The text after these changes, that must not overlap. */
function apply(before: string[], all: Change[]): string {
  const offset = ([line, character]: [number, number]) => before.slice(0, line).reduce((sum, l) => sum + l.length + 1, 0) + character;
  let result = text(before);
  let next = Infinity;
  for (const one of all.toReversed()) {
    assert.ok(offset(one.end) <= next);
    next = offset(one.start);
    result = result.slice(0, next) + one.text + result.slice(offset(one.end));
  }
  return result;
}

test('the change is as small as possible, and leads to the result', () => {
  const run = (before: string[], after: string[]) => {
    const one = change(before, after);
    if (!one) return assert.deepEqual(before, after);
    assert.equal(apply(before, [one]), text(after));
    assert.equal(apply(before, changes(before, after)), text(after));
    return one;
  };
  assert.deepEqual(run(['a', '![](b) {w=5}'], ['a', '![](b) {w=60}']), { start: [1, 10], end: [1, 11], text: '60' });
  assert.deepEqual(run(['a', 'b'], ['a', 'x', 'b']), { start: [1, 0], end: [1, 0], text: 'x\n' });
  assert.deepEqual(run(['a', 'b'], ['a', 'b', 'c']), { start: [1, 1], end: [1, 1], text: '\nc' });
  assert.equal(run(['a'], ['a']), undefined);
  // What is in between is not touched: the cursor can be there.
  assert.deepEqual(changes(['## A', '', 'x', '', '## B'], ['## A {hide}', '', 'x', '', '', '## B {hide}']).map(({ start }) => start), [[0, 4], [4, 0]]);
  // Many cases at once.
  let seed = 7;
  const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const make = () => Array.from({ length: 1 + random(5) }, () => 'abab'.slice(random(4)));
  for (let i = 0; i < 3000; i++) run(make(), make());
});

test('files pasted or dropped', () => {
  const put = (text: string, line: number, character = 0) => insertPictures(text.split('\n'), parse(text), line, character, ['a.png', 'b.mp4']).lines.join('\n');
  assert.equal(put('## A\n\nText\n\n## B', 2), '## A\n\nText\n\n![](a.png) ![](b.mp4)\n\n## B');
  assert.equal(put('## A\n\n![](c.svg) {w=4}\n', 2), '## A\n\n![](c.svg) {w=4} ![](a.png) ![](b.mp4)\n');
  assert.equal(put('## A\n\n\nnote: b', 2), '## A\n\n![](a.png) ![](b.mp4)\n\nnote: b');
  assert.equal(put('', 0), '![](a.png) ![](b.mp4)');
  assert.equal(put('title: A\n', 1), 'title: A\n\n![](a.png) ![](b.mp4)');
});

test('sections: rename, duplicate, delete', () => {
  const source = '# One\n\n## A\ntext\n\n# Two {theme=dark}\n\n## B\n\n## C\n';
  const lines = source.split('\n');
  const deck = parse(source);
  assert.equal(text(duplicateSection(lines, deck, 0).lines), '# One\n\n## A\ntext\n\n# One\n\n## A\ntext\n\n# Two {theme=dark}\n\n## B\n\n## C\n');
  assert.equal(text(deleteSection(lines, deck, 1, false).lines), '# One\n\n## A\ntext\n\n## B\n\n## C\n');
  assert.equal(text(deleteSection(lines, deck, 1, true).lines), '# One\n\n## A\ntext\n');
  assert.equal(text(deleteSection(lines, deck, 0, true).lines), '# Two {theme=dark}\n\n## B\n\n## C\n');
  assert.deepEqual(renameTitle(lines, 5).select, [[5, 2], [5, 5]]);
  assert.deepEqual(renameTitle(['##', 'a'], 0), { lines: ['## ', 'a'], select: [[0, 3], [0, 3]] });
  assert.deepEqual(renameTitle(['a'], 0), { lines: ['## ', 'a'], select: [[0, 3], [0, 3]] });
});

test('a theme that is renamed is renamed everywhere', () => {
  const lines = linesOf('theme: Lab\n\n# P {theme=Lab}\n\n## A {cover theme=Lab}\n\n## B {theme=dark}');
  const themes = new Map([...ownThemes, ['Lab', plainTheme]]);
  assert.equal(text(renameTheme(lines, parse(text(lines), themes), 'Lab', 'My lab')), 'theme: My lab\n\n# P {theme="My lab"}\n\n## A {cover theme="My lab"}\n\n## B {theme=dark}');
});

test('paths of the containers', () => {
  const { cell } = parse('## A\n\na\n\n|||\n\nb\n\n---\n\nc').slides[0]!;
  for (const path of ['', '0', '1', '1.0', '1.1']) assert.equal(pathOf(cell, cellAt(cell, path)!), path);
  assert.equal(cellAt(cell, '0.1'), undefined);
});

test('lines to draw', () => {
  const set = (source: string, tokens: Parameters<typeof setAttributes>[2]) => { const { lines, selected } = at(source); return text(setAttributes(lines, selected, tokens)); };
  assert.equal(set('## S\n___¦', { color: 'color=teal' }), '## S\n___ {color=teal}');
  assert.equal(set('## S\n| {at=50,20 h=60}¦', { at: undefined, w: undefined, h: undefined }), '## S\n|');
  assert.equal(set('## S\n{+}\n¦|', { h: 'h=30' }), '## S\n{+ h=30}\n|');
  const of = (source: string) => properties(at(source).selected)!;
  assert.deepEqual([of('## S\n___¦ {w=30 thick=4}').w, of('## S\n___¦ {w=30 thick=4}').line], [30, { vertical: false, thick: 4 }]);
  assert.deepEqual([of('## S\n|¦ {h=30}').w, of('## S\n|¦ {h=30}').line!.vertical], [30, true]);
  assert.equal(at('## S\n___¦').selected.kind, 'line');
  // With a text, it is a part of it.
  assert.equal(at('## S\nTitle\n___¦').selected.kind, 'text');
  const { lines, selected } = at('## S\n___¦');
  assert.equal(text(addSign(lines, selected, '+fade')), '## S\n___ {+fade}');
});

test('an object taken away', () => {
  const remove = (source: string) => { const { lines, selected } = at(source); return mark(removeObject(lines, selected)); };
  // The next one takes its place, or the one before.
  assert.equal(remove('## S\n\na¦\n\nb\n\nc'), '## S\n\n¦b\n\nc');
  assert.equal(remove('## S\n\na\n\n{size=S}\n- b¦\n- c'), '## S\n\n¦a');
  // The last one leaves a line for what comes next.
  assert.equal(remove('## S\na¦'), '## S\n¦');
  assert.equal(remove('## S\n\n¦a\n\n|||\n\nb'), '## S\n\n¦\n|||\n\nb');
  assert.equal(remove('## S\n|||\nb¦\n\n## T'), '## S\n|||\n¦\n## T');
  // One picture of a row, with its attributes and its clicks.
  assert.equal(remove('## S\n![](a) {w=9} ![](¦b) {w=5} ![](c)'), '## S\n![](a) {w=9} ¦![](c)');
  assert.equal(remove('## S\n![](¦a) {w=9} ![](b.svg)\n@ show A'), '## S\n¦![](b.svg)\n@ show A');
  assert.equal(remove('## S\n![](a) ![](¦b.svg)\n@ show A'), '## S\n¦![](a)');
  assert.equal(remove('## S\ntext\n![](¦a.svg)\n@ show A\nmore'), '## S\n¦text\nmore');
  // A slide written without its sign stays there.
  assert.equal(remove('a¦\n\n## T'), '##\n¦\n## T');
});

test('one step larger or smaller', () => {
  const set = (source: string, by: 1 | -1, drawn?: number) => { const { lines, selected } = at(source); return text(scale(lines, selected, by, drawn)); };
  assert.equal(set('## S\ntext¦', 1), '## S\ntext {size=L}');
  assert.equal(set('## S\ntext¦ {size=L}', -1), '## S\ntext');
  assert.equal(set('## S\ntext¦ {size=0.9}', 1), '## S\ntext');
  assert.equal(set('## S\ntext¦ {size=XL}', 1), '## S\ntext {size=XL}');
  // From what is on the slide.
  assert.equal(set('## S\n![](a¦)', -1, 62.3), '## S\n![](a) {w=60}');
  assert.equal(set('## S\n![](a¦)', 1, 62.3), '## S\n![](a) {w=65}');
  assert.equal(set('## S\n![](a¦) {w=60}', -1, 59.8), '## S\n![](a) {w=55}');
  assert.equal(set('## S\n![](a¦) {w=90}', -1, 60), '## S\n![](a) {w=55}');
  // Not out of the slide.
  assert.equal(set('## S\n![](a¦) {w=50 at=48,2}', 1, 50), '## S\n![](a) {w=52 at=48,2}');
  assert.equal(set('## S\n![](a¦) {w=5}', -1, 5), '## S\n![](a) {w=5}');
  assert.equal(set('## S\n|¦ {at=50,20 h=60}', 1, 60), '## S\n| {at=50,20 h=65}');
  assert.equal(set('## S¦\ntext', 1), '## S\ntext');
});

test('where to go on writing', () => {
  const go = (source: string) => { const { lines, selected, line } = at(source); const [row, character] = writing(lines, selected, line); return text(lines.with(row, lines[row]!.slice(0, character) + '¦' + lines[row]!.slice(character))); };
  assert.equal(go('¦## My title {bg=black}'), '## My title¦ {bg=black}');
  assert.equal(go('## S\n¦- a {+}\n- b'), '## S\n- a¦ {+}\n- b');
  assert.equal(go('## S\n¦{size=L}\na'), '## S\n{size=L}\na¦');
  assert.equal(go('## S\n¦$$ x $$ {+}'), '## S\n$$ x¦ $$ {+}');
  assert.equal(go('## S\n¦$$\nx\n$$'), '## S\n$$\nx¦\n$$');
  assert.equal(go('## S\n¦![](a)'), '## S\n¦![](a)');
  assert.equal(go('## S\n¦| a | b |'), '## S\n| ¦a | b |');
});

test('the color of words that are animated', () => {
  const paint = (line: string, value?: string) => toggleMark([line], [0, 3], [0, 3], 'color', value).lines[0];
  assert.equal(paint('a [bc]{+2} d', 'red'), 'a [bc]{red +2} d');
  assert.equal(paint('a [bc]{red +2:gray} d', 'blue'), 'a [bc]{blue +2:gray} d');
  assert.equal(paint('a [bc]{red +2} d'), 'a [bc]{+2} d');
  assert.equal(paint('a [bc]{red} d'), 'a bc d');
  assert.equal(paint('a [bc]{red} d', 'blue'), 'a [bc]{blue} d');
});
