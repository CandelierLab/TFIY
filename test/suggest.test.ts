import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggest } from '../src/core/suggest.ts';

/** `¦` is the cursor. Returns what is wanted, and what is already typed. */
const at = (text: string) => {
  const lines = text.split('\n');
  const line = lines.findIndex((one) => one.includes('¦'));
  const character = lines[line]!.indexOf('¦');
  lines[line] = lines[line]!.replace('¦', '');
  const found = suggest(lines, line, character);
  if (!found) return undefined;
  const { from, to, ...rest } = found;
  return { ...rest, typed: lines[line]!.slice(from, to) };
};

test('objects and settings', () => {
  assert.deepEqual(at('## A\n\n/im¦'), { kind: 'object', settings: false, typed: '/im' });
  assert.deepEqual(at('title: A\n/¦'), { kind: 'object', settings: true, typed: '/' });
  assert.deepEqual(at('title: A\nth¦'), { kind: 'setting', typed: 'th' });
  assert.deepEqual(at('theme: na¦vy'), { kind: 'value', of: 'theme', typed: 'navy' });
  assert.deepEqual(at('logos: a.png, b¦'), { kind: 'value', of: 'logos', typed: 'b' });
  assert.deepEqual(at('numbers: ¦x/N {at=1,2}'), { kind: 'value', of: 'numbers', typed: 'x/N' });
  assert.deepEqual(at('numbers: x/N {at=1,2 ¦}'), { kind: 'attribute', on: 'numbers', present: ['at'], typed: '' });
  assert.deepEqual(at('progress: on {color=re¦}'), { kind: 'value', of: 'color', typed: 're' });
  assert.equal(at('## A\n\nth¦'), undefined);
  assert.equal(at('## A\n\n1/2¦'), undefined);
  assert.equal(at('% /¦'), undefined);
});

test('files, works, sizes and layers', () => {
  assert.deepEqual(at('## A\n![](fi¦sh.png) {w=4}'), { kind: 'media', typed: 'fish.png' });
  assert.deepEqual(at('## A\n![](fi¦sh (1).png) ![](b (2).png)'), { kind: 'media', typed: 'fish (1).png' });
  assert.deepEqual(at('## A\n![](fish (1)¦'), { kind: 'media', typed: 'fish (1)' });
  assert.deepEqual(at('## A\na [@pa¦]'), { kind: 'work', typed: 'pa' });
  assert.deepEqual(at('## A\na [@park; @¦]'), { kind: 'work', typed: '' });
  assert.deepEqual(at('## A\ncite: a2, b¦'), { kind: 'work', typed: 'b' });
  assert.equal(at('## A\nme@home¦'), undefined);
  assert.deepEqual(at('## A\n||| 1/¦'), { kind: 'share', first: true, typed: '1/' });
  assert.deepEqual(at('## A\n--- first f¦ {top}'), { kind: 'share', first: false, typed: 'f' });
  assert.deepEqual(at('## A\n![](a.svg)\n@¦'), { kind: 'layer', src: 'a.svg', verb: false, typed: '' });
  assert.deepEqual(at('## A\n![](a.svg)\n@ show X\n@ show Big fi¦'), { kind: 'layer', src: 'a.svg', verb: true, typed: 'Big fi' });
  assert.deepEqual(at('## A\n![](a.svg)\n@ show X, ¦'), { kind: 'layer', src: 'a.svg', verb: true, typed: '' });
  assert.equal(at('## A\ntext\n@¦'), undefined);
});

test('attributes', () => {
  const on = (text: string) => at(text) as { on?: string; present?: string[]; typed: string };
  assert.deepEqual(on('## A {¦}'), { kind: 'attribute', on: 'slide', present: [], typed: '' });
  assert.equal(on('# A {¦}').on, 'section');
  assert.equal(on('## A\n||| 1/3 {¦}').on, 'container');
  assert.equal(on('--- first {top ¦}').on, 'container');
  assert.equal(on('a\n![](f.png) {¦}').on, 'picture');
  assert.equal(on('a\n![](f.png) ![](f.mp4) {¦}').on, 'video');
  assert.equal(on('a\n- b {¦}').on, 'item');
  assert.equal(on('a\n| b | c | {¦}').on, 'item');
  assert.equal(on('a\nb {¦}').on, 'text');
  assert.equal(on('{¦').on, 'text');
  assert.equal(on('a\n\n___ {¦').on, 'horizontal');
  assert.equal(on('a\n\n| {¦').on, 'vertical');
  assert.deepEqual(at('a\n\n| {color=cr¦}'), { kind: 'value', of: 'color', typed: 'cr' });
  assert.deepEqual(on('a\nb {w=4 +fade s¦}'), { kind: 'attribute', on: 'text', present: ['w', '+fade'], typed: 's' });
  assert.deepEqual(on('## A {bg="Maze co¦mplex.mp4" hide}'), { kind: 'value', of: 'bg', typed: '"Maze complex.mp4"' });
  assert.deepEqual(at('## A {theme=¦}'), { kind: 'value', of: 'theme', typed: '' });
  assert.deepEqual(at('a\nb [c]{¦}'), { kind: 'color', present: [], typed: '' });
  assert.deepEqual(at('a\nb {group=¦}'), { kind: 'value', of: 'group', typed: '' });
});

test('animations', () => {
  assert.deepEqual(at('a\n- b {+1 +¦}'), { kind: 'attribute', on: 'item', present: ['+1'], typed: '+' });
  assert.deepEqual(at('a\n- b {+2:cr¦}'), { kind: 'effect', on: 'item', typed: 'cr' });
  assert.deepEqual(at('a\n![](f.mp4) {w=4 +2.1:¦}'), { kind: 'effect', on: 'video', typed: '' });
  assert.deepEqual(at('a\nb [c]{red +2:fa¦de}'), { kind: 'effect', on: 'text', typed: 'fade' });
  assert.deepEqual(at('a\nb [c]{red +¦}'), { kind: 'color', present: ['red'], typed: '+' });
  assert.deepEqual(at('## A\n![](a.svg)\n@2¦'), { kind: 'layer', src: 'a.svg', verb: false, typed: '' });
  assert.deepEqual(at('## A\n![](a.svg)\n@2.1 show A, hide B¦'), { kind: 'layer', src: 'a.svg', verb: true, typed: 'B' });
});

test('braces of equations and of HTML', () => {
  assert.equal(at('a\n$\\frac {¦}$'), undefined);
  assert.equal(at('a\n$$\nx {¦}\n$$'), undefined);
  assert.equal(at('a\n\n<style>\n.b {¦}'), undefined);
  assert.equal((at('a\n$x$ b {¦}') as { on: string }).on, 'text');
  assert.equal((at('a\n$$ x $$ {¦}') as { on: string }).on, 'text');
});
