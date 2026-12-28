import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { add, bring, createTalk, duplicateTalk, freeName, listTalks, nameProblem, readTalk, renamed } from '../src/extension/files.ts';
import { MediaFolder } from '../src/extension/media.ts';
import { ownThemes, plainTheme } from '../src/core/themes.ts';
import { readThemes, samples, ThemeStore } from '../src/extension/themes.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tfiy test é '));
after(() => fs.rmSync(root, { recursive: true }));
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const media = (name: string) => new MediaFolder(path.join(root, name));

test('the list of presentations', () => {
  write('Old/Old.slides', '## A\n## B');
  write('New talk/talk.slides', '## A');
  write('Two/a.slides', '');
  write('Two/b.slides', '## A');
  write('Other/notes.txt', '');
  write('.hidden/x.slides', '');
  fs.utimesSync(path.join(root, 'Old/Old.slides'), 1000, 1000);
  const talks = listTalks(root);
  assert.deepEqual(talks.map((t) => [t.name, t.slides]).sort(), [['New talk', 1], ['Old', 2], ['Two / a', 0], ['Two / b', 1]]);
  assert.equal(talks.at(-1)!.name, 'Old');
  assert.deepEqual(listTalks(path.join(root, 'nowhere')), []);
});

test('names of folders', () => {
  assert.deepEqual(['', ' ', 'a/b', 'a:b', 'a.', '.a', 'CON', 'Old', '2027 - Été @ LJP'].map((name) => nameProblem(root, name)),
    ['empty', 'empty', 'characters', 'characters', 'characters', 'characters', 'characters', 'taken', undefined]);
  assert.equal(freeName(root, 'Old'), 'Old 2');
});

test('a new presentation takes the settings, not the title', async () => {
  write('Like/Like.slides', 'title: Like\nformat: 4:3\n% secret\nnumbers: off\nlogos: cnrs.svg, gone.svg\n\n## A');
  write('Like/media/logos/cnrs.svg', 'logo');
  const like = listTalks(root).find((t) => t.name === 'Like')!;
  assert.equal(await createTalk(root, 'Fresh', readTalk(like)), path.join(root, 'Fresh/Fresh.slides'));
  assert.equal(read('Fresh/Fresh.slides'), 'title: Fresh\nformat: 4:3\nnumbers: off\nlogos: cnrs.svg, gone.svg\n\n## Fresh {cover}\n');
  assert.equal(read('Fresh/media/logos/cnrs.svg'), 'logo');
});

test('a duplicate has everything, and its files follow the new name', async () => {
  write('Dup/Dup.slides', '## A');
  write('Dup/Dup.html', 'page');
  write('Dup/media/a/b.svg', 'b');
  const talk = listTalks(root).find((t) => t.name === 'Dup')!;
  assert.equal(await duplicateTalk(talk, 'Dup copy'), path.join(root, 'Dup copy/Dup copy.slides'));
  assert.deepEqual(fs.readdirSync(path.join(root, 'Dup copy'), { recursive: true }).sort(), ['Dup copy.html', 'Dup copy.slides', 'media', 'media/a', 'media/a/b.svg']);
  assert.equal(read('Dup/Dup.slides'), '## A');
  await assert.rejects(duplicateTalk(talk, 'Dup copy'));
  const other = listTalks(root).find((t) => t.name === 'New talk')!;
  assert.deepEqual(renamed(other, 'X'), []);
  assert.equal(await duplicateTalk(other, 'X'), path.join(root, 'X/talk.slides'));
});

test('the duplicate of a folder that is a link is a real copy', async () => {
  write('elsewhere/Linked.slides', '## A');
  fs.mkdirSync(path.join(root, 'links'));
  fs.symlinkSync(path.join(root, 'elsewhere'), path.join(root, 'links/Linked'), 'junction');
  await duplicateTalk(listTalks(path.join(root, 'links'))[0]!, 'Copy');
  assert.deepEqual(fs.readdirSync(path.join(root, 'elsewhere')), ['Linked.slides']);
  assert.ok(!fs.lstatSync(path.join(root, 'links/Copy')).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(path.join(root, 'links/Copy')), ['Copy.slides']);
});

test('slides bring their media', async () => {
  write('From/media/same.svg', 'same');
  write('From/media/sub/other.svg', 'mine');
  write('From/media/film.mp4', 'film');
  write('From/media/new.svg', 'new');
  write('To/media/images/same.svg', 'same');
  write('To/media/other.svg', 'different');
  const lines = ['## A', '![](same.svg) ![x](other.svg) {w=5} ![](nowhere.svg)', '<video src="media/film.mp4"></video>', '![](new.svg)', '![](https://x.org/a.png)'];
  const result = await bring(lines, media('From'), media('To'));
  assert.equal(result.copied, 3);
  assert.deepEqual(result.lines, [lines[0], '![](same.svg) ![x](other-2.svg) {w=5} ![](nowhere.svg)', ...lines.slice(2)]);
  assert.deepEqual(media('To').files(), ['media/film.mp4', 'media/images/same.svg', 'media/new.svg', 'media/other.svg', 'media/sub/other-2.svg']);
  assert.equal(read('To/media/other.svg'), 'different');
  // Doing it again copies nothing.
  const again = await bring(lines, media('From'), media('To'));
  assert.deepEqual([again.copied, again.lines], [0, result.lines]);
  assert.deepEqual(await bring(lines, media('From'), media('From')), { lines, copied: 0, themes: [] });
});

test('a file chosen on the disk', async () => {
  write('desk/pic.png', 'one');
  const to = media('Fresh');
  const file = path.join(root, 'desk/pic.png');
  assert.deepEqual(await add(file, to, 'media/pic.png', 'pic.png'), { name: 'pic.png', copied: true });
  assert.deepEqual(await add(file, to, 'media/pic.png', 'pic.png'), { name: 'pic.png', copied: false });
  fs.writeFileSync(file, 'two');
  assert.deepEqual(await add(file, to, 'media/pic.png', 'pic.png'), { name: 'pic-2.png', copied: true });
  assert.equal(to.nameOf('media/pic.png'), 'pic.png');
  write('Fresh/media/b/pic.png', 'x');
  to.forget();
  assert.equal(to.nameOf('media/b/pic.png'), 'b/pic.png');
});

test('recurring elements and themes come along', async () => {
  write('Own/Own.slides', 'title: Own\ntheme: Lab\n\n## {recurring}\n\n![](logo.svg) {at=88,3}\n\n# A\n\n## One {theme="My theme"}\n\n## Two');
  write('Own/media/logo.svg', 'logo');
  write('Own/themes/Lab.theme', '# Normal\nbackground: navy');
  write('Own/themes/My theme.theme', '# Normal\ntext-size: 40');
  const like = listTalks(root).find((t) => t.name === 'Own')!;
  assert.equal(like.slides, 2);
  await createTalk(root, 'Next', readTalk(like, undefined, new ThemeStore(() => '').of(like.folder)));
  assert.equal(read('Next/Next.slides'), 'title: Next\ntheme: Lab\n\n## {recurring}\n\n![](logo.svg) {at=88,3}\n\n## Next {cover}\n');
  assert.equal(read('Next/media/logo.svg'), 'logo');
  const themesIn = (name: string) => fs.readdirSync(path.join(root, name)).filter((file) => file.endsWith('.theme'));
  assert.deepEqual(themesIn('Next'), ['Lab.theme', 'My theme.theme']);
  assert.deepEqual([...readThemes(path.join(root, 'Next'))], [...readThemes(like.folder)]);
  // Slides bring the theme they choose. A different one that has the same name stays.
  write('Next/Lab.theme', '# Normal\nbackground: red');
  const bringTo = (name: string, lines: string[]) => bring(lines, new MediaFolder(like.folder), new MediaFolder(path.join(root, name)));
  const lines = ['## One {theme="My theme"}', '## B {cover theme=Lab}', '## C {theme=gone hide}', '## D {theme=dark}', 'text {theme=Lab}'];
  assert.deepEqual(await bringTo('Next', lines), { lines: [lines[0], '## B {cover theme="Lab 2"}', ...lines.slice(2)], copied: 0, themes: [['Lab', 'Lab 2']] });
  assert.deepEqual(themesIn('Next'), ['Lab 2.theme', 'Lab.theme', 'My theme.theme']);
  assert.equal(readThemes(path.join(root, 'Next')).get('Lab')!.normal.background, '#ff0000');
  assert.equal(readThemes(path.join(root, 'Next')).get('Lab 2')!.normal.background, '#000080');
  // Again: it is known.
  assert.deepEqual((await bringTo('Next', lines)).themes, []);
  assert.equal((await bringTo('Next', lines)).lines[1], '## B {cover theme="Lab 2"}');
  assert.equal(themesIn('Next').length, 3);
});

test('themes are kept next to the presentation', () => {
  fs.mkdirSync(path.join(root, 'Themed'));
  const store = new ThemeStore(() => path.join(root, 'Themed'));
  assert.deepEqual([...store.mine.keys()], []);
  assert.equal(store.freeName('dark'), 'dark 2');
  store.write('Lab', plainTheme);
  assert.deepEqual(fs.readdirSync(path.join(root, 'Themed')), ['Lab.theme']);
  assert.deepEqual([...store.of().keys()], [...ownThemes.keys(), 'Lab']);
  store.set('Lab', 'normal', 'background', 'navy');
  store.set('Lab', 'normal', 'background', 'nothing');
  store.set('Lab', 'title', 'title-size', '9999');
  store.set('dark', 'title', 'title-size', '30');
  assert.equal(store.mine.get('Lab')!.normal.background, '#000080');
  assert.equal(store.mine.get('Lab')!.title['title-size'], 160);
  store.undo('Lab');
  assert.equal(store.mine.get('Lab')!.title['title-size'], plainTheme.title['title-size']);
  // The first place is still read, and written.
  write('Themed/themes/Old.theme', '# Normal\nbackground: red');
  write('Themed/themes/Lab.theme', '# Normal\nbackground: red');
  assert.ok(store.isStale(path.join(root, 'Themed')));
  store.forget();
  assert.ok(!store.isStale(path.join(root, 'Themed')));
  assert.deepEqual([...store.mine].map(([name, { normal }]) => [name, normal.background]), [['Lab', '#000080'], ['Old', '#ff0000']]);
  store.set('Old', 'normal', 'background', 'white');
  assert.match(read('Themed/themes/Old.theme'), /# Normal slides\nbackground: #ffffff/);
  store.rename('Old', 'Older');
  assert.ok(fs.existsSync(path.join(root, 'Themed/themes/Older.theme')) && store.canUndo('Older') && !store.mine.has('Old'));
  // Each presentation has its own, and none without a presentation.
  assert.ok(!store.of(path.join(root, 'Own')).has('Older'));
  assert.deepEqual([...new ThemeStore(() => '').of().keys()], [...ownThemes.keys()]);
});

test('a theme is drawn with its recurring elements', () => {
  const words = { cover: ['T', 'A', 'E'], page: ['P', 'text', 'link', 'a', 'b', 'c'] } as never;
  const { title, normal } = samples(plainTheme, words, ['', 'Foot {at=5,93}']);
  assert.match(title, /kind-cover.*Foot/s);
  assert.match(normal, /Foot.*<h2[^>]*>P<\/h2>/s);
  assert.doesNotMatch(samples(plainTheme, words).normal, /recurring/);
  // With the numbers of the presentation.
  assert.match(samples(plainTheme, words, [], ['numbers: x/N {size=L}', 'progress: on']).normal, /class="progress"[\s\S]*class="number"[^>]*>2\/2</);
});
