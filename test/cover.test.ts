import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { initialsOf } from '../src/core/cover.ts';
import { addCover, setAttributes, setDrawn, settingsOf, type Result } from '../src/core/edit.ts';
import type { FindMedia } from '../src/core/html.ts';
import { displayOf, labsOf, logosOf } from '../src/core/model.ts';
import { parse } from '../src/core/parse.ts';
import { addAuthors, addLab, addLogos, changeAuthor, changeLab, keyFor, listAuthors, moveAuthor, moveLogo, namesIn, removeAuthor, removeDrawn, removeLab } from '../src/core/people.ts';
import { render } from '../src/core/render.ts';
import { select } from '../src/core/select.ts';
import { createTalk, followName, readTalk, setPortrait } from '../src/extension/files.ts';
import { MediaFolder } from '../src/extension/media.ts';

const source = `title: Mazes
author: Camille Durand {LPC speaker}
author: Noé Martin {IML, LPC}
author: Paul
affiliation: LPC = Laboratoire de physique, Paris
affiliation: IML = Institut des milieux littoraux
affiliation: Other
logos: a.svg, b.svg

## Mazes {cover}`;
const lines = source.split('\n');
const deck = parse(source);
const find: FindMedia = (name, portrait) => (portrait ? (name === 'Camille Durand' || name === 'LPC' ? { url: `${portrait}/${name}` } : { issue: 'file-missing' }) : { url: name });
const cover = (text: string) => /<div class="about">.*<\/div>(?=<\/section>)/.exec(render(parse(text), find).slides[0]!)![0];
const codes = (text: string) => parse(text).issues.map(({ code, line }) => [code, line]);

test('authors and affiliations', () => {
  assert.deepEqual(deck.people, [
    { line: 1, name: 'Camille Durand', labs: ['LPC'], speaker: true },
    { line: 2, name: 'Noé Martin', labs: ['IML', 'LPC'], speaker: false },
    { line: 3, name: 'Paul', labs: [], speaker: false },
  ]);
  assert.deepEqual(deck.labs.map(({ key, name }) => [key, name]), [['LPC', 'Laboratoire de physique, Paris'], ['IML', 'Institut des milieux littoraux'], ['Other', 'Other']]);
  // Numbered as they come. Nobody works in the last one.
  assert.deepEqual([labsOf(deck).map((one) => one.key), displayOf(deck), logosOf(deck), deck.issues], [['LPC', 'IML'], 'names', ['a.svg', 'b.svg'], []]);
  assert.deepEqual(parse('author: A {"Two words" "B, C", D}').people[0]!.labs, ['Two words', 'B, C', 'D']);
  assert.deepEqual(codes('author: A {X}\nauthors: A, B\nhosts: 3\nauthors: photos {w=3 at=1,2 thick=2}\n\n## S'), [['hosts', 2], ['attribute', 3], ['affiliation', 0]]);
  assert.deepEqual(codes('author: A\nauthors: A, B'), [['authors', 1]]);
});

test('the authors on the cover', () => {
  assert.equal(
    cover(source),
    '<div class="about"><div class="authors by-names" data-line="-1" data-setting="authors"><p><span class="orator" data-line="1">Camille Durand<sup>1</sup></span>, <span data-line="2">Noé Martin<sup>1,2</sup></span>, <span data-line="3">Paul</span></p>' +
      '<p class="labs"><span data-line="4"><sup>1</sup> Laboratoire de physique, Paris</span><span data-line="5"><sup>2</sup> Institut des milieux littoraux</span></p></div>' +
      '<div class="signs both apart"><div class="hosts" data-line="-1" data-setting="hosts"><img src="logos/LPC" alt="Laboratoire de physique, Paris"></div><div class="logos" data-line="7" data-setting="logos"><img src="a.svg" alt=""><img src="b.svg" alt=""></div></div></div>',
  );
  const photos = cover(`authors: photos {square size=L}\nhosts: off\n${source}`);
  assert.match(photos, /class="authors by-photos" style="font-size:1.25em" data-line="0" .*<div class="team square" style="--columns:3;--rows:1"><figure class="orator" data-line="3"><img class="face" src="authors\/Camille Durand" alt=""><figcaption>Camille Durand<sup>1<\/sup><\/figcaption><\/figure><figure data-line="4"><span class="face">NM<\/span>/);
  assert.ok(!photos.includes('hosts') && photos.includes('<div class="signs"><div class="logos"'));
  assert.match(cover(`authors: speaker {affiliations=short}\n${source.replace(' speaker}', '}').replace('IML, LPC', 'IML speaker')}`), /<div class="lead"><figure class="orator" data-line="3">.*?Noé Martin<small>IML<\/small>.*<div class="others" style="--columns:1;--rows:2">(?!.*class="labs")/);
  assert.ok(cover(`authors: off\n${source}`).startsWith('<div class="about"><div class="signs both apart">'));
  // As in an article: no number when they all work in the same place, and nobody is put forward when alone.
  assert.match(cover('author: A {X speaker}\naffiliation: X = The X\n\n## {cover}'), /<p><span data-line="0">A<\/span><\/p><p class="labs"><span data-line="1">The X<\/span><\/p>/);
  // The rows have the same length.
  const many = (count: number, format = '') => /--columns:\d+;--rows:\d+/.exec(cover(`${format}${'author: A\n'.repeat(count)}authors: photos\n\n## {cover}`))![0];
  assert.deepEqual([many(6), many(8), many(13), many(6, 'format: 4:3\n')], ['--columns:6;--rows:1', '--columns:4;--rows:2', '--columns:5;--rows:3', '--columns:3;--rows:2']);
  assert.deepEqual(['Jean-Marc van der Berg', 'Élodie', '**A. One**', '?'].map(initialsOf), ['JB', 'É', 'AO', '']);
});

const run = (action: (lines: string[], ...others: never[]) => Result, text: string, ...others: unknown[]) => (action as (...all: unknown[]) => Result)(text.split('\n'), parse(text), ...others).lines.join('\n');

test('commands on the authors', () => {
  assert.equal(run(listAuthors, 'authors: **You**, A. B$^1$ and C {size=L}\n\n## S'), 'author: You {speaker}\nauthor: A. B\nauthor: C\nauthors: names {size=L}\n\n## S');
  assert.equal(run(addAuthors, 'title: T\naffiliation: X\n\n## S', 'A, B'), 'title: T\nauthor: A {X}\nauthor: B {X}\naffiliation: X\n\n## S');
  assert.equal(run(addAuthors, 'authors: A\nevent: E', 'B, A'), 'author: A\nauthor: B\nevent: E');
  assert.equal(run(addAuthors, '## S', 'A'), 'author: A\n\n## S');
  assert.equal(run(changeAuthor, source, 1, { speaker: true }).split('\n').slice(1, 3).join(), 'author: Camille Durand {LPC},author: Noé Martin {IML LPC speaker}');
  assert.equal(run(changeAuthor, source, 0, { name: 'A {B}', labs: ['Two words'] }).split('\n')[1], 'author: A B {"Two words" speaker}');
  assert.deepEqual(run(moveAuthor, source, 0, 2).split('\n').slice(1, 4), [lines[2], lines[3], lines[1]]);
  assert.deepEqual(run(removeAuthor, source, 1).split('\n').slice(1, 3), [lines[1], lines[3]]);
  assert.deepEqual(namesIn('A. One; B-C Two & D, and E et F'), ['A. One', 'B-C Two', 'D', 'E', 'F']);
});

test('commands on the affiliations', () => {
  assert.deepEqual(
    ['Laboratoire de physique des collectifs, Paris', 'École normale supérieure', 'CNRS Paris', 'Stanford', 'Institut Machin (IMX), Lyon', 'speaker'].map((name) => keyFor(name, ['ENS'])),
    ['LPC', 'ENS2', 'CNRS', 'Stanford', 'IMX', 'Speaker'],
  );
  assert.equal(run(addLab, 'author: A\n\n## S', 'Laboratoire Jean Perrin'), 'author: A {LJP}\naffiliation: LJP = Laboratoire Jean Perrin\n\n## S');
  assert.equal(run(addLab, 'author: A\nauthor: B', 'X Y = The X'), 'author: A\nauthor: B\naffiliation: X Y = The X');
  const renamed = run(changeLab, source, 'LPC', { key: 'LP C' }).split('\n');
  assert.deepEqual([renamed[1], renamed[2], renamed[4]], ['author: Camille Durand {"LP C" speaker}', 'author: Noé Martin {IML "LP C"}', 'affiliation: LP C = Laboratoire de physique, Paris']);
  // Already taken. Without a name of its own. Never written.
  assert.equal(run(changeLab, source, 'LPC', { key: 'IML' }), source);
  assert.equal(run(changeLab, 'affiliation: X', 'X', { key: 'Y' }), 'affiliation: Y');
  assert.equal(run(changeLab, 'author: A {X}', 'X', { name: 'The X' }), 'author: A {X}\naffiliation: X = The X');
  assert.deepEqual(run(removeLab, source, 'LPC').split('\n').slice(1, 5), ['author: Camille Durand {speaker}', 'author: Noé Martin {IML}', 'author: Paul', 'affiliation: IML = Institut des milieux littoraux']);
});

test('the blocks of the cover, moved and changed', () => {
  const at = (text: string, line: number) => select(parse(text), text.split('\n'), line);
  assert.deepEqual([1, 4, 7, 9].map((line) => at(source, line).kind), ['authors', 'authors', 'logos', 'title']);
  // An author is written on its own line, and its block on another one.
  assert.equal(setAttributes(lines, at(source, 1), { at: 'at=5,60' })[8], 'authors: names {at=5,60}');
  assert.equal(setDrawn(lines, 'hosts', {}).lines[8], 'hosts: on');
  assert.equal(setDrawn(['event: Here, today {size=L}'], 'event', { value: 'There' }).lines[0], 'event: There {size=L}');
  assert.deepEqual(setDrawn(['title: T', 'event: Here {size=L}'], 'event', { value: '' }).lines, ['title: T']);
  assert.equal(run(addLogos, source, ['b.svg', 'c.svg']).split('\n')[7], 'logos: a.svg, b.svg, c.svg');
  assert.equal(run(moveLogo, 'logos: a.svg, b.svg {together}', 1, 0), 'logos: b.svg, a.svg {together}');
  assert.equal(run(moveLogo, 'logos: a.svg', 0, 0), 'logos: a.svg');
  const remove = (line: number) => removeDrawn(lines, deck, at(source, line)).lines;
  assert.deepEqual([remove(3).includes(lines[3]!), remove(7).includes(lines[7]!), remove(4)[1]], [false, false, 'author: Camille Durand {speaker}']);
  assert.equal(removeDrawn(['author: A', 'authors: photos'], parse('author: A\nauthors: photos'), at('author: A\nauthors: photos', 1)).lines[1], 'authors: off');
  assert.equal(run(addCover, 'title: T\n\ntext\n\n# P', 'T'), 'title: T\n\n## T {cover}\n\n##\ntext\n\n# P');
  assert.deepEqual(settingsOf(['title: T', '% no', 'author: A', 'author: B', '', '## S', 'title: no']), [['title', 'T'], ['author', 'A'], ['author', 'B']]);
});

test('photos and logos found by their name', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tfiy-'));
  const write = (file: string, text = file) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  const has = (file: string) => fs.existsSync(path.join(root, file));
  try {
    for (const file of ['Noé Martin.png', 'people/camille-durand.jpg', 'authors/Camille Durand.jpeg', 'authors/Camille Durand.txt', 'figures/lpc.png', 'logos/LPC.svg', 'photo.jpg']) write(`Like/media/${file}`);
    const media = new MediaFolder(path.join(root, 'Like'));
    assert.deepEqual([media.portrait('Camille Durand', 'authors'), media.portrait('Noe Martin', 'authors'), media.portrait('LPC', 'logos'), media.portrait('Nobody', 'authors'), media.portrait('?', 'authors')], ['media/authors/Camille Durand.jpeg', 'media/Noé Martin.png', 'media/logos/LPC.svg', undefined, undefined]);
    assert.equal(media.finder((file) => file)('LPC', 'logos').url, 'media/logos/LPC.svg');

    const gone: string[] = [];
    const discard = async (file: string) => (gone.push(path.basename(file)), fs.rmSync(file));
    const set = (name: string, file: string) => setPortrait(path.join(root, 'Like/media', file), media, 'authors', name, discard);
    await set('Camille Durand', 'photo.jpg');
    // The same one again: nothing changes. The one that is elsewhere stays.
    await set('Camille Durand', 'authors/Camille Durand.jpg');
    await set('Noé Martin', 'photo.jpg');
    assert.deepEqual([gone, media.portrait('Camille Durand', 'authors'), media.portrait('Noé Martin', 'authors'), has('Like/media/Noé Martin.png')], [['Camille Durand.jpeg'], 'media/authors/Camille Durand.jpg', 'media/authors/Noé Martin.jpg', true]);
    await setPortrait({ name: 'x.PNG', data: new TextEncoder().encode('new').buffer as ArrayBuffer }, media, 'authors', 'A/B: C', discard);
    assert.equal(fs.readFileSync(path.join(root, 'Like/media/authors/A B C.png'), 'utf8'), 'new');
    assert.equal(media.portrait('A/B: C', 'authors'), 'media/authors/A B C.png');
    await followName(media, 'authors', 'Camille Durand', 'Camille D');
    assert.ok(has('Like/media/authors/Camille D.jpg') && has('Like/media/authors/Camille Durand.jpg'));

    // A new presentation with the same authors has their photos.
    write('Like/Like.slides', source);
    const talk = { file: path.join(root, 'Like/Like.slides'), folder: path.join(root, 'Like'), name: 'Like', slides: 1 };
    await createTalk(root, 'Next', readTalk(talk));
    assert.deepEqual(fs.readFileSync(path.join(root, 'Next/Next.slides'), 'utf8').split('\n').slice(1, 8), lines.slice(1, 8));
    assert.deepEqual(['authors/Camille Durand.jpg', 'authors/Noé Martin.jpg', 'logos/LPC.svg', 'photo.jpg'].map((file) => has(`Next/media/${file}`)), [true, true, true, false]);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
});
