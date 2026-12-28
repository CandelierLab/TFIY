import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restack } from '../src/core/edit.ts';
import { parse } from '../src/core/parse.ts';
import { render } from '../src/core/render.ts';
import { nextTo, pass, type Layer } from '../src/preview/stack.ts';

const free = (z = 0): Layer => ({ z, free: true });
const flow = (z = 0): Layer => ({ z, free: false });
const levels = (layers: Layer[], mine: number, others: number[], way: 1 | -1) => [...(pass(layers, mine, others, way, () => true) ?? [])];

test('one object goes past another', () => {
  // The last one is over the others.
  assert.deepEqual(levels([free(), free()], 0, [1], 1), [[0, 1]]);
  assert.deepEqual(levels([free(), free()], 1, [0], -1), [[1, -1]]);
  assert.deepEqual(levels([free(), free()], 1, [0], 1), []);
  // Back where it was: nothing to write any more.
  assert.deepEqual(levels([free(1), free()], 0, [1], -1), [[0, 0]]);
  // Under a text in the flow, and over it again.
  assert.deepEqual(levels([flow(), free()], 1, [0], -1), [[1, -1]]);
  assert.deepEqual(levels([flow(), free(-1)], 1, [0], 1), [[1, 0]]);
  // A picture in the flow over a text placed by hand.
  assert.deepEqual(levels([flow(), free()], 0, [1], 1), [[0, 1]]);
  // Only the next one counts: past the first of two, and still under the second.
  assert.deepEqual(levels([free(), free(1), free(3)], 0, [1, 2], 1), [[0, 2]]);
  assert.deepEqual(levels([free(), free(1), free(3)], 0, [2], 1), [[0, 4]]);
  // No level left between two others: they move.
  assert.deepEqual(levels([free(), free(), free()], 2, [0, 1], -1), [[1, 1]]);
  // The texts of the flow are one: a picture goes under all of them, with the title, whatever the number of the slide.
  assert.deepEqual(levels([{ ...flow(), fixed: true }, flow(), flow(), free(), { ...flow(), fixed: true }], 3, [0, 1, 2], -1), [[3, -1]]);
  assert.deepEqual(levels([flow(), flow(), free(-1)], 2, [0, 1], 1), [[2, 0]]);
  // The number of the slide cannot move, and it is not in the way of what it does not overlap.
  assert.deepEqual([...pass([flow(), free(), free(), { ...free(), fixed: true }], 2, [0, 1], -1, () => false)!], [[1, 1]]);
});

test('what overlaps keeps its order, whatever the levels', () => {
  let seed = 7;
  const any = (count: number) => Math.floor(((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296) * count);
  let moves = 0;
  let wrong = 0;
  for (let round = 0; round < 20000; round++) {
    const count = 3 + any(6);
    // The title and the number cannot move.
    const isFixed = (k: number) => k === 0 || k === count - 1;
    const layers = Array.from({ length: count }, (_, k): Layer => (isFixed(k) ? { z: 0, free: !!k && !!any(2), fixed: true } : { z: any(5) - 2, free: !!any(2) }));
    const mine = 1 + any(count - 2);
    const met = layers.map(() => layers.map(() => !!any(2)));
    const meet = (a: number, b: number) => met[Math.min(a, b)]![Math.max(a, b)]!;
    const others = [...layers.keys()].filter((k) => k !== mine && meet(k, mine));
    const way = any(2) ? 1 : -1;
    const next = nextTo(layers, mine, others, way);
    const moved = pass(layers, mine, others, way, meet);
    assert.equal(moved === undefined, next === undefined);
    if (!moved) continue;
    moves++;
    const now = layers.map((one, k) => ({ ...one, z: moved.get(k) ?? one.z }));
    const says = JSON.stringify([layers, mine, others, way, now]);
    const above = (all: Layer[], a: number, b: number) => (all[a]!.z - all[b]!.z || Number(all[a]!.free) - Number(all[b]!.free) || a - b) > 0;
    assert.ok(moved.size && ![...moved.keys()].some(isFixed), says);
    for (const a of layers.keys()) {
      if (a === mine) continue;
      for (const b of layers.keys()) if (a < b && b !== mine && meet(a, b) && !isFixed(a) && !isFixed(b)) assert.equal(above(now, a, b), above(layers, a, b), says);
      if (!others.includes(a)) continue;
      const isPassed = a === next || (layers[mine]!.free && !layers[a]!.free && !layers[next!]!.free && layers[a]!.z === layers[next!]!.z);
      const isRight = above(now, mine, a) === (isPassed ? way > 0 : above(layers, mine, a));
      if (isFixed(a) && a !== next) wrong += Number(!isRight);
      else assert.ok(isRight, says);
    }
  }
  assert.ok(moves > 5000);
  // Sometimes, there is no other way.
  assert.ok(wrong < moves / 20, String(wrong / moves));
});

test('levels in the text', () => {
  const write = (source: string, ...changes: Parameters<typeof restack>[2]) => restack(source.split('\n'), parse(source), changes).join('\n');
  assert.equal(write('## A\n\nText\n\n![](a.svg) {at=1,2}', { line: 4, rank: 0, z: -1 }), '## A\n\nText\n\n![](a.svg) {at=1,2 z=-1}');
  assert.equal(write('## A\n\nText {z=2}\n\n![](a.svg) {at=1,2 z=1}', { line: 4, rank: 0, z: 0 }, { line: 2, z: 1 }), '## A\n\nText {z=1}\n\n![](a.svg) {at=1,2}');
  // Several lines: above them, and the lines that follow are still found.
  assert.equal(write('## A\n\n- one\n- two\n\n![](a.svg) ![](b.svg)', { line: 2, z: 1 }, { line: 5, rank: 1, z: 2 }, { line: 5, rank: 0, z: 1 }), '## A\n\n{z=1}\n- one\n- two\n\n![](a.svg) {z=1} ![](b.svg) {z=2}');
  // A group placed by hand is a whole.
  assert.equal(write('## A\n\n{at=5,5}\n![](a.svg)\nText', { line: 2, z: 1 }), '## A\n\n{at=5,5 z=1}\n![](a.svg)\nText');
  assert.equal(write('event: Here\n\n## A {cover}', { line: -1, setting: 'hosts', z: 1 }, { line: 0, setting: 'event', z: -1 }), 'event: Here {z=-1}\nhosts: on {z=1}\n\n## A {cover}');
});

test('levels on the slide', () => {
  const body = (source: string) => /<div class="body">(.*)<\/div><\/section>/.exec(render(parse(`numbers: off\n\n## A\n\n${source}`), (name) => ({ url: name })).slides[0]!)![1]!;
  assert.match(body('Text {z=1}'), /<p class="raised" style="--z:1"/);
  assert.match(body('![](a.svg) {at=1,2 z=-1}'), /<img class="free raised" style="left:1%;top:2%;--z:-1"/);
  assert.match(body('{z=2}\n- a\n- b'), /<div class="group raised" style="--z:2"/);
  assert.match(body('___ {z=2 color=red}'), /class="rule raised" style="color:red;--z:2"/);
  assert.ok(!body('Text {z=0}').includes('raised'));
  assert.deepEqual(parse('## A\n\nText {z=1.5}').issues.map(({ code }) => code), ['attribute']);
  assert.match(render(parse('numbers: on {z=1}\n\n## A'), () => ({ issue: 'file-missing' })).slides[0]!, /class="number" style="[^"]*--z:1"/);
});
