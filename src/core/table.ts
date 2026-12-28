// Tables: cells between | on each line.
import type { TablePart } from './model.ts';

/** The cells of a line, and where each one starts. A | inside math or code, or after a \, is not a border. */
export function cellsOf(line: string): { text: string; from: number; to: number }[] {
  const cells: { text: string; from: number; to: number }[] = [];
  let from = line.indexOf('|') + 1;
  let inside = '';
  for (let at = from; at <= line.length; at++) {
    const one = line[at];
    if (one === '\\') at++;
    else if (one === '|' && !inside) {
      cells.push({ text: line.slice(from, at).trim(), from, to: at });
      from = at + 1;
    } else if ((one === '$' || one === '`') && (inside === one || (!inside && line.indexOf(one, at + 1) > 0))) inside = inside ? '' : one;
  }
  // The last border can be missing.
  if (line.slice(from).trim()) cells.push({ text: line.slice(from).trim(), from, to: line.length });
  return cells;
}

export type Align = '' | 'left' | 'center' | 'right';
/** `|---|:-:|--:|`, under the titles. */
export const isRule = (cells: string[]): boolean => cells.length > 0 && cells.every((one) => /^:?-+:?$/.test(one));
export const alignOf = (cell: string): Align => (/^:-*:$/.test(cell) ? 'center' : cell.endsWith(':') ? 'right' : cell.startsWith(':') ? 'left' : '');

export type TableAction = 'next' | 'previous' | 'addRow' | 'addColumn' | 'removeRow' | 'removeColumn' | Exclude<Align, ''>;

/** The text of a table, its columns in line. */
export function writeTable(rows: { cells: string[]; end?: string }[], header: boolean, align: Align[]): string[] {
  const width = Math.max(...rows.map((row) => row.cells.length));
  const size = Array.from({ length: width }, (_, k) => Math.max(3, ...rows.map((row) => [...(row.cells[k] ?? '')].length)));
  const pad = (text: string, k: number) => {
    const room = size[k]! - [...text].length;
    const left = align[k] === 'right' ? room : align[k] === 'center' ? Math.floor(room / 2) : 0;
    return ' '.repeat(left) + text + ' '.repeat(room - left);
  };
  const lines = rows.map(({ cells, end }) => `|${size.map((_, k) => ` ${pad(cells[k] ?? '', k)} |`).join('')}${end ? ` ${end}` : ''}`);
  const rule = `|${size.map((one, k) => ` ${align[k] === 'left' || align[k] === 'center' ? ':' : '-'}${'-'.repeat(one - 2)}${align[k] === 'right' || align[k] === 'center' ? ':' : '-'} |`).join('')}`;
  return header || align.some(Boolean) ? lines.toSpliced(header ? 1 : 0, 0, rule) : lines;
}

/** Changes the table around the cell at this place. Returns its lines, and the cell to select. */
export function editTable(lines: string[], part: TablePart, line: number, character: number, action: TableAction): { lines: string[]; line: number; from: number; to: number } {
  const rows = part.rows.map(({ line: at, cells }) => ({ line: at, cells: [...cells], end: /(\{[^{}]*\})\s*$/.exec(lines[at]!)?.[1] }));
  const align = [...part.align];
  const width = Math.max(...rows.map((row) => row.cells.length));
  rows.forEach((row) => row.cells.push(...Array<string>(width - row.cells.length).fill('')));
  let row = Math.max(0, rows.findLastIndex((one) => one.line <= line));
  let column = Math.max(0, Math.min(width, cellsOf(lines[rows[row]!.line]!).filter((cell) => cell.from <= character).length) - 1);
  switch (action) {
    case 'addRow':
      rows.splice(++row, 0, { line: -1, cells: Array<string>(width).fill(''), end: undefined });
      column = 0;
      break;
    case 'addColumn':
      column++;
      rows.forEach((one) => one.cells.splice(column, 0, ''));
      align.splice(column, 0, align[column - 1] ?? '');
      break;
    case 'removeRow':
      if (rows.length > 1) rows.splice(row, 1);
      row = Math.min(row, rows.length - 1);
      break;
    case 'removeColumn':
      if (width > 1) rows.forEach((one) => one.cells.splice(column, 1));
      if (width > 1) align.splice(column, 1);
      column = Math.min(column, rows[0]!.cells.length - 1);
      break;
    case 'next':
    case 'previous': {
      const cell = row * width + column + (action === 'next' ? 1 : -1);
      if (cell >= rows.length * width) rows.push({ line: -1, cells: Array<string>(width).fill(''), end: undefined });
      [row, column] = [Math.floor(Math.max(0, cell) / width), Math.max(0, cell) % width];
      break;
    }
    default:
      for (let k = 0; k <= column; k++) align[k] ??= '';
      align[column] = align[column] === action ? '' : action;
  }
  const text = writeTable(rows, part.header, align);
  const at = row + (text.length > rows.length && (!part.header || row > 0) ? 1 : 0);
  const cell = cellsOf(text[at]!)[column]!;
  const content = cell.text ? text[at]!.indexOf(cell.text, cell.from) : cell.from + 1;
  return { lines: [...lines.slice(0, part.line), ...text, ...lines.slice(part.end + 1)], line: part.line + at, from: content, to: content + cell.text.length };
}
