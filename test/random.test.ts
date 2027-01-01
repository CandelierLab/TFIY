// Random presentations, often badly written: reading them never fails, and a command never touches what it is not about.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { animate, changeAnimation, clipsOf, group as gather, moveAnimation, oneByOne, partsOf, removeAnimations, removeObjects, ungroup, type Clip } from '../src/core/animate.ts';
import { nameOf, objectsOf } from '../src/core/clicks.ts';
import { addCover, addRecurring, addSection, addSlide, changes, deleteSection, deleteSlide, duplicateSlide, insertObject, moveSection, mergeCell, moveSlide, removeObject, restack, scale, setCell, setDrawn, setSetting, setShares, setTitle, setWithout, splitCell, tokens, type Drop, type Place, type Result } from '../src/core/edit.ts';
import { cellAt, displayOf, drawingOf, groupsOf, isRecurring, leavesOf, logosOf, pathOf, type Attrs, type Cell, type Deck } from '../src/core/model.ts';
import { parse } from '../src/core/parse.ts';
import { addAuthors, addLab, addLogos, changeAuthor, changeLab, moveAuthor, moveLogo, removeAuthor, removeLab } from '../src/core/people.ts';
import { render } from '../src/core/render.ts';
import { select } from '../src/core/select.ts';

let seed = Number(process.env.SEED ?? 1);
const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const any = (count: number) => Math.floor(random() * count);
const pick = <T>(list: T[]): T => list[any(list.length)]!;
const chance = <T>(odds: number, value: T[]): T[] => (random() < odds ? value : []);

const objects = [
  ['Some **text**', 'and more {+}'], ['- a {size=S}', '  - b', '- c'], ['$$ x $$ {w=40}'], ['$$', 'a', '$$'], ['$$ open'], ['![](a (1).svg) {at=5,5} ![](b.mp4)', '@ show A'],
  ['| a | b |', '|---|--:|', '| 1 | 2 |'], ['### Heading'], ['<div>', 'x'], ['% comment'], ['<!--', '## hidden', '-->'], ['{at=50,50}', 'free'], ['Place: here'], ['note: spoken', 'twice'], ['cite: one'], ['a {font=mono}'], ['a {color=teal}'], ['___'], ['Title', '___ {w=50 color=teal}'], ['| {at=50,20 h=60 +}'],
  ['- a [b]{+2:red}', '- c {+1 +3:gray}'], ['![](c.svg) {group=A +fade}', '@2.1 hide B'], ['{group=A}', 'some [words]{red +}'], ['last {group=A +2:hide}'], ['- d {+pale}', '- e [f]{+dim}'], ['pale {+1:pale +2:dim +3}'], ['![](d.svg) {group=A +dim}'],
];
const gap = () => (random() < 0.8 ? [''] : chance(0.5, ['', '']));
const some = (most: number) => Array.from({ length: any(most) }, () => [...pick(objects), ...gap()]).flat();
const sign = () => [pick(['|||', '|||', '---', '||', '--', '||| 1/2', '||| 40%', '--- 30%', '||| 3/2', '||| first {top}', '--- fit', '|| {spread margin=5}', '||| 1/3 {left}', '--- first 1/2']), ...gap()];
const slide = () => [
  ...chance(0.85, [pick(['##', '## Title', '## Dark {theme=dark}', '## Hidden {hide}', '## Low {bottom spacing=9}', '## Bare {without=Foot}', '## {recurring}', '## {recurring theme=dark}']), ...gap()]),
  ...some(3),
  ...Array.from({ length: random() < 0.5 ? any(5) : 0 }, () => [...sign(), ...some(3)]).flat(),
];
const talk = () => [
  ...chance(0.2, ['<!--', 'old', '-->']), ...chance(0.4, ['title: T']), ...chance(0.3, ['theme: light']), ...gap(),
  ...Array.from({ length: any(5) }, () => [...chance(0.4, [pick(['# Part', '# Other {theme=light}']), ...gap()]), ...slide()]).flat(), '',
];

const read = (lines: string[]) => parse(lines.join('\n'));
/** What each slide shows, whatever its theme and its number, that depend on its place. */
const shown = (lines: string[]) => render({ ...read(lines), numbers: { name: 'numbers', value: 'off', attrs: {} } }, (name) => ({ url: name })).slides.map((html) => drawingOf(html).replace(/^(<section class="[^"]*") style="[^"]*"/, '$1').replace(/<div class="recurring">.*?(?=<h2>|<div class="body)/s, ''));
/** What a slide holds, whatever its containers. */
const content = (html: string) => html.replace(/<div class="(?:cell|padded)[^>]*>|<\/div>/g, '').replace(/class="body[^"]*"(?: style="[^"]*")?/, '');

type Run = (name: string, result: Result | string[]) => string[];
/** What happens on the clicks of a slide. */
function animations(lines: string[], deck: Deck, index: number, run: Run, others: (after: string[], name: string) => void) {
  const slide = deck.slides[index]!;
  if (isRecurring(slide)) return;
  const clips = clipsOf(slide);
  const objects = objectsOf(slide);
  const [first, last] = [Math.min(...clips.map(({ click }) => click)), Math.max(0, ...clips.map(({ click }) => click))];
  const look = (text: string[]) => shown(text)[index]!.replace(/ data-(steps|layers)="[^"]*"|<\/?span[^>]*>|(?<=[" ])step(?=[" ])/g, '').replace(/ +(?=")|(?<=")  +| class=""/g, '')
      // Lines that appear one by one are not in the same paragraph.
      .replaceAll('</p><p>', '<br>')
      // A figure without layers is a picture.
      .replace(/<div class="layered"( [^>]*) data-src="([^"]*)" role="img" aria-label="([^"]*)"><\/div>/g, '<img$1 src="$2" alt="$3">');
  const does = (name: string, after: string[]) => {
    const said = `${name}\n${lines.join('\n')}\n----- after\n${after.join('\n')}`;
    run(name, after);
    others(after, name);
    assert.deepEqual(read(after).issues.map(({ code }) => code).sort(), deck.issues.map(({ code }) => code).sort(), said);
    return { said, now: clipsOf(read(after).slides[index]!) };
  };
  const what = ({ which: _, ...clip }: Clip) => clip;
  const same = (name: string, after: string[]) => {
    const { said, now } = does(name, after);
    assert.equal(look(after), look(lines), said);
    return { said, now: now.map(what) };
  };

  const line = slide.line + any(slide.end - slide.line + 1);
  const from = any(lines[line]!.length + 1);
  const start: Place = [line, from];
  const end: Place = [line, Math.min(lines[line]!.length, from + any(8))];
  const parts = partsOf(lines, slide, [select(deck, lines, line, from)], [start, end], objects.some(({ picture }) => picture?.video) ? [] : ['B', 'C']);
  if (parts.length) {
    const part = pick(parts);
    const effect = part.inks.length ? pick([{ does: 'appear', how: 'fade' }, { does: 'appear', how: 'pale' }, { does: 'dim', how: 'none' }, { does: 'hide', how: 'none' }, { does: 'color', how: 'none', color: 'teal' }] as const) : ({ does: 'appear', how: 'none' } as const);
    const added = animate(lines, deck, index, effect.does === 'color' ? part.inks : part.aims, effect);
    const { said, now } = does(`animate ${part.key}`, added);
    if (part.on !== 'layer') assert.equal(look(added), look(lines), said);
    // The others stay on their clicks, and it comes after them all.
    const fresh = now.filter(({ click }) => click === last + 1);
    assert.equal(fresh.length, 1, said);
    assert.deepEqual(now.filter((one) => one !== fresh[0]).map(what).map(({ name: _, on: __, ...one }) => one), clips.map(what).map(({ name: _, on: __, ...one }) => one), said);
    // It goes away without a trace.
    const gone = same('animate back', removeAnimations(added, read(added), index, [fresh[0]!.which]));
    assert.deepEqual(gone.now, clips.map(what), gone.said);
  }
  if (clips.length) {
    const one = pick(clips);
    const rest = clips.filter((clip) => clip !== one);
    const order = (list: Clip[]) => list.map((a) => list.map((b) => Math.sign(a.click - b.click || a.rank - b.rank)));
    const to = pick(['sooner', 'later', 'then', [any(last + 1) + 0.5, 0], [1 + any(last), any(3)]] as const);
    const { said, now } = does(`move ${one.which} ${to}`, moveAnimation(lines, deck, index, one.which, typeof to === 'string' ? to : [...to]));
    assert.equal(now.length, clips.length, said);
    assert.equal(Math.min(...now.map(({ click }) => click)), first, said);
    // Those of an object are written in the order of time: the others are found by what they do.
    const key = ({ click: _, rank: __, which: ___, ...clip }: Clip) => JSON.stringify(clip);
    const keys = clips.map(key);
    if (new Set(keys).size === keys.length) assert.deepEqual(order(rest.map((clip) => now.find((other) => key(other) === key(clip))!)), order(rest), said);
    const none = same('no animation', removeAnimations(lines, deck, index, clips.map(({ which }) => which)));
    assert.deepEqual(none.now, [], none.said);
    if (one.does === 'color') {
      const changed = same('change', changeAnimation(lines, deck, index, one.which, { color: '#123456' }));
      assert.deepEqual(changed.now, clips.map((clip) => what(clip === one ? { ...clip, color: '#123456' } : clip)), changed.said);
    }
  }
  if (!objects.length) return;
  const chosen = objects.filter(() => random() < 0.5);
  const names = (text: string[]) => objectsOf(read(text).slides[index]!).map(nameOf);
  const together = gather(lines, deck, index, chosen);
  const { said } = same('group', together);
  if (chosen.length > 1) {
    const mine = names(together).filter((_, k) => chosen.includes(objects[k]!));
    assert.ok(mine.every((name) => name && name === mine[0]), said);
    const free = same('ungroup', ungroup(together, read(together), index, chosen.map((one) => objectsOf(read(together).slides[index]!)[objects.indexOf(one)]!)));
    assert.ok(names(ungroup(together, read(together), index, chosen.map((one) => objectsOf(read(together).slides[index]!)[objects.indexOf(one)]!))).every((name, k) => !chosen.includes(objects[k]!) || !name), free.said);
  } else assert.deepEqual(together, lines, said);
  const { line: at, rank } = pick(objects);
  same('one by one', oneByOne(lines, deck, index, { line: at, ...(rank === undefined ? {} : { rank }) }));
  if (chosen.length && !deck.issues.length) {
    const { said, now } = does('remove objects', removeObjects(lines, deck, index, chosen).lines);
    // A picture goes with its text.
    const gone = new Set(chosen.flatMap((one) => (one.picture ? [one] : objects.filter((other) => other.group === one.group))));
    const left = objects.filter((one) => !gone.has(one));
    assert.ok(now.length <= clips.length && !now.some((clip) => !clips.some((other) => other.does === clip.does && other.how === clip.how)), said);
    assert.equal(objectsOf(read(removeObjects(lines, deck, index, chosen).lines).slides[index]!).length, left.length, said);
  }
}

test('commands on random presentations', () => {
  for (let round = 0; round < Number(process.env.ROUNDS ?? 1500); round++) {
    const lines = talk();
    const deck = read(lines);
    const before = shown(lines);
    const line = any(lines.length);
    const say = (name: string, after: string[]) => `${name}, round ${round}\n${lines.join('\n')}\n----- after\n${after.join('\n')}`;
    const run = (name: string, result: Result | string[], expected?: string[]) => {
      const after = Array.isArray(result) ? result : result.lines;
      let [done, rest]: [string, string[]] = ['', lines];
      for (const { start: [a, b], end: [c, d], text } of changes(lines, after).toReversed()) {
        done = text + [rest[c]!.slice(d), ...rest.slice(c + 1)].join('\n') + done;
        rest = [...rest.slice(0, a), rest[a]!.slice(0, b)];
      }
      assert.equal(rest.join('\n') + done, after.join('\n'), say(`change after ${name}`, after));
      if (expected) assert.deepEqual(shown(after), expected, say(name, after));
      return after;
    };

    assert.equal(read(run('setting', setSetting(lines, 'title', 'New'))).title, 'New');
    const numbered = run('numbers', setDrawn(lines, 'numbers', { value: 'x/N', at: 'at=1,2' }), before);
    assert.deepEqual([read(numbered).numbers.value, read(numbered).numbers.attrs.at], ['x/N', [1, 2]], say('numbers', numbered));
    const barred = run('progress', setDrawn(numbered, 'progress', { value: 'on', thick: 'thick=6' }));
    assert.deepEqual([shown(barred).map((html) => html), read(barred).progress.attrs], [before, { thick: 6 }], say('progress', barred));
    run('behind', addRecurring(lines, deck, deck.theme, 'Paper', () => ['![](paper.svg) {at=0,0 w=100}'], true));
    run('section', addSection(lines, deck, line, 'New'), before);
    const added = run('slide', addSlide(lines, deck, line, 'New'));
    const place = read(added).slides.findIndex((one) => one.title === 'New');
    assert.deepEqual(shown(added).toSpliced(place, 1), before, say('slide', added));

    if (deck.sections.length) {
      const index = any(deck.sections.length);
      run('section title', deleteSection(lines, deck, index, false), before);
      const moved = run('move section', moveSection(lines, deck, index, any(deck.sections.length + 1) - 1));
      assert.deepEqual(shown(moved).sort(), before.toSorted(), say('move section', moved));
    }
    if (!deck.slides.length) continue;
    const index = any(deck.slides.length);
    const one = deck.slides[index]!;
    run('delete', deleteSlide(lines, one), before.toSpliced(index, 1));
    run('duplicate', duplicateSlide(lines, one), before.toSpliced(index, 0, before[index]!));
    const drop: Drop = pick([{ after: 'start' }, { after: 'slide', index: any(before.length) }, ...deck.sections.flatMap((_, k): Drop[] => [{ after: 'section', index: k }, { after: 'sectionEnd', index: k }])]);
    const moved = run('move', moveSlide(lines, deck, index, drop));
    assert.deepEqual(shown(moved).sort(), before.toSorted(), say(`move ${index} ${JSON.stringify(drop)}`, moved));
    const others = (after: string[], name: string) => assert.deepEqual(shown(after).toSpliced(index, 1), before.toSpliced(index, 1), say(name, after));
    others(run('title', setTitle(lines, one, 'bg', tokens.bg('a b.png'))), 'title');
    others(run('object', insertObject(lines, { kind: 'none', index, slide: one }, one.line, ['Text'])), 'object');
    others(run('without', setWithout(lines, deck, one, undefined, false)), 'without');

    animations(lines, deck, index, run, others);

    // Containers: the content of the slide never changes, only the way it is split.
    const { cell } = one;
    const chosen = select(deck, lines, one.line + any(one.end - one.line + 1));
    if (!chosen.slide) continue;
    const parts = (after: string[]) => leavesOf(read(after).slides[index]!.cell).length;
    const same = (name: string, after: string[]) => {
      assert.equal(shown(after).length, before.length, say(name, after));
      others(after, name);
      assert.equal(content(shown(after)[index]!), content(before[index]!), say(name, after));
      assert.deepEqual(groupsOf(read(after).slides[index]!).map((group) => group.parts.length), groupsOf(one).map((group) => group.parts.length), say(name, after));
      return parts(after);
    };
    const leaves = leavesOf(cell).length;
    for (const way of [undefined, 'across', 'down'] as const) assert.equal(same(`split ${way}`, run(`split ${way}`, splitCell(lines, chosen, way))), leaves + 1, say(`split ${way}`, splitCell(lines, chosen, way).lines));
    const merged = run('merge', mergeCell(lines, chosen));
    // `first` for another part than the first one is a mistake, that can be corrected on the way.
    const merges = same('merge', merged);
    if (!deck.issues.some(({ code }) => code === 'first')) assert.equal(merges, chosen.cell!.split ? leaves - leavesOf(chosen.cell!).length + 1 : Math.max(1, leaves - 1), say('merge', merged));
    // The other objects stay as they are, and in the same containers.
    const texts = (after: string[]) => leavesOf(read(after).slides[index]!.cell).map((part) => part.groups.map((group) => after.slice(group.line, group.end + 1).join('\n')));
    // Sizes that leave no room are a mistake: an empty container goes first. So is `first` for another part than the first one.
    if (chosen.group && !deck.issues.some(({ code, line }) => (code === 'widths' || code === 'first') && line >= one.line && line <= one.end)) {
      const gone = run('remove', removeObject(lines, chosen));
      others(gone, 'remove');
      const left = texts(lines);
      const [k, n] = [leavesOf(cell).indexOf(chosen.cell!), chosen.cell!.groups.indexOf(chosen.group)];
      const row = chosen.part?.kind === 'pictures' && (chosen.part.pictures.length > 1 || chosen.group.parts.length > 1);
      const now = texts(gone);
      if (row) now[k]!.splice(n, 1);
      left[k]!.splice(n, 1);
      assert.deepEqual(now, left, say('remove', gone));
      others(run('scale', scale(lines, chosen, pick([1, -1]), any(100))), 'scale');
      // A level changes nothing else, and it goes away without a trace.
      const target = { line: chosen.part?.kind === 'pictures' ? chosen.part.line : chosen.group.line, ...(chosen.part?.kind === 'pictures' ? { rank: chosen.rank ?? 0 } : {}) };
      const raised = run('raise', restack(lines, deck, [{ ...target, z: 2 }]));
      others(raised, 'raise');
      const flat = (all: string[]) => all.map((html) => html.replaceAll('"raised ', '"').replaceAll(' raised', '').replaceAll('class="raised"', '').replaceAll(/;?--z:-?\d+/g, '').replaceAll(/ (style|class)=""/g, '').replaceAll(/ +(?=[ >])/g, ''));
      assert.deepEqual(flat(shown(raised)), flat(before), say('raise', raised));
      run('lower', restack(raised, read(raised), [{ ...target, line: target.line + ('rank' in target ? raised.length - lines.length : 0), z: 0 }]), before);
    }
    // What a container says about its content: nothing else changes, and it goes away without a trace.
    const boxes = (text: string[]) => {
      const all: unknown[] = [];
      const walk = (one: Cell, path: string) => {
        all.push([path, one.split, one.fit, +one.share.toFixed(2), one.attrs]);
        one.cells.forEach((inner, k) => walk(inner, `${path}.${k}`));
      };
      walk(read(text).slides[index]!.cell, '');
      return all as [string, unknown, unknown, number, Attrs][];
    };
    // Sizes are written again as they are: only a mistake in them can be corrected on the way.
    const right = !deck.issues.some(({ code, line }) => ['width', 'widths', 'first'].includes(code) && line >= one.line && line <= one.end) && !boxes(lines).some(([, , , share]) => share < 0.05);
    // A sign that separates nothing goes away.
    const used = (one: Cell): number => (one.sign === undefined ? 0 : 1) + one.cells.reduce((sum, inner) => sum + used(inner), 0);
    const spot = chosen.cell === cell ? '' : `.${pathOf(cell, chosen.cell!)}`;
    if (!right) continue;
    const [key, token] = pick([['vertical', 'even'], ['horizontal', 'right'], ['spacing', 'spacing=7'], ['margin', 'margin=3,4']] as const);
    const placed = run('place', setCell(lines, chosen, key, token));
    assert.equal(same('place', placed), leaves, say('place', placed));
    const wanted = { vertical: 'even', horizontal: 'right', spacing: 7, margin: [3, 4] }[key];
    const flat = boxes(lines).some(([path, split], _, all) => split && all.find(([other]) => other === path.replace(/\.\d+$/, '') && path)?.[1] === split);
    // `||` directly inside `|||` only makes more parts.
    if (!flat && used(cell) === one.signs.length) {
      assert.deepEqual(boxes(placed), boxes(lines).map(([path, split, fit, share, attrs]) => [path, split, fit, share, path === spot ? { ...attrs, [key]: wanted } : attrs]), say('place', placed));
      const again = read(placed).slides[index]!;
      const [, , , , { [key]: was }] = boxes(lines).find(([path]) => path === spot)!;
      const back = run('place back', setCell(placed, { kind: 'none', index, slide: again, cell: cellAt(again.cell, spot.slice(1)) }, key));
      if (was === undefined) assert.deepEqual(boxes(back), boxes(lines), say('place back', back));
    }
    if (!cell.split) continue;
    const slim = any(cell.cells.length);
    const fitted = run('fit', setShares(lines, chosen, cell, cell.cells.map((part, k) => (k === slim ? 'fit' : part.share))));
    assert.equal(same('fit', fitted), leaves, say('fit', fitted));
    if (!flat) assert.equal(read(fitted).slides[index]!.cell.cells[slim]!.fit, true, say('fit', fitted));
    const sized = run('sizes', setShares(lines, chosen, cell, cell.cells.map((_, k) => (k ? 0.1 : 1 - 0.1 * (cell.cells.length - 1)))));
    assert.equal(same('sizes', sized), leaves, say('sizes', sized));
    // `||` directly inside `|||` only makes more parts.
    if (cell.cells.some((part) => part.split === cell.split)) continue;
    assert.deepEqual(read(sized).slides[index]!.cell.cells.map((part) => +part.share.toFixed(2)), cell.cells.map((_, k) => +(k ? 0.1 : 1 - 0.1 * (cell.cells.length - 1)).toFixed(2)), say('sizes', sized));
  }
});

const names = ['Ana López', 'Li Wei', '**Bo** Ek', 'Jean-Marc Petit', 'O. M^c^Kay', 'Zoé'];
const labs = ['LPC', 'IML', '"Two words"'];
const header = () => [
  ...chance(0.2, ['% comment']), ...chance(0.5, ['title: T']),
  ...Array.from({ length: any(7) }, () => pick([
    () => `author: ${pick(names)}${pick(['', '', ` {${pick(labs)}}`, ` {${pick(labs)} speaker}`, ` {${labs[0]}, ${labs[1]}}`, ' {speaker}'])}`,
    () => `author: ${pick(names)}`,
    () => `affiliation: ${pick(['LPC', 'IML', 'Two words'])}${pick(['', ' = The full name, City'])}`,
    () => pick(['% note', '', 'numbers: on', 'authors: photos {size=L}', 'authors: speaker', 'hosts: on {at=1,2}', 'logos: a.svg, b (1).svg', 'event: Here']),
  ])()),
  '',
];

test('authors, affiliations and logos in random settings', () => {
  for (let round = 0; round < Number(process.env.ROUNDS ?? 1500); round++) {
    // An affiliation written twice counts once.
    const start = [...header().filter((line, k, all) => !line.startsWith('affiliation:') || all.findIndex((one) => one.split(' =')[0] === line.split(' =')[0]) === k), ...talk().filter((line) => !/^(title|theme):/.test(line))];
    let lines = start;
    let deck = read(lines);
    const slides = (one: Deck, text: string[]) => one.slides.filter((slide) => slide.attrs.kind !== 'cover').map((slide) => text.slice(slide.line, slide.end + 1).join('\n').replace(/^##\s*\n/, '').trim());
    const kept = (one: Deck) => [lines.find((line) => line.startsWith('title:')), one.numbers.value, one.event.value, slides(one, lines)];
    const people = (one: Deck) => one.people.map(({ name, labs, speaker }) => [name, labs.join(), speaker].join('|'));
    const places = (one: Deck) => one.labs.map(({ key, name }) => `${key}|${name}`);
    for (let k = 0; k < 6; k++) {
      const [at, to] = [any(deck.people.length || 1), any(deck.people.length || 1)];
      const old = { deck, lines, kept: kept(deck), people: people(deck), places: places(deck), logos: logosOf(deck) };
      const say = (what: string) => `${what}, round ${round}\n${old.lines.join('\n')}\n----- after\n${lines.join('\n')}`;
      const run = (result: Result) => {
        lines = result.lines;
        deck = read(lines);
      };
      const check = (what: string, now: { people?: string[]; places?: string[]; logos?: string[] }) => {
        assert.deepEqual(kept(deck), old.kept, say(what));
        assert.deepEqual(people(deck), now.people ?? old.people, say(what));
        assert.deepEqual(places(deck), now.places ?? old.places, say(what));
        assert.deepEqual(logosOf(deck), now.logos ?? old.logos, say(what));
        assert.doesNotThrow(() => render(deck, (name) => ({ url: name })), say(what));
      };
      const lab = pick(old.deck.labs);
      const one = old.deck.people[at];
      const does: Record<string, () => void> = {
        'add author': () => {
          run(addAuthors(lines, deck, 'New One'));
          if (!old.people.some((said) => said.startsWith('New One|'))) check('add author', { people: [...old.people, `New One|${old.deck.labs.length === 1 ? old.deck.labs[0]!.key : ''}|false`] });
        },
        'remove author': () => (run(removeAuthor(lines, deck, at)), check('remove author', { people: old.people.toSpliced(at, 1) })),
        'move author': () => (run(moveAuthor(lines, deck, at, to)), check('move author', one && { people: old.people.toSpliced(at, 1).toSpliced(to, 0, old.people[at]!) } || {})),
        speaker: () => {
          run(changeAuthor(lines, deck, at, { speaker: true }));
          check('speaker', { people: old.people.map((said, n) => said.replace(/[^|]*$/, String(n === at))) });
        },
        'add place': () => {
          run(addLab(lines, deck, 'NEW = New place'));
          if (!old.places.some((said) => said.startsWith('NEW|'))) check('add place', { places: [...old.places, 'NEW|New place'], ...(one && old.people.length === 1 && !one.labs.length ? { people: [`${one.name}|NEW|${one.speaker}`] } : {}) });
        },
        'rename place': () => {
          if (!lab || old.deck.labs.some(({ key }) => key === 'X Y') || old.deck.people.some(({ labs }) => labs.includes('X Y'))) return;
          run(changeLab(lines, deck, lab.key, { key: 'X Y' }));
          check('rename place', { people: old.deck.people.map(({ name, labs, speaker }) => [name, labs.map((key) => (key === lab.key ? 'X Y' : key)).join(), speaker].join('|')), places: old.deck.labs.map(({ key, name }) => (key === lab.key ? `X Y|${name === key ? 'X Y' : name}` : `${key}|${name}`)) });
        },
        'remove place': () => {
          if (!lab) return;
          run(removeLab(lines, deck, lab.key));
          check('remove place', { people: old.deck.people.map(({ name, labs, speaker }) => [name, labs.filter((key) => key !== lab.key).join(), speaker].join('|')), places: old.places.filter((said) => said !== `${lab.key}|${lab.name}`) });
        },
        'add logo': () => (run(addLogos(lines, deck, ['new.svg'])), check('add logo', { logos: [...new Set([...old.logos, 'new.svg'])] })),
        'move logo': () => {
          if (old.logos.length < 2) return;
          run(moveLogo(lines, deck, 0, 1));
          check('move logo', { logos: old.logos.toSpliced(0, 1).toSpliced(1, 0, old.logos[0]!) });
        },
        display: () => {
          if (!old.people.length) return;
          run(setDrawn(lines, 'authors', { value: 'photos', at: 'at=3,4' }));
          check('display', {});
          assert.deepEqual([displayOf(deck), deck.authors.attrs.at], ['photos', [3, 4]], say('display'));
        },
        cover: () => {
          run(addCover(lines, deck, 'The cover'));
          check('cover', {});
          assert.ok(deck.slides.some((slide) => slide.attrs.kind === 'cover'), say('cover'));
        },
      };
      does[pick(Object.keys(does))]!();
    }
  }
});
