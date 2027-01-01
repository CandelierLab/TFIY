import assert from 'node:assert/strict';
import { test } from 'node:test';
import { animate, animateTogether, changeAnimation, clipsOf, group, moveAnimation, oneByOne, partsOf, placesToChoose, removeAnimations, removeObjects, ungroup, type Aim, type Way } from '../src/core/animate.ts';
import { animationsOf, readSign, writeSign } from '../src/core/clicks.ts';
import { linesOf, parse } from '../src/core/parse.ts';
import { render } from '../src/core/render.ts';
import { select } from '../src/core/select.ts';

const of = (source: string) => ({ lines: linesOf(source), deck: parse(source) });
/** What happens on the first slide: `2.1 color:crimson the words`. */
const moments = (source: string) => clipsOf(parse(source).slides[0]!).map(({ click, rank, does, color, how, name }) => `${click}${rank ? `.${rank}` : ''} ${does}${color ? `:${color}` : how === 'none' ? '' : `:${how}`} ${name}`.trim());
const codes = (source: string) => parse(source).issues.map(({ code, line, mark }) => [code, line, mark]);
const does = (what: 'appear' | 'dim' | 'hide', how: 'none' | 'fade' = 'none') => ({ does: what, how });
const color = (name: string) => ({ does: 'color', how: 'none', color: name }) as const;

test('how an animation is written', () => {
  const both = (sign: string) => {
    const read = readSign(sign);
    const [click, rank] = read?.at ?? [1, 0];
    return read && [read.does, read.color ?? read.how, read.at, writeSign({ ...read, click, rank }, !!read.at)];
  };
  assert.deepEqual(both('+'), ['appear', 'none', undefined, '+']);
  assert.deepEqual(both('+fade'), ['appear', 'fade', undefined, '+fade']);
  assert.deepEqual(both('+2'), ['appear', 'none', [2, 0], '+2']);
  assert.deepEqual(both('+2.1'), ['appear', 'none', [2, 1], '+2.1']);
  assert.deepEqual(both('+12:zoom'), ['appear', 'zoom', [12, 0], '+12:zoom']);
  assert.deepEqual(both('+2:#c03'), ['color', '#c03', [2, 0], '+2:#c03']);
  assert.deepEqual(both('+crimson'), ['color', 'crimson', undefined, '+crimson']);
  assert.deepEqual(both('+3:normal'), ['color', 'normal', [3, 0], '+3:normal']);
  assert.deepEqual(both('+4:hide'), ['hide', 'none', [4, 0], '+4:hide']);
  assert.deepEqual(both('+2:pale'), ['appear', 'pale', [2, 0], '+2:pale']);
  assert.deepEqual(both('+pale'), ['appear', 'pale', undefined, '+pale']);
  assert.deepEqual(both('+3:dim'), ['dim', 'none', [3, 0], '+3:dim']);
  assert.deepEqual(both('+dim'), ['dim', 'none', undefined, '+dim']);
  assert.deepEqual(both('+3:play'), ['play', 'none', [3, 0], '+3:play']);
  assert.deepEqual(['+0', '+2fade', '+foo', '+2:foo', 'fade', '2'].map(both), Array(6).fill(undefined));
});

test('when each animation comes', () => {
  assert.deepEqual(moments('## S\n- a {+}\n- b {+fade}\n\n![](c.png) {+}'), ['1 appear a', '2 appear:fade b', '3 appear c.png']);
  // What has the same number is together. Without a number, it is the next click.
  assert.deepEqual(moments('## S\n- a {+2}\n- b {+1}\n- c {+}\n- d {+2.1}\n- e {+}'), ['2 appear a', '1 appear b', '3 appear c', '2.1 appear d', '4 appear e']);
  // Clicks from 1, without holes. What comes by itself needs something before it.
  assert.deepEqual(moments('## S\n- a {+7}\n- b {+3.2}\n- c {+7.4}'), ['2 appear a', '1 appear b', '2.1 appear c']);
  // Several on the same thing.
  assert.deepEqual(moments('## S\n- a {+1 +3:gray}\n- b {+2:hide}\n- c {+ +crimson}'), ['1 appear a', '3 color:gray a', '2 hide b', '4 appear c', '5 color:crimson c']);
  // The words, after what holds them.
  assert.deepEqual(moments('## A [title]{+}\n- some [*good* words]{+crimson} **[here]{red +}** {+}\n\n| a | [b]{+} |\n|---|---|\n| 1 | [2]{+} | {+}'), ['1 appear title', '2 appear some good words here', '3 color:crimson good words', '4 appear here', '5 appear b', '6 appear 1 · 2', '7 appear 2']);
  // A picture appears, its video starts, its layers follow.
  assert.deepEqual(moments('## S\n![](a.svg) {+}\n@ show A, B\n@1 hide C\n\n![](b.mp4) {paused +}\n\n![](c.mp4) {+1:play}\n\n![](d.png) {paused}'), ['1 appear a.svg', '2 layers A, B · a.svg', '1 layers C · a.svg', '3 appear b.mp4', '4 play b.mp4', '1 play c.mp4']);
  // Alone in its group, a line has all its attributes.
  assert.deepEqual(moments('## S\n{+}\n___ {w=50}\n\n{+}\ntext\n$$ a $$ {+}'), ['1 appear', '2 appear text', '3 appear']);
  // Lines of a text, each one with its own.
  assert.deepEqual(moments('## S\na\nb {+}\nc {+fade}\nd\n\ne {+}\nf {size=L}'), ['1 appear a', '2 appear:fade c', '3 appear e']);
  // What is behind the slides does not wait.
  assert.deepEqual(animationsOf(parse('## {recurring}\na {+3}').slides[0]!).map(({ click }) => click), [0]);
  assert.deepEqual(codes('## S\na [b]{+foo +2}\n![](a.png) {+2:red +0}'), [['attribute', 1, '+foo'], ['attribute', 2, '+0'], ['attribute', 2, '+2:red']]);
});

test('what the page says about them', () => {
  const html = (source: string) => render(parse(source), (name) => ({ url: name })).slides.at(-1)!;
  assert.match(html('## S\n- a [b]{red +2:fade}\n% comment\n  [c]{+1} {+3:gray}'), /<li class="step" data-steps="3\.0:color:gray" data-line="1">a <span style="color:red" class="step" data-steps="2\.0:appear:fade">b<\/span><br><span class="step" data-steps="1\.0:appear">c<\/span>/);
  assert.match(html('## S\n![](a.svg)\n@2.1 show A\n@1 hide B'), /class="layered"[^>]* data-layers="\[\{&quot;show&quot;:\[&quot;A&quot;\],&quot;hide&quot;:\[\],&quot;click&quot;:2,&quot;rank&quot;:0\}/);
  // What is written once about a group is for all its objects.
  const [first, second, third] = [...html('## S\n![](a.png) {group=A +fade}\n\n{group=A +2:red}\nb\n\nc {at=1,2 group=A}').matchAll(/data-steps="([^"]*)"/g)].map(([, steps]) => steps);
  assert.deepEqual([first, second, third], ['1.0:appear:fade', '2.0:color:red 1.0:appear:fade', '1.0:appear:fade']);
  // To turn pale too, but not a color.
  const pale = [...html('## S\n![](a.png) {group=A +2:dim +3}\n\n{group=A +1:red}\nb').matchAll(/data-steps="([^"]*)"/g)].map(([, steps]) => steps);
  assert.deepEqual(pale, ['2.0:dim 3.0:appear', '1.0:color:red 2.0:dim 3.0:appear']);
  assert.match(html('## S\n- a {+2:pale}\n- [b]{+dim}'), /data-steps="1\.0:appear:pale".*data-steps="2\.0:dim"/);
  // The words are not where they seem: a comment is between them.
  assert.doesNotMatch(html('## {recurring}\n[a]{+} b {+ group=A at=1,2}\n## S\nc'), /data-steps/);
});

test('a new animation has a click of its own, at the end', () => {
  const add = (source: string, aims: Aim[], effect: Parameters<typeof animate>[4], each = false) => {
    const { lines, deck } = of(source);
    return animate(lines, deck, 0, aims, effect, each).slice(1).join('\n');
  };
  // As simple as possible.
  assert.equal(add('## S\n- a {+}\n- b', [{ on: 'item', line: 2 }], does('appear')), '- a {+}\n- b {+}');
  assert.equal(add('## S\n- a\n- b {+}', [{ on: 'item', line: 1 }], does('appear', 'fade')), '- a {+2:fade}\n- b {+1}');
  assert.equal(add('## S\n- a\n- b {size=S}', [{ on: 'object', line: 1 }], does('hide')), '{+hide}\n- a\n- b {size=S}');
  assert.equal(add('## S\n![](a.svg) ![](b.svg) {w=5}', [{ on: 'object', line: 1, rank: 1 }], does('appear')), '![](a.svg) ![](b.svg) {w=5 +}');
  // Together.
  assert.equal(add('## S\na\n\n![](b.png)', [{ on: 'object', line: 1 }, { on: 'object', line: 3, rank: 0 }], does('appear')), 'a {+1}\n\n![](b.png) {+1}');
  assert.equal(add('## S\n- a\n- b', [{ on: 'item', line: 1 }, { on: 'item', line: 2 }], does('appear'), true), '- a {+}\n- b {+}');
  // Each one appeared on its own: the sign that is gone took its line with it.
  const { lines, deck } = of('## S\n{+}\n- a\n- b\n\n![](c.png) {+ +hide}\n\nd {+}');
  assert.equal(animateTogether(lines, deck, 0, [{ on: 'object', line: 1 }, { on: 'object', line: 5, rank: 0 }], does('appear'), [0, 1]).slice(1).join('\n'), '{+3}\n- a\n- b\n\n![](c.png) {+1:hide +3}\n\nd {+2}');
  // Words, and the same ones again.
  assert.equal(add('## S\n- a good word {+}', [{ on: 'words', line: 1, from: 4, to: 8 }], color('crimson')), '- a [good]{+crimson} word {+}');
  assert.equal(add('## S\n[a]{+} good [x]{+} word', [{ on: 'words', line: 1, from: 7, to: 11 }], color('teal')), '[a]{+1} [good]{+3:teal} [x]{+2} word');
  assert.equal(add('## S\n[a b]{red +} c', [{ on: 'words', line: 1, from: 1, to: 4 }], does('hide')), '[a b]{red + +hide} c');
  // Layers.
  assert.equal(add('## S\n![](a.svg)\n@ show A\n\ntext {+}', [{ on: 'layer', line: 1, name: 'B' }], does('appear')), '![](a.svg)\n@1 show A\n@3 show B\n\ntext {+2}');
  assert.equal(add('## S\n![](a.svg)', [{ on: 'layer', line: 1, name: 'Big one' }], does('hide')), '![](a.svg)\n@ hide Big one');
});

test('taking away, changing and moving animations', () => {
  const run = (source: string, act: (lines: string[], deck: ReturnType<typeof parse>) => string[]) => { const { lines, deck } = of(source); return act(lines, deck).slice(1).join('\n'); };
  const remove = (source: string, ...which: number[]) => run(source, (lines, deck) => removeAnimations(lines, deck, 0, which));
  const move = (source: string, which: number, to: Way | [number, number]) => run(source, (lines, deck) => moveAnimation(lines, deck, 0, which, to));
  assert.equal(remove('## S\n{+}\n- a [b]{+}\n- c {size=S +}', 0, 1, 2), '- a b\n- c {size=S}');
  assert.equal(remove('## S\na [b]{red +} {+2 +3:gray}', 0, 1), 'a [b]{red +}');
  assert.equal(remove('## S\n![](a.svg) {+} ![](b.svg) {+}\n@ show A', 0, 2), '![](a.svg) ![](b.svg) {+}');
  // The others stay on their clicks.
  assert.equal(remove('## S\n- a {+1}\n- b {+3}\n- c {+2}', 2), '- a {+}\n- b {+}\n- c');
  assert.equal(remove('## S\n![](a.mp4) {+ paused w=5}', 1), '![](a.mp4) {+ w=5}');
  assert.equal(run('## S\n- a {+}\n- b {+fade}', (lines, deck) => changeAnimation(lines, deck, 0, 1, { how: 'zoom' })), '- a {+}\n- b {+zoom}');
  assert.equal(run('## S\n- a {+red +2:hide}', (lines, deck) => changeAnimation(lines, deck, 0, 0, { color: 'normal' })), '- a {+normal +hide}');

  const three = '## S\n- a {+}\n- b {+}\n- c {+}';
  assert.equal(move(three, 2, 'sooner'), '- a {+1}\n- b {+2}\n- c {+2}');
  assert.equal(move(three, 1, 'then'), '- a {+1}\n- b {+1.1}\n- c {+2}');
  assert.equal(move(three, 0, 'then'), three.slice(5));
  assert.equal(move(three, 0, 'sooner'), three.slice(5));
  assert.equal(move(three, 2, 'later'), three.slice(5));
  assert.equal(move(three, 0, [3.5, 0]), '- a {+3}\n- b {+1}\n- c {+2}');
  assert.equal(move(three, 2, [0.5, 0]), '- a {+2}\n- b {+3}\n- c {+1}');
  assert.equal(move('## S\n- a {+1}\n- b {+1}\n- c {+1.1}', 1, 'then'), '- a {+1}\n- b {+1.2}\n- c {+1.1}');
  assert.equal(move('## S\n- a {+1}\n- b {+1.1}\n- c {+1.2}', 1, 'then'), '- a {+1}\n- b {+2}\n- c {+1.1}');
  // Back to something simple.
  assert.equal(move('## S\n- a {+1}\n- b {+1}', 1, 'later'), '- a {+}\n- b {+}');
  assert.equal(move('## S\n![](a.svg)\n@ show A\n\n![](b.mp4) {paused}', 1, [1, 1]), '![](a.svg)\n@1 show A\n\n![](b.mp4) {+1.1:play}');
});

test('one element per click', () => {
  const each = (source: string, line: number, rank?: number) => { const { lines, deck } = of(source); return oneByOne(lines, deck, 0, { line, ...(rank === undefined ? {} : { rank }) }).slice(1).join('\n'); };
  assert.equal(each('## S\n- a\n  - a1\n- b {size=S}', 1), '- a {+}\n  - a1\n- b {size=S +}');
  assert.equal(each('## S\n{+fade size=S}\nwhere:\n- a [b]{+2:red}', 1), '{size=S}\nwhere: {+fade}\n- a [b]{+red} {+fade}');
  // What came after the list still does, and what came with it is with the first one.
  assert.equal(each('## S\n- a {+ +crimson}\n- b\n- c', 1), '- a {+1 +4:crimson}\n- b {+2}\n- c {+3}');
  assert.equal(each('## S\n{+1}\n- a\n- b\n\nd {+1}\n\ne {+2}', 1), '- a {+1}\n- b {+2}\n\nd {+1}\n\ne {+3}');
  assert.equal(each('## S\na\nb\nc {+fade}', 1), 'a {+fade}\nb {+fade}\nc {+fade}');
  assert.equal(each('## S\na\nb {size=L}', 1), 'a\nb {size=L +}');
  assert.equal(each('## S\n| a |\n|---|\n| 1 |\n| 2 | {+}', 1), '| a |\n|---|\n| 1 | {+}\n| 2 | {+}');
});

test('objects that are not where they seem', () => {
  // The text under a picture, in the same block, is an object of its own.
  const { lines, deck } = of('## S\n![](a.svg)\nlegend\n\nb');
  assert.equal(group(lines, deck, 0, [{ line: 1 }, { line: 4 }]).slice(1).join('\n'), '{group=A}\n![](a.svg)\nlegend\n\nb {group=A}');
  assert.equal(group(lines, deck, 0, [{ line: 1, rank: 0 }, { line: 4 }]).slice(1).join('\n'), '![](a.svg) {group=A}\nlegend\n\nb {group=A}');
  // Braces between two lines of a text.
  const inner = of('## S\na\n{group=A}\nb\n\nc {group=A}');
  assert.equal(ungroup(inner.lines, inner.deck, 0, [{ line: 1 }]).slice(1).join('\n'), 'a\nb\n\nc');
});

test('words that can be animated', () => {
  const words = (source: string, line: number, from: number, to: number) => {
    const { lines, deck } = of(source);
    const [part] = partsOf(lines, deck.slides[0], [select(deck, lines, line, from)], [[line, from], [line, to]]);
    return part?.key === 'words' ? part.name : undefined;
  };
  assert.equal(words('## S\na good point', 1, 2, 7), 'good');
  // The whole of what is only half selected.
  assert.equal(words('## S\na **good** point', 1, 0, 6), 'a good');
  assert.equal(words('## S\nso $a + b$ grows', 1, 5, 7), 'a + b');
  assert.equal(words('## S\na <b>good</b> point', 1, 3, 9), undefined);
  assert.equal(words('## S\n| a | b |\n|---|---|\n| 1 | 2 |', 2, 1, 3), undefined);
  assert.equal(words('## S\na\n% note', 2, 2, 6), undefined);
});

test('groups', () => {
  const source = '## S\n- a {+}\n- b\n\n![](c.svg) {at=5,5 +fade}\n\n___ {+hide}\n\nd';
  const { lines, deck } = of(source);
  const chosen = [{ line: 1 }, { line: 4, rank: 0 }, { line: 6 }];
  const together = group(lines, deck, 0, chosen);
  // What an item does stays with it. The first one that appears counts, on the first object.
  assert.equal(together.slice(1).join('\n'), '{group=A +2:fade +3:hide}\n- a {+1}\n- b\n\n![](c.svg) {at=5,5 group=A}\n\n___ {group=A}\n\nd');
  assert.deepEqual(moments(together.join('\n')), ['2 appear:fade A', '3 hide A', '1 appear a']);
  const again = of(together.join('\n'));
  assert.equal(ungroup(again.lines, again.deck, 0, [{ line: 7 }]).slice(1).join('\n'), '{+2:fade +3:hide}\n- a {+1}\n- b\n\n![](c.svg) {at=5,5 +2:fade +3:hide}\n\n___ {+2:fade +3:hide}\n\nd');
  // One more object joins the group that is there. Another one has another name.
  // What one of them does several times is kept. What the others do meanwhile is not.
  const dims = of('## S\n![](a.png) {+1 +3:dim +4}\n\nb {+2:pale}');
  assert.equal(group(dims.lines, dims.deck, 0, [{ line: 1, rank: 0 }, { line: 3 }]).slice(1).join('\n'), '![](a.png) {group=A + +dim +}\n\nb {group=A}');
  assert.match(group(again.lines, again.deck, 0, [{ line: 1 }, { line: 5, rank: 0 }, { line: 7 }, { line: 9 }]).join('\n'), /\nd \{group=A\}$/);
  const other = of('## S\n![](a) {group=A} ![](b) {group=A} ![](c) ![](d)');
  assert.equal(group(other.lines, other.deck, 0, [{ line: 1, rank: 2 }, { line: 1, rank: 3 }])[1], '![](a) {group=A} ![](b) {group=A} ![](c) {group=B} ![](d) {group=B}');
  assert.equal(ungroup(other.lines, other.deck, 0, [{ line: 1, rank: 1 }])[1], '![](a) ![](b) ![](c) ![](d)');
  assert.deepEqual(group(other.lines, other.deck, 0, [{ line: 1, rank: 0 }]), other.lines);
});

test('what the panel proposes', () => {
  const source = '## S\n- a good [word]{+red}\n- b {+}\n\n![](c.svg) {group=A}\n@ show Wave\n\nd {group=A +}';
  const { lines, deck } = of(source);
  const parts = (line: number, from = 0, to = from, layers: string[] = []) =>
    partsOf(lines, deck.slides[0], [select(deck, lines, line, from)], [[line, from], [line, to]], layers).map(({ on, name, clips, aims, inks }) => [on, name, clips.map(({ which }) => which).join(), aims.length, inks.length]);
  assert.deepEqual(parts(1), [['item', 'a good word', '', 1, 1], ['object', '', '', 1, 1]]);
  assert.deepEqual(parts(1, 4, 9), [['words', 'good', '', 1, 1], ['item', 'a good word', '', 1, 1], ['object', '', '', 1, 1]]);
  assert.deepEqual(parts(1, 12)[0], ['words', 'word', '0', 1, 1]);
  assert.deepEqual(parts(2)[0], ['item', 'b', '1', 1, 1]);
  assert.deepEqual(parts(4, 0, 0, ['Wave', 'Grid']), [['group', 'A', '3', 1, 0], ['layer', 'Wave', '2', 1, 0], ['layer', 'Grid', '', 1, 0]]);
  assert.deepEqual(parts(5, 0, 0, ['Grid', 'Wave']).map(([on, name]) => [on, name]), [['layer', 'Wave'], ['group', 'A'], ['layer', 'Grid']]);
  const several = partsOf(lines, deck.slides[0], [select(deck, lines, 4), select(deck, lines, 7)], [[4, 0], [4, 0]]);
  assert.deepEqual(several.map(({ on, name, aims, inks }) => [on, name, aims, inks]), [['group', 'A', [{ on: 'object', line: 4, rank: 0 }], [{ on: 'object', line: 7 }]]]);
  assert.equal(partsOf(lines, deck.slides[0], [select(deck, lines, 1), select(deck, lines, 7)], [[1, 0], [1, 0]])[0]!.on, 'objects');
  // From the list of clicks to the text.
  const places = (which: number) => placesToChoose(lines, deck.slides[0]!, which).map(([[line, from], [, to]]) => [line, from, to]);
  assert.deepEqual([0, 1, 2, 3].map(places), [[[1, 10, 14]], [[2, 2, 2]], [[5, 0, 0]], [[4, 0, 0], [7, 0, 0]]]);
});

test('taking away an object of a group', () => {
  const left = (source: string, ...lines: number[]) => {
    const { lines: text, deck } = of(source);
    return removeObjects(text, deck, 0, lines.map((line) => ({ line }))).lines.slice(1).join('\n').trim();
  };
  // What made the group appear was written about it.
  assert.equal(left('## S\na {group=A +fade}\n\nb {group=A}\n\nc {group=A}', 1), 'b {group=A +fade}\n\nc {group=A}');
  assert.equal(left('## S\na {group=A +}\n\nb {group=A}\n\nc {group=A}', 3), 'a {group=A +}\n\nc {group=A}');
  // One object is not a group.
  assert.equal(left('## S\na {group=A +}\n\nb {group=A size=L}\n\nc {+}', 1), 'b {size=L +}\n\nc {+}');
  assert.equal(left('## S\na\n\nb {+2}\n\nc {+1}\n\nd {+3}', 1, 3), 'c {+}\n\nd {+}');
  assert.equal(left('## S\na\n\nb', 1, 3), '');
  const { lines, deck } = of('## S\na {group=A +}\n\n![](x.png) {group=A} ![](y.png) {group=A}\n\nb');
  assert.deepEqual(removeObjects(lines, deck, 0, [{ line: 1 }, { line: 3, rank: 0 }]).lines, ['## S', '![](y.png) {+}', '', 'b']);
  // A picture goes with the text that holds it.
  const both = of('## S\na\n![](x.png)\n\nb');
  assert.deepEqual(removeObjects(both.lines, both.deck, 0, [{ line: 1 }, { line: 2, rank: 0 }]).lines, ['## S', 'b']);
  // Behind the slides, nothing moves.
  const behind = of('## {recurring}\na {at=1,2}\n\nb {at=3,4}\n## S');
  assert.deepEqual(removeObjects(behind.lines, behind.deck, 0, [{ line: 1 }]).lines, ['## {recurring}', 'b {at=3,4}', '## S']);
});
