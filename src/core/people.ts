// What the commands do to the authors, to the places where they work, and to the logos: lines in, lines out.
import { caret, cut, lineOfSetting, put, setDrawn, setSetting, type Result } from './edit.ts';
import { plain } from './inline.ts';
import { isDisplay, logosOf, type Author, type Deck, type Lab } from './model.ts';
import { parse, trailing } from './parse.ts';
import type { Selected } from './select.ts';

const clean = (name: string): string => name.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
/** What can name an affiliation in short. */
export const cleanKey = (key: string): string => {
  const short = clean(key.replace(/["=,]/g, ' '));
  return short === 'speaker' ? 'Speaker' : short;
};

function authorLine({ name, labs, speaker }: Omit<Author, 'line'>): string {
  const said = [...labs.map((key) => (/\s/.test(key) ? `"${key}"` : key)), ...(speaker ? ['speaker'] : [])];
  return `author: ${name}${said.length ? ` {${said.join(' ')}}` : ''}`;
}
const labLine = ({ key, name }: Omit<Lab, 'line'>): string => `affiliation: ${key}${name === key ? '' : ` = ${name}`}`;

/** Writes settings after the line `after`, or after all the others. */
function insert(lines: string[], block: string[], after?: number): Result {
  const at = (after ?? lineOfSetting(lines, '').last) + 1;
  if (!at) return { lines: put(lines, 0, block).lines, select: caret(block.length - 1, 0) };
  return { lines: lines.toSpliced(at, 0, ...block), select: caret(at + block.length - 1, 0) };
}

/** `A. One, B. Two and C. Three`. */
export const namesIn = (text: string): string[] => text.replace(/\^[^\s^]+\^|\$[^$]*\$/g, '').replace(/\s+(?:and|et)\s+/gi, ',').split(/[,;&\n]/).map(clean).filter((name) => plain(name));

// ---------------------------------------------------------------- the authors

/** From `authors: **A**, B` to one line for each. The one in bold is the speaker. */
export function listAuthors(lines: string[], deck: Deck): Result {
  const { value, line } = deck.authors;
  if (line === undefined || deck.people.length || isDisplay(value)) return { lines };
  const [lab] = deck.labs;
  const people = namesIn(value).map((name) => ({ name: plain(name), labs: lab && deck.labs.length === 1 ? [lab.key] : [], speaker: /\*\*|<b>|<u>/.test(name) }));
  if (people.length < 2 || people.every((one) => one.speaker)) people.forEach((one) => (one.speaker = false));
  const attributes = trailing.exec(lines[line]!)?.[0].trim();
  return { lines: lines.toSpliced(line, 1, ...people.map(authorLine), ...(attributes ? [`authors: names ${attributes}`] : [])), select: caret(line, 0) };
}

/** After the others. If there is only one place to work, they work there. */
export function addAuthors(before: string[], old: Deck, text: string): Result {
  const { lines } = listAuthors(before, old);
  const { people, labs } = lines === before ? old : parse(lines.join('\n'), old.themes);
  const news = [...new Set(namesIn(text).map(plain))].filter((name) => !people.some((one) => plain(one.name) === name));
  if (!news.length) return { lines };
  const block = news.map((name) => authorLine({ name, labs: labs.length === 1 ? [labs[0]!.key] : [], speaker: false }));
  return insert(lines, block, people.at(-1)?.line ?? (labs[0] && labs[0].line - 1));
}

export function changeAuthor(lines: string[], { people }: Deck, at: number, change: Partial<Omit<Author, 'line'>>): Result {
  const one = people[at];
  if (!one) return { lines };
  const next = { ...one, ...change };
  next.name = clean(next.name) || one.name;
  const text = lines.with(one.line, authorLine(next));
  // One speaker at a time.
  if (change.speaker) for (const other of people) if (other !== one && other.speaker) text[other.line] = authorLine({ ...other, speaker: false });
  return { lines: text, select: caret(one.line, 0) };
}

/** The lines stay where they are: the authors go from one to the other. */
export function moveAuthor(lines: string[], { people }: Deck, from: number, to: number): Result {
  if (!people[from] || !people[to]) return { lines };
  const text = [...lines];
  people.toSpliced(from, 1).toSpliced(to, 0, people[from]).forEach((one, k) => (text[people[k]!.line] = lines[one.line]!));
  return { lines: text, select: caret(people[to].line, 0) };
}

export function removeAuthor(lines: string[], { people }: Deck, at: number): Result {
  const one = people[at];
  return one ? { lines: cut(lines, one.line), select: caret(Math.max(0, one.line - 1), 0) } : { lines };
}

// ---------------------------------------------------------------- where they work

/** `Laboratoire de physique (LP), Paris` is LP; without an acronym, its initials. */
export function keyFor(name: string, taken: string[]): string {
  const words = name.split(/[,;(]/)[0]!.normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\d][\p{L}\d-]*/gu) ?? [];
  const isAcronym = (word = '') => /^\p{Lu}[\p{Lu}\d-]{1,9}$/u.test(word);
  const initials = words.filter((word) => word.length > 3 || /^\p{Lu}/u.test(word)).map((word) => word[0]!.toUpperCase());
  const said = /\(([^()\s]+)\)/.exec(name)?.[1];
  const base = isAcronym(said) ? said! : isAcronym(words[0]) ? words[0]! : initials.length > 1 ? initials.join('').slice(0, 8) : cleanKey(words.join(' ')) || '?';
  let key = base;
  for (let k = 2; taken.includes(key); k++) key = `${base}${k}`;
  return key;
}

/** `LPC = Laboratoire de…`, or only its name. A single author works there. */
export function addLab(lines: string[], { people, labs }: Deck, text: string): Result {
  const [, said, full] = /^([^=]*)=(.*)$/.exec(text) ?? [];
  const name = clean(full ?? text);
  const known = [...labs, ...people.flatMap((one) => one.labs.map((key) => ({ key })))].map((one) => one.key);
  const key = cleanKey(said ?? '') || (name && keyFor(name, known));
  if (!key || labs.some((one) => one.key === key)) return { lines };
  const [only] = people;
  const start = people.length === 1 && !only!.labs.length ? lines.with(only!.line, authorLine({ ...only!, labs: [key] })) : lines;
  return insert(start, [labLine({ key, name: name || key })], labs.at(-1)?.line ?? people.at(-1)?.line);
}

/** Another key goes to the authors too. */
export function changeLab(lines: string[], deck: Deck, key: string, change: { key?: string; name?: string }): Result {
  const { people, labs } = deck;
  const one = labs.find((lab) => lab.key === key);
  const next = { key: cleanKey(change.key ?? '') || key, name: clean(change.name ?? one?.name ?? '') };
  if (next.key !== key && labs.some((lab) => lab.key === next.key)) return { lines };
  // Without a name of its own, the name was the key.
  if (!next.name || (change.name === undefined && one?.name === key)) next.name = next.key;
  const text = [...lines];
  for (const author of people) if (author.labs.includes(key) && next.key !== key) text[author.line] = authorLine({ ...author, labs: [...new Set(author.labs.map((lab) => (lab === key ? next.key : lab)))] });
  if (!one) return insert(text, [labLine(next)], labs.at(-1)?.line ?? people.at(-1)?.line);
  text[one.line] = labLine(next);
  return { lines: text, select: caret(one.line, 0) };
}

export function removeLab(lines: string[], { people, labs }: Deck, key: string): Result {
  const text = [...lines];
  for (const author of people) if (author.labs.includes(key)) text[author.line] = authorLine({ ...author, labs: author.labs.filter((lab) => lab !== key) });
  const one = labs.find((lab) => lab.key === key);
  return one ? { lines: cut(text, one.line), select: caret(Math.max(0, one.line - 1), 0) } : { lines: text };
}

// ---------------------------------------------------------------- the logos, and what is selected

export const setLogos = (lines: string[], names: string[]): Result => setDrawn(lines, 'logos', { value: names.join(', ') });
export const addLogos = (lines: string[], deck: Deck, names: string[]): Result => (names.length ? setLogos(lines, [...new Set([...logosOf(deck), ...names])]) : { lines });
export const moveLogo = (lines: string[], deck: Deck, from: number, to: number): Result => {
  const all = logosOf(deck);
  return setLogos(lines, all.toSpliced(from, 1).toSpliced(to, 0, all[from]!));
};

/** Takes the selected author or affiliation away, or the whole block. */
export function removeDrawn(lines: string[], deck: Deck, { drawn, author, lab }: Selected): Result {
  if (author) return removeAuthor(lines, deck, deck.people.findIndex((one) => one.line === author.line));
  if (lab) return removeLab(lines, deck, lab.key);
  if (!drawn) return { lines };
  const isText = drawn.name === 'event' || drawn.name === 'logos' || (drawn.name === 'authors' && !deck.people.length);
  return isText ? { lines: setSetting(lines, drawn.name, ''), select: caret(Math.max(0, drawn.line! - 1), 0) } : setDrawn(lines, drawn.name, { value: 'off' });
}
