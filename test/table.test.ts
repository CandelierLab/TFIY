import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TablePart } from '../src/core/model.ts';
import { linesOf, parse } from '../src/core/parse.ts';
import { render } from '../src/core/render.ts';
import { cellsOf, editTable, type TableAction } from '../src/core/table.ts';

const source = `## T
| Species | $|x|$ |
|---|--:|
| a | 1 |
| \`a|b\` \\| c | 22 | {+}`;
const tableOf = (text: string) => {
  const [group] = parse(text).slides[0]!.cell.groups;
  return group!.parts[0] as TablePart;
};

test('cells', () => {
  assert.deepEqual(cellsOf('| a | $|x|$ | `b|c` | d \\| e').map((cell) => cell.text), ['a', '$|x|$', '`b|c`', 'd \\| e']);
  assert.deepEqual(cellsOf('| a | $5 | $6 |').length, 2); // Between two $, a formula.
  assert.deepEqual(cellsOf('| a | $5 |').map((cell) => cell.text), ['a', '$5']);
  assert.deepEqual(cellsOf('| | |').map((cell) => cell.text), ['', '']);
});

test('a table', () => {
  const table = tableOf(source);
  assert.deepEqual([table.header, table.align, table.rows.map((row) => row.cells)], [true, ['', 'right'], [['Species', '$|x|$'], ['a', '1'], ['`a|b` \\| c', '22']]]);
  assert.deepEqual([table.line, table.end, table.rows[2]!.attrs.steps?.map(({ does, click }) => [does, click])], [1, 4, [['appear', 1]]]);
  assert.deepEqual(parse(source).issues, []);
  const html = render(parse('## T\n| a | b |\n|---|:-:|\n| 1 |\n\n| no | title |'), () => ({ issue: 'file-missing' })).slides[0]!;
  assert.match(html, /<table data-line="1"><thead><tr data-line="1"><th>a<\/th><th style="text-align:center">b<\/th><\/tr><\/thead><tbody><tr data-line="3"><td>1<\/td><td style="text-align:center"><\/td><\/tr><\/tbody><\/table>/);
  assert.match(html, /<table data-line="5"><tbody><tr data-line="5"><td>no<\/td>/);
});

test('changing a table', () => {
  const lines = linesOf(source);
  const act = (action: TableAction, line: number, character: number, from = lines) => {
    const { lines: text, line: at, from: start, to } = editTable(from, tableOf(from.join('\n')), line, character, action);
    return [text.slice(1).join('\n'), text[at]!.slice(start, to), at];
  };
  assert.deepEqual(act('next', 1, 3), ['| Species    | $|x|$ |\n| ---------- | ----: |\n| a          |     1 |\n| `a|b` \\| c |    22 | {+}', '$|x|$', 1]);
  assert.equal(act('next', 1, 14)[1], 'a');
  const small = ['## T', '| a | b |', '| c | d |'];
  assert.deepEqual(act('next', 2, 8, small), ['| a   | b   |\n| c   | d   |\n|     |     |', '', 3]);
  assert.deepEqual(act('previous', 1, 2, small), ['| a   | b   |\n| c   | d   |', 'a', 1]);
  assert.deepEqual(act('addColumn', 1, 2, small), ['| a   |     | b   |\n| c   |     | d   |', '', 1]);
  assert.deepEqual(act('removeColumn', 2, 6, small), ['| a   |\n| c   |', 'c', 2]);
  assert.deepEqual(act('removeRow', 1, 2, small), ['| c   | d   |', 'c', 1]);
  assert.deepEqual(act('addRow', 1, 2, small), ['| a   | b   |\n|     |     |\n| c   | d   |', '', 2]);
  assert.deepEqual(act('center', 1, 6, small), ['| --- | :-: |\n| a   |  b  |\n| c   |  d  |', 'b', 2]);
});
