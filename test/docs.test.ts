import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from '../src/core/parse.ts';
import { attributesOf, settings } from '../src/core/suggest.ts';
import { fontNames } from '../src/core/fonts.ts';
import { transitions } from '../src/core/model.ts';
import { bullets, lookKeys, ownThemes } from '../src/core/themes.ts';

const page = readFileSync(new URL('../docs/syntax.md', import.meta.url), 'utf8');

test('the examples of the documentation are understood', () => {
  const examples = [...page.matchAll(/```tfiy\n([\s\S]*?)```/g)].map((found) => found[1]!);
  assert.equal(examples.length, 9);
  for (const example of examples) assert.deepEqual(parse(example).issues, []);
});

test('the demo is understood', () => {
  assert.deepEqual(parse(readFileSync(new URL('../examples/demo/Demo.slides', import.meta.url), 'utf8')).issues, []);
});

test('the documentation is complete', () => {
  const missing = [...settings.map((one) => `${one}:`), ...Object.values(attributesOf).flat(), ...ownThemes.keys(), ...fontNames, ...transitions, ...lookKeys, ...Object.keys(bullets)].filter((one) => !page.includes(`\`${one}`));
  assert.deepEqual(missing, []);
});
