// The preview panel, inside VS Code: the slide under the cursor, and what the mouse does to it.
import { drawingOf, numberSize, sizes, type DrawnName, type Format } from '../core/model.ts';
import type { Kind } from '../core/select.ts';
import { layout, mount, roomFor } from '../engine/layout.ts';
import { close, rewind } from '../engine/video.ts';
import { act, drawClicks, end, isActing, isAnimated, reveal, useClicks } from './clicks.ts';
import { drawKeys, drawOverlaps, useKeys, type Way } from './keys.ts';
import type { Can, FromPreview, Labels, Move, Overlaps, PreviewSlide, Target, ToPreview } from './messages.ts';
import { drawPair, usePair } from './pair.ts';
import { nextTo, pass, type Layer } from './stack.ts';

declare function acquireVsCodeApi(): { postMessage(message: FromPreview): void };
const vscode = acquireVsCodeApi();
const send = (message: FromPreview) => vscode.postMessage(message);

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const frame = find('frame');
const stage = find('stage');
const count = find('count');
const back = find<HTMLButtonElement>('back');
const forth = find<HTMLButtonElement>('forth');
const notes = find('notes');
/** Around the object under the mouse, around what is selected, and around each part of it. */
const hover = find('hover');
const box = find('box');
const each = find('each');
const dividers = find('dividers');

let format: Format = '16:9';
let version = 0;
let slides: PreviewSlide[] = [];
let current = 0;
/** The selected objects. The first one has the cursor. */
let chosen: Target[] = [];
let kind: Kind = 'none';
let name: string | undefined;
let can: Can[] = [];
/** The item, and the animations, that the commands are about. */
let item: number | undefined;
let clips: number[] = [];
/** The container with the cursor, when the slide is split. */
let cell: string | undefined;
let labels: Labels | undefined;
/** Showing a slide of another presentation: nothing can be changed. */
let looking = false;
let shown = '';
/** The notes shown. */
let said: string | undefined;
let slide: HTMLElement | undefined;
let scale = 1;
/** The slide that is drawn. */
let drawnAt: number | undefined;

// ---------------------------------------------------------------- drawing

/** The slides, without the one that holds the recurring elements. */
const projected = () => slides.flatMap((one, k) => (one.recurring ? [] : [k]));
/** The slide before or after this one. */
const next = (by: number): number | undefined => (by > 0 ? projected().find((k) => k > current) : projected().findLast((k) => k < current));

function draw(): void {
  current = Math.min(current, Math.max(0, slides.length - 1));
  const { html = '', notes: spoken = '', hide = false, recurring = false } = slides[current] ?? {};
  document.body.classList.toggle('empty', !html);
  const all = projected();
  count.textContent = recurring ? labels?.recurring ?? '' : `${all.indexOf(current) + 1} / ${all.length}`;
  back.disabled = next(-1) === undefined;
  forth.disabled = next(1) === undefined;
  if (spoken !== said) {
    said = spoken;
    notes.innerHTML = spoken;
  }
  if (!spoken) notes.textContent = `+ ${labels?.addNotes}`;
  notes.classList.toggle('add', !spoken);
  notes.parentElement!.hidden = recurring || (looking && !spoken);
  find('hidden').hidden = !hide;
  stage.classList.toggle('hide', hide);
  if (html !== shown) {
    shown = html;
    const old = [...stage.children];
    slide = undefined;
    if (html) {
      slide = mount(stage, html, (overflow, complete) => {
        if (shown !== html) return;
        find('warning').hidden = !overflow;
        if (complete) know(html, overflow);
        outline();
      });
      rewind(slide);
    }
    old.forEach((one) => one.remove());
    hover.hidden = true;
  }
  if (labels) {
    drawClicks(labels, slide, { clips: slides[current]?.clips ?? [], mine: clips, aims: looking ? [] : aims(), fixed: looking, another: drawnAt !== current });
    drawnAt = current;
    drawBar();
  }
  outline();
}

const drawBar = () => drawKeys(labels!, { kind, can, ...(name ? { name } : {}), animated: isAnimated() }, isActing() ? 'acting' : looking ? 'looking' : shown ? 'slide' : 'empty');

function fit(): void {
  const [width, height] = sizes[format];
  scale = frame.clientWidth / width;
  frame.style.height = `${height * scale}px`;
  Object.assign(stage.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
  Object.assign(find('bench').style, { width: `${width}px`, height: `${height}px` });
  outline();
}

// ---------------------------------------------------------------- slides that are too full

/** Whether each slide is too full, by what it shows. */
let measured = new Map<string, boolean>();
let timer: ReturnType<typeof setTimeout> | undefined;

function know(html: string, overflow: boolean): void {
  if (looking) return;
  const before = measured.get(drawingOf(html)) ?? false;
  measured.set(drawingOf(html), overflow);
  if (overflow !== before) report();
}

const report = () => send({ type: 'full', version, slides: slides.flatMap(({ html }, k) => (measured.get(drawingOf(html)) ? [k] : [])) });

/** The slides that are not shown are measured too, one at a time, when nothing else happens. */
function measureNext(wait = 10): void {
  clearTimeout(timer);
  if (looking) return;
  const next = slides.find(({ html }) => html !== shown && !measured.has(drawingOf(html)));
  if (!next) return report();
  timer = setTimeout(() => {
    const slide = mount(find('bench'), next.html, (overflow, complete) => {
      if (!complete) return;
      know(next.html, overflow);
      finish();
    });
    const finish = () => {
      clearTimeout(late);
      close(slide);
      measureNext();
    };
    // Something never arrives.
    const late = setTimeout(() => {
      know(next.html, false);
      finish();
    }, 5000);
  }, wait);
}

// ---------------------------------------------------------------- objects

/** An object, and the element that moves with it: it can be the part that holds the attributes. */
interface Thing {
  target: Target;
  element: HTMLElement;
  picture: boolean;
}
/** A line to draw, and one that is vertical. */
const isRule = (element: HTMLElement) => element.matches('.rule');
const isUpright = (element: HTMLElement) => element.matches('.upright');
const isNumber = (element: HTMLElement) => element.matches('.number');
/** What the settings draw: the number of the slide, or a block of the title page. */
const settingOf = (element: HTMLElement) => element.dataset.setting as DrawnName | undefined;

type Point = Pick<MouseEvent, 'target' | 'clientX' | 'clientY' | 'altKey'>;

/** What the mouse points at. A line is thin: it is found from a little further. With Alt, it is what is under the selected object. */
function aimed({ target, clientX: x, clientY: y, altKey }: Point): HTMLElement {
  const all = pile(x, y);
  if (altKey && all.length > 1) return all[(all.findIndex(isSelected) + 1) % all.length]!;
  const reach = 6;
  const near = [...stage.querySelectorAll<HTMLElement>('.rule')].findLast((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return isThere(one) && x > left - reach && x < right + reach && y > top - reach && y < bottom + reach && getComputedStyle(one).pointerEvents !== 'none';
  });
  if (near) return near;
  const top = target as HTMLElement;
  if (top.matches('.cell:empty')) return top;
  if (all[0]) return all[0];
  // The place of something that is not there yet is empty.
  const object = thing(top)?.element;
  return (object && !isThere(object) && top.closest<HTMLElement>('.cell, .body')) || top;
}

const isSame = (one: Target, other: Target | undefined) => one.line === other?.line && one.rank === other.rank && one.setting === other.setting;
const isChosen = (target: Target) => chosen.some((one) => isSame(one, target));
const isSelected = (element: HTMLElement) => chosen.some((one) => (thing(element)?.element ?? element) === drawnOf(one));
/** The element to draw a frame around. */
const drawnOf = (target: Target): HTMLElement | undefined => {
  const element = elementOf(target) ?? undefined;
  return thing(element)?.element ?? element;
};

/** Not when all of it waits for a click, nor when a click took it away. */
const isThere = (element: HTMLElement) => !element.closest('.waiting') && (!element.querySelector('.waiting') || marksOf(element, true).length > 0);
/** The item that the commands are about. */
const itemHere = () => (item === undefined || looking ? undefined : slide?.querySelector<HTMLElement>(`:is(li, tr)[data-line="${item}"]`)) ?? undefined;
/** Where what is selected is drawn. */
const aims = () => [...chosen.map(drawnOf), itemHere()].filter((one) => one !== undefined);

/** An object, and those of its group. */
function together(target: Target): Target[] {
  const { objects = [] } = slides[current] ?? {};
  const group = objects.find((one) => isSame(one, target))?.group;
  return group === undefined ? [target] : [target, ...objects.filter((one) => one.group === group && !isSame(one, target)).map(({ group: _, ...one }) => one)];
}
/** One object of a group was chosen alone: the others are too, if they are pointed at. */
const isAlone = ([first, ...others]: Target[]) => others.length > 0 && chosen.length === 1 && [first!, ...others].some((one) => isSame(one, chosen[0]));
/** What a click on this object selects. */
const aimedWith = (target: Target): Target[] => (isAlone(together(target)) ? [target] : together(target));

/** The objects at this point, from the top one. The empty side of a text hides nothing: what is seen there comes first. */
function pile(x: number, y: number): HTMLElement[] {
  const found = new Map<HTMLElement, HTMLElement>();
  for (const one of document.elementsFromPoint(x, y) as HTMLElement[]) {
    const object = stage.contains(one) ? thing(one)?.element ?? one.closest<HTMLElement>('h2[data-line]') : undefined;
    if (object && !found.has(object) && isThere(object)) found.set(object, one);
  }
  const reach = 3;
  const isSeen = (object: HTMLElement) => marksOf(object).some(({ left, right, top, bottom }) => x > left - reach && x < right + reach && y > top - reach && y < bottom + reach);
  const seen = [...found.keys()].filter(isSeen);
  return [...seen, ...[...found.keys()].filter((one) => !seen.includes(one))].map((object) => found.get(object)!);
}

const lineOf = (element: HTMLElement) => Number(element.dataset.line);
/** The authors are written, even when nothing says how to show them. */
const writtenAt = (element: HTMLElement) => [element, ...element.querySelectorAll<HTMLElement>('[data-line]')].map(lineOf).find((line) => line >= 0) ?? -1;

function thing(element: HTMLElement | null | undefined): Thing | undefined {
  if (!element) return undefined;
  const drawn = element.closest<HTMLElement>('[data-setting]');
  if (drawn) return { target: { line: writtenAt(drawn), setting: settingOf(drawn)! }, element: drawn, picture: false };
  const group = element.closest<HTMLElement>('.group');
  const picture = element.closest<HTMLElement>('[data-pic]');
  // A picture inside a group placed by hand: the group is what moves.
  if (picture) return { target: { line: lineOf(picture), rank: Number(picture.dataset.pic) }, element: picture, picture: true };
  if (!group) return undefined;
  const inside = group.querySelector<HTMLElement>(group.classList.contains('away') ? '.free' : ':scope > .rule:only-child');
  return { target: { line: lineOf(group) }, element: inside ?? group, picture: false };
}

function elementOf({ line, rank, setting }: Target): HTMLElement | null | undefined {
  if (setting) return slide?.querySelector<HTMLElement>(`[data-setting="${setting}"]`);
  if (rank !== undefined) return slide?.querySelector<HTMLElement>(`[data-pic="${rank}"][data-line="${line}"]`);
  return slide?.querySelector<HTMLElement>(`:is(.group, h2)[data-line="${line}"]`);
}

// ---------------------------------------------------------------- what is over what

/** Where something is really drawn: each line of a text, each picture. Not the pictures of a text, that are objects too. `now`: without what is not there. */
function marksOf(element: HTMLElement, now = false): DOMRect[] {
  const drawn = '[data-pic], img, video, canvas, table, .rule, .html, .face';
  if (element.matches(drawn)) return [element.getBoundingClientRect()];
  const whole = element.matches('.free, .raised, [data-setting]');
  const marks: DOMRect[] = [];
  const range = document.createRange();
  const walk = (node: Node): void => {
    if (node instanceof Element) {
      if (node.matches(now ? '.katex-mathml, .waiting' : '.katex-mathml') || (!whole && node.matches('[data-pic]'))) return;
      if (node.matches(drawn)) marks.push(node.getBoundingClientRect());
      else node.childNodes.forEach(walk);
    } else if (node.nodeValue?.trim()) {
      range.selectNodeContents(node);
      marks.push(...range.getClientRects());
    }
  };
  element.childNodes.forEach(walk);
  return marks;
}

const meet = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** The objects of the slide in the order of the text, with their levels, and those that overlap the selected one. */
function stacked(): { layers: Layer[]; targets: Target[]; mine: number; others: number[]; inside: number[]; meets: (a: number, b: number) => boolean } | undefined {
  const [selected] = chosen;
  if (!slide || !selected || chosen.length > 1 || looking) return undefined;
  const found = new Map<HTMLElement, Target>();
  for (const one of slide.querySelectorAll<HTMLElement>('h2[data-line], .group, [data-pic], [data-setting]')) {
    if (one.closest('.recurring') || (isNumber(one) && !isSelected(one))) continue;
    // Its level is the one of the group that is placed as a whole.
    const group = one.closest<HTMLElement>('.group:is(.free, .raised)');
    if (group && group !== one) continue;
    if (one === group || !one.matches('.group') || [...one.children].some((part) => !part.matches('.pictures'))) {
      const { element, target } = thing(one) ?? { element: one, target: { line: lineOf(one) } };
      found.set(element, target);
    }
  }
  const all = [...found.keys()];
  const own = elementOf(selected);
  const mine = all.indexOf(own?.closest<HTMLElement>('.group:is(.free, .raised)') ?? thing(own)?.element ?? own!);
  if (mine < 0 || all[mine]!.matches('h2')) return undefined;
  const layers = all.map((one, k): Layer => {
    const levels = [one, ...one.querySelectorAll(':scope > .raised')].map((part) => parseInt(getComputedStyle(part).zIndex)).filter((level) => !isNaN(level));
    const level = levels[0] ?? 0;
    return { z: Math.floor(level / 2), free: level % 2 !== 0, fixed: one.matches('h2') };
  });
  const marks = all.map((one) => marksOf(one));
  const meets = (a: number, b: number) => marks[a]!.some((one) => marks[b]!.some((other) => meet(one, other)));
  const others = [...all.keys()].filter((k) => k !== mine && meets(k, mine));
  return { layers, targets: [...found.values()], mine, others, inside: others.filter((k) => all[mine]!.contains(all[k]!)), meets };
}

/** The selected object goes past the next one that overlaps it. */
function stack(way: 1 | -1): void {
  const found = stacked();
  const next = found && nextTo(found.layers, found.mine, found.others, way);
  if (next === undefined) return;
  const { layers, targets, mine, others, inside, meets } = found!;
  // A picture written with this text would follow it: it is the one that goes the other way.
  const levels = inside.includes(next) ? pass(layers, next, [mine], way > 0 ? -1 : 1, meets) : pass(layers, mine, others.filter((one) => !inside.includes(one)), way, meets);
  if (levels) send({ type: 'stack', version, levels: [...levels].map(([k, z]) => ({ ...targets[k]!, z })) });
}

let overlaps: Overlaps = { forward: false, backward: false };
function findOverlaps(): void {
  const found = stacked();
  const has = (way: 1 | -1) => !!found && nextTo(found.layers, found.mine, found.others, way) !== undefined;
  const now = { forward: has(1), backward: has(-1) };
  if (now.forward === overlaps.forward && now.backward === overlaps.backward) return;
  overlaps = now;
  drawOverlaps(now);
  send({ type: 'overlaps', ...now });
}

/** In pixels of the slide. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function placeOf(element: HTMLElement): Box {
  const from = stage.getBoundingClientRect();
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: (left - from.left) / scale, y: (top - from.top) / scale, width: width / scale, height: height / scale };
}

/** What is around all of them. */
function around(all: Box[]): Box {
  const [x, y] = [Math.min(...all.map((one) => one.x)), Math.min(...all.map((one) => one.y))];
  return { x, y, width: Math.max(...all.map((one) => one.x + one.width)) - x, height: Math.max(...all.map((one) => one.y + one.height)) - y };
}

function put(frame: HTMLElement, ...elements: HTMLElement[]): void {
  const { x, y, width, height } = around(elements.map(placeOf));
  Object.assign(frame.style, { left: `${x * scale}px`, top: `${y * scale}px`, width: `${width * scale}px`, height: `${height * scale}px` });
}

const cellOf = (path: string) => slide?.querySelector<HTMLElement>(path ? `.cell[data-cell="${path}"]` : '.body');

/** What separates the parts of the containers: the mouse moves it. */
function drawDividers(): void {
  const lines: HTMLElement[] = [];
  for (const holder of looking ? [] : slide?.querySelectorAll<HTMLElement>('.across, .down') ?? []) {
    const across = holder.matches('.across');
    const parts = [...holder.children] as HTMLElement[];
    parts.slice(1).forEach((part, k) => {
      const [one, two, around] = [placeOf(parts[k]!), placeOf(part), placeOf(holder)];
      const line = document.createElement('div');
      line.className = across ? 'beside' : 'stacked';
      line.title = labels?.resize ?? '';
      const middle = (across ? one.x + one.width + two.x : one.y + one.height + two.y) / 2;
      Object.assign(line.style, across ? { left: `${middle * scale}px`, top: `${around.y * scale}px`, height: `${around.height * scale}px` } : { top: `${middle * scale}px`, left: `${around.x * scale}px`, width: `${around.width * scale}px` });
      line.addEventListener('pointerdown', (event) => event.button === 0 && share(event, holder, parts, k, across));
      lines.push(line);
    });
  }
  dividers.replaceChildren(...lines);
}

/** Sizes that are easy to read. */
const usual = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4];

/** When the last click on a separation was. */
let clicked = -Infinity;

/** Moves what separates the part `k` from the next one. Two clicks: the same size for all. */
function share(event: PointerEvent, holder: HTMLElement, parts: HTMLElement[], k: number, across: boolean): void {
  event.preventDefault();
  event.stopPropagation();
  const { columnGap, paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(holder);
  const taken = (across ? [paddingLeft, paddingRight] : [paddingTop, paddingBottom]).reduce((sum, one) => sum + parseFloat(one), parseFloat(columnGap || '0') * (parts.length - 1));
  const room = (across ? holder.clientWidth : holder.clientHeight) - taken;
  // Next to a container that fits its content, the sizes are the ones on the screen.
  const isFit = (one: HTMLElement) => one.classList.contains('fit');
  const measured = parts.some(isFit);
  const shares = parts.map((one) => (measured ? (across ? one.offsetWidth : one.offsetHeight) / room : parseFloat(one.style.flexGrow) / 100));
  const [one, two] = [parts[k]!, parts[k + 1]!];
  const both = shares[k]! + shares[k + 1]!;
  let moved = false;
  // The line under the mouse has to stay.
  document.body.classList.add('sharing', across ? 'beside' : 'stacked');
  track(
    event,
    (now, dx, dy) => {
      const by = across ? dx : dy;
      if (!moved && Math.abs(by) * scale < 3) return;
      if (!moved && measured) {
        for (const part of [one, two]) part.classList.remove('fit');
        parts.forEach((part, k) => isFit(part) || (part.style.flexGrow = String(shares[k]! * 100)));
      }
      moved = true;
      let first = limit(shares[k]! + by / room, 0.05, both - 0.05);
      const near = now.altKey ? undefined : usual.find((value) => Math.abs(value - first) < 0.015 || Math.abs(both - value - first) < 0.015);
      if (near !== undefined) first = Math.abs(near - first) < 0.015 ? near : both - near;
      else first = Math.round(first * 100) / 100;
      one.style.flexGrow = String(first * 100);
      two.style.flexGrow = String((both - first) * 100);
      layout(slide!);
      outline();
    },
    (cancelled) => {
      document.body.classList.remove('sharing', 'beside', 'stacked');
      if (!moved && !cancelled) {
        if (event.timeStamp - clicked < 400) sendShares(holder, parts.map(() => 1));
        clicked = event.timeStamp;
        return;
      }
      if (cancelled) return again();
      sendShares(holder, parts.map((part) => (isFit(part) ? 'fit' : parseFloat(part.style.flexGrow))));
    },
  );
}

function sendShares(holder: HTMLElement, shares: (number | 'fit')[]): void {
  redraw();
  send({ type: 'shares', version, path: holder.dataset.cell ?? '', shares });
}

/** Draws the box and the handles of the selected object, and its container. */
function outline(): void {
  const holder = cell && !looking ? cellOf(cell) : undefined;
  find('cell').hidden = !holder;
  if (holder) put(find('cell'), holder);
  if (!document.body.classList.contains('sharing')) drawDividers();
  outlineSelected();
  if (!tracking) findOverlaps();
}

function outlineSelected(): void {
  const all = looking ? [] : chosen.flatMap((one) => drawnOf(one) ?? []).filter(isThere);
  const [first] = all;
  const several = all.length > 1;
  const frame = (name: string, ...elements: HTMLElement[]) => {
    const one = document.createElement('div');
    one.className = name;
    put(one, ...elements);
    return one;
  };
  const others = chosen.length === 1 ? together(chosen[0]!).slice(1).flatMap((one) => drawnOf(one) ?? []) : [];
  const line = itemHere();
  each.replaceChildren(...(several ? all.map((one) => frame('one', one)) : []), ...(first && others.length ? [frame('whole', first, ...others)] : []), ...(line && isThere(line) ? [frame('item', line)] : []));
  document.body.classList.toggle('numbering', chosen[0]?.setting === 'numbers');
  box.hidden = !first;
  if (!first) return;
  put(box, ...all);
  box.dataset.name = several && !can.includes('group') ? name ?? '' : '';
  const found = thing(first);
  // In the flow, one end of a line stays where it is.
  const ends = (isUpright(first) ? ['n', 's'] : ['w', 'e']).slice(first.matches('.free') ? 0 : 1);
  // In its corner, a number grows towards the slide.
  const isSetting = !!settingOf(first);
  const handles = several ? (all.some(grows) ? ['se'] : []) : !found ? [] : isNumber(first) ? [first.matches('.free') ? 'se' : 'nw'] : isSetting ? [...(first.matches('.hosts, .logos') ? [] : ['e']), 'se'] : found.picture ? ['nw', 'ne', 'sw', 'se'] : isRule(first) ? ends : ['e'];
  box.classList.toggle('thin', !several && isRule(first));
  box.classList.toggle('small', isNumber(first));
  box.classList.toggle('several', several);
  // What a handle does depends on what is selected.
  handles.push(String(several));
  if (box.dataset.handles === handles.join()) return;
  box.dataset.handles = handles.join();
  box.replaceChildren(
    ...handles.slice(0, -1).map((side) => {
      const handle = document.createElement('div');
      handle.className = side;
      handle.addEventListener('pointerdown', (event) => {
        const one = drawnOf(chosen[0]!)!;
        if (several) return enlargeAll(event);
        if (isRule(one)) return stretch(event, side === 'w' || side === 'n');
        return settingOf(one) && side !== 'e' ? enlarge(event, side === 'nw') : resize(event, side.includes('w'));
      });
      return handle;
    }),
  );
}
/** Among several objects, those that get larger with the frame. A text keeps its size. */
const grows = (element: HTMLElement) => element.matches('[data-pic]') || isRule(element);

// ---------------------------------------------------------------- moving and resizing

const [least, most] = [3, 100];
const limit = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));
/** Whole numbers are easy to read and to align. With Alt, finer. */
const round = (value: number, event: { altKey: boolean }) => (event.altKey ? Math.round(value * 10) / 10 : Math.round(value));

interface Lifted {
  target: Target;
  element: HTMLElement;
  /** The width to write, when it had none that still means the same. Or the height of a vertical line. */
  length?: number;
}

/** Takes an object out of the flow, where it is. */
function lift(found: Thing, place = placeOf(found.element)): Lifted {
  const group = found.element.closest<HTMLElement>('.group.free');
  if (group) return { target: { line: lineOf(group) }, element: group };
  const { element, target, picture } = found;
  if (element.classList.contains('free')) return { target, element };
  const [width, height] = sizes[format];
  element.classList.add('free');
  element.style.left = `${(place.x / width) * 100}%`;
  element.style.top = `${(place.y / height) * 100}%`;
  if (isNumber(element)) return { target, element };
  let length: number | undefined;
  if (isRule(element)) {
    const upright = isUpright(element);
    length = Math.round((upright ? place.height / height : place.width / width) * 100);
    element.style[upright ? 'height' : 'width'] = `${length}%`;
    element.closest('.group')!.classList.add('away');
  } else if (picture) {
    length = Math.max(least, Math.round((place.width / width) * 100));
    element.dataset.w = String(length);
    const row = element.closest<HTMLElement>('.pictures')!;
    row.classList.toggle('away', [...row.children].every((one) => one.classList.contains('free')));
    const holder = row.closest<HTMLElement>('.group')!;
    holder.classList.toggle('away', [...holder.children].every((one) => one.matches('.free, .away')));
  } else {
    // A text that was wrapped stays wrapped in the same way.
    const wanted = element.style.width;
    element.style.width = '';
    if (wanted || element.offsetWidth > place.width + 1) length = Math.min(most, Math.ceil((place.width / width) * 100));
    element.style.width = length === undefined ? '' : `${length}%`;
  }
  layout(slide!);
  return { target, element, ...(length === undefined ? {} : { length }) };
}

/** Objects that move together, where they were. */
type Held = { lifted: Lifted; from: Box }[];

/** Takes several objects out of the flow. The first one comes first. */
function hold(targets: Target[]): Held {
  // A text goes before the pictures that it holds: they go with it.
  const things = targets.flatMap((one) => thing(elementOf(one)) ?? []);
  const places = new Map(things.map((one) => [one, placeOf(one.element)]));
  const lifted = new Map(things.toSorted((a, b) => Number(a.picture) - Number(b.picture)).map((one) => [one, lift(one, places.get(one))]));
  const all = things.map((one) => lifted.get(one)!);
  return all.filter((one, k) => all.findIndex(({ element }) => element === one.element) === k).map((one) => ({ lifted: one, from: placeOf(one.element) }));
}

/** The mouse is moving something. */
let tracking = false;

/** Calls `moved` until the button is released, then `end`. */
function track(event: PointerEvent, moved: (event: PointerEvent, dx: number, dy: number) => void, end: (cancelled: boolean) => void): void {
  const { clientX, clientY, pointerId } = event;
  tracking = true;
  frame.setPointerCapture(pointerId);
  const move = (now: PointerEvent) => moved(now, (now.clientX - clientX) / scale, (now.clientY - clientY) / scale);
  const stop = (now: Event) => {
    frame.removeEventListener('pointermove', move);
    frame.removeEventListener('pointerup', stop);
    frame.removeEventListener('pointercancel', stop);
    tracking = false;
    end(now.type === 'pointercancel');
  };
  frame.addEventListener('pointermove', move);
  frame.addEventListener('pointerup', stop);
  frame.addEventListener('pointercancel', stop);
}

/** The next text will be drawn, even if it is the same: the slide is not as it was. */
const redraw = () => (shown = '?');

/** Moves an object with the mouse, and those that go with it. Without moving, it is a click. */
function drag(event: PointerEvent, found: Thing): void {
  const { target } = found;
  let held: Held | undefined;
  let at: [number, number][] = [];
  track(
    event,
    (now, dx, dy) => {
      if (!held && Math.hypot(dx, dy) * scale < 4) return;
      if (!held) {
        const all = isChosen(target) ? [target, ...chosen.filter((one) => !isSame(one, target))] : aimedWith(target);
        held = hold(all);
        if (!isChosen(target)) take(held.map(({ lifted }) => lifted.target));
        document.body.classList.add('moving');
      }
      const { x, y } = held[0]!.from;
      const [width, height] = sizes[format];
      at = moveTo(held, [round(((x + dx) / width) * 100, now), round(((y + dy) / height) * 100, now)]);
    },
    (cancelled) => {
      document.body.classList.remove('moving');
      if (!held) return cancelled ? undefined : click(event, found);
      if (cancelled || !at.length) return again();
      place(held, at);
    },
  );
}

/** Selects an object, or its group. */
function click(event: PointerEvent, { target }: Thing): void {
  const all = aimedWith(target);
  if (all.length > 1) choose(all);
  else pick(aimed(event), event);
}

/** Adds an object to the selection, or takes it out, with its group. */
function toggle({ target }: Thing): void {
  if (target.setting) return;
  const all = together(target);
  const others = objectsIn(chosen).filter((one) => !all.some((other) => isSame(one, other)));
  if (!isChosen(target)) choose([...others, ...all]);
  else if (others.length) choose(others);
}
/** What can go together: neither a title, nor what the settings draw. */
const objectsIn = (targets: Target[]) => targets.filter((one) => slides[current]?.objects.some((other) => isSame({ line: other.line, ...(other.rank === undefined ? {} : { rank: other.rank }) }, one)));

/** Draws a frame, and selects what is inside. */
function lasso(event: PointerEvent, found: Thing | undefined): void {
  const frame = find('lasso');
  const from = stage.getBoundingClientRect();
  const { clientX, clientY, shiftKey } = event;
  let area: DOMRect | undefined;
  track(
    event,
    (now, dx, dy) => {
      if (!area && Math.hypot(dx, dy) * scale < 4) return;
      area = new DOMRect(Math.min(clientX, now.clientX), Math.min(clientY, now.clientY), Math.abs(now.clientX - clientX), Math.abs(now.clientY - clientY));
      frame.hidden = false;
      hover.hidden = true;
      Object.assign(frame.style, { left: `${area.x - from.x}px`, top: `${area.y - from.y}px`, width: `${area.width}px`, height: `${area.height}px` });
    },
    (cancelled) => {
      frame.hidden = true;
      if (cancelled) return;
      if (!area) return found ? toggle(found) : shiftKey ? undefined : pick(aimed(event), event);
      const all = [...(shiftKey ? objectsIn(chosen) : []), ...caught(area).flatMap(together)];
      if (all.length) choose(all.filter((one, k) => all.findIndex((other) => isSame(one, other)) === k));
    },
  );
}

/** The objects that are entirely in a frame, by what is really drawn of them. */
function caught({ left, right, top, bottom }: DOMRect): Target[] {
  const near = 4;
  return (slides[current]?.objects ?? []).map(({ group: _, ...one }) => one).filter((one) => {
    const element = drawnOf(one);
    const marks = element && isThere(element) ? marksOf(element) : [];
    return marks.length > 0 && marks.every((mark) => mark.left > left - near && mark.right < right + near && mark.top > top - near && mark.bottom < bottom + near);
  });
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** Draws objects somewhere else, in % of the slide: the first one goes there, the others follow. They stay inside. */
function moveTo(held: Held, [left, top]: [number, number]): [number, number][] {
  const [width, height] = sizes[format];
  const [first] = held;
  const all = around(held.map(({ from }) => from));
  /** The first one can go as far as all of them stay inside. */
  const inside = (value: number, start: number, { from, size, whole }: { from: number; size: number; whole: number }) =>
    limit(value, Math.ceil(((start - from) / whole) * 1000) / 10, Math.floor(((start - from + whole - size) / whole) * 1000) / 10);
  const x = inside(left, first!.from.x, { from: all.x, size: all.width, whole: width });
  const y = inside(top, first!.from.y, { from: all.y, size: all.height, whole: height });
  const by = [x - (first!.from.x / width) * 100, y - (first!.from.y / height) * 100] as const;
  const places = held.map(({ from, lifted: { element } }): [number, number] => {
    const at: [number, number] = [tenth((from.x / width) * 100 + by[0]), tenth((from.y / height) * 100 + by[1])];
    element.style.left = `${at[0]}%`;
    element.style.top = `${at[1]}%`;
    return at;
  });
  hover.hidden = true;
  outline();
  return places;
}

/** Writes where the objects are. `lengths`: those that changed. */
function place(held: Held, at: [number, number][], lengths: (number | undefined)[] = held.map(({ lifted }) => lifted.length)): void {
  redraw();
  const moves = held.map(({ lifted: { target } }, k): Move => ({ target, at: at[k]!, ...(lengths[k] === undefined ? {} : { length: lengths[k] }) }));
  if (moves.length > 1) send({ type: 'places', version, moves });
  else send({ type: 'place', version, ...moves[0]! });
}

/** What Ctrl and the arrows are moving. It is written when Ctrl is released: one change to undo, however far it went. */
let nudged: { held: Held; at: [number, number][] } | undefined;
/** What was asked since then, until the slide is drawn again. */
let late: (() => void)[] | undefined;

/** Moves the selected objects: the first one goes to the next whole number, in %, or by a tenth. */
function nudge(way: Way, fine: boolean): void {
  if (late) return void late.push(() => nudge(way, fine));
  if (!nudged) {
    reveal();
    const held = hold(chosen);
    if (!held.length) return;
    const [width, height] = sizes[format];
    nudged = { held, at: held.map(({ from: { x, y } }) => [(x / width) * 100, (y / height) * 100]) };
    take(held.map(({ lifted }) => lifted.target));
    document.body.classList.add('moving');
  }
  const [at] = nudged.at;
  const unit = fine ? 1 : 10;
  const next = (value: number, by: number) => {
    const tenths = Math.round(value * 10);
    return (by ? (by > 0 ? Math.floor(tenths / unit) + 1 : Math.ceil(tenths / unit) - 1) * unit : tenths) / 10;
  };
  nudged.at = moveTo(nudged.held, [next(at![0], Number(way === 'right') - Number(way === 'left')), next(at![1], Number(way === 'down') - Number(way === 'up'))]);
}

function settle(): void {
  if (late) return void late.push(settle);
  if (!nudged) return;
  const { held, at } = nudged;
  nudged = undefined;
  late = [];
  document.body.classList.remove('moving');
  place(held, at);
}

/** The slide is drawn again: what was asked meanwhile. */
function resume(): void {
  const asked = late;
  late = undefined;
  asked?.forEach((act) => act());
}

/** Puts the slide back as the text says. */
function again(): void {
  redraw();
  draw();
}

/** The only object that is selected. */
const single = () => (chosen.length === 1 ? thing(elementOf(chosen[0]!)) : undefined);

/** Makes several objects larger or smaller, from the top left corner of what is around them. */
function enlargeAll(event: PointerEvent): void {
  event.preventDefault();
  event.stopPropagation();
  let held: Held | undefined;
  let at: [number, number][] = [];
  let lengths: (number | undefined)[] = [];
  const [width, height] = sizes[format];
  track(
    event,
    (_, dx, dy) => {
      if (!held && Math.hypot(dx, dy) * scale < 3) return;
      if (!held) {
        held = hold(chosen);
        document.body.classList.add('moving');
      }
      const all = around(held.map(({ from }) => from));
      const by = limit(Math.max((all.width + dx) / all.width, (all.height + dy) / all.height), 0.1, Math.min((width - all.x) / all.width, (height - all.y) / all.height));
      at = held.map(({ from }) => [tenth(((all.x + (from.x - all.x) * by) / width) * 100), tenth(((all.y + (from.y - all.y) * by) / height) * 100)]);
      lengths = held.map(({ from, lifted: { element, length } }, k) => {
        element.style.left = `${at[k]![0]}%`;
        element.style.top = `${at[k]![1]}%`;
        if (!grows(element)) return length;
        const upright = isUpright(element);
        const next = limit(tenth((upright ? from.height / height : from.width / width) * 100 * by), 1, most);
        if (isRule(element)) element.style[upright ? 'height' : 'width'] = `${next}%`;
        else element.dataset.w = String(next);
        return next;
      });
      layout(slide!);
      outline();
    },
    (cancelled) => {
      document.body.classList.remove('moving');
      if (!held) return;
      if (cancelled) return again();
      place(held, at, lengths);
    },
  );
}

function resize(event: PointerEvent, left: boolean): void {
  event.preventDefault();
  event.stopPropagation();
  const found = single();
  if (!found || !slide) return;
  const { element, target, picture } = found;
  const from = placeOf(element);
  const free = element.classList.contains('free');
  const whole = sizes[format][0];
  const room = picture ? roomFor(slide, element) : free ? whole : element.parentElement!.clientWidth;
  // A picture in the flow is centered: its two sides move together.
  const factor = (left ? -1 : 1) * (picture && !free ? 2 : 1);
  let w: number | undefined;
  let at: [number, number] | undefined;
  track(
    event,
    (now, dx) => {
      const widest = !free ? most : left ? ((from.x + from.width) / room) * 100 : ((whole - from.x) / room) * 100;
      w = limit(round(((from.width + dx * factor) / room) * 100, now), least, Math.min(most, Math.floor(widest * 10) / 10));
      if (picture) {
        element.dataset.w = String(w);
        element.dataset.fixed = '';
        layout(slide!);
      } else element.style.width = `${w}%`;
      if (free && left) {
        at = [Math.round(((from.x + from.width - (w * room) / 100) / whole) * 1000) / 10, parseFloat(element.style.top)];
        element.style.left = `${at[0]}%`;
      }
      outline();
    },
    (cancelled) => {
      if (cancelled || w === undefined) return again();
      redraw();
      send({ type: 'place', version, target, length: w, ...(at ? { at } : {}) });
    },
  );
}

/** Changes the size of what the settings draw. In its corner, the number grows on the opposite side. */
function enlarge(event: PointerEvent, back: boolean): void {
  event.preventDefault();
  event.stopPropagation();
  const found = single();
  if (!found) return;
  const { element, target } = found;
  const { x, y, width, height } = placeOf(element);
  const [unit, name] = isNumber(element) ? [numberSize, 'px'] : [1, 'em'];
  const from = (parseFloat(element.style.fontSize) || unit) / unit;
  const way = back ? -1 : 1;
  const [right, bottom] = back ? [x + width, y + height] : [sizes[format][0] - x, sizes[format][1] - y];
  // A block in the flow is centered: its two sides move together, and its text can wrap.
  const wide = isNumber(element) || element.classList.contains('free') ? 1 : 2;
  const most = isNumber(element) ? from * Math.min(right / width, bottom / height) : 4;
  let size: number | undefined;
  track(
    event,
    (now, dx, dy) => {
      const by = 1 + Math.max((way * dx * wide) / width, (way * dy) / height);
      size = limit(Math.round(from * by * 20) / 20, 0.5, Math.floor(most * 20) / 20);
      element.style.fontSize = `${size * unit}${name}`;
      layout(slide!);
      outline();
    },
    (cancelled) => {
      if (cancelled || size === undefined) return again();
      redraw();
      send({ type: 'place', version, target, size });
    },
  );
}

/** Moves one end of a line: the first one, or the last one. */
function stretch(event: PointerEvent, first: boolean): void {
  event.preventDefault();
  event.stopPropagation();
  const found = single();
  if (!found || !slide) return;
  const { element, target } = found;
  const upright = isUpright(element);
  const free = element.classList.contains('free');
  const place = placeOf(element);
  const [start, size] = upright ? [place.y, place.height] : [place.x, place.width];
  const whole = sizes[format][upright ? 1 : 0];
  const holder = element.parentElement!;
  const room = free ? whole : upright ? holder.clientHeight : holder.clientWidth;
  // Centered: its two ends move together.
  const factor = !free && !upright && getComputedStyle(element).alignSelf === 'center' ? 2 : 1;
  const [left, top] = [parseFloat(element.style.left), parseFloat(element.style.top)];
  let length: number | undefined;
  let at: [number, number] | undefined;
  track(
    event,
    (now, dx, dy) => {
      const by = upright ? dy : dx;
      if (first) {
        const end = ((start + size) / whole) * 100;
        const from = limit(round(((start + by) / whole) * 100, now), 0, end - 1);
        length = Math.round((end - from) * 10) / 10;
        at = upright ? [left, from] : [from, top];
        element.style[upright ? 'top' : 'left'] = `${from}%`;
      } else {
        const longest = free ? ((whole - start) / whole) * 100 : most;
        length = limit(round(((size + by * factor) / room) * 100, now), 1, Math.floor(longest * 10) / 10);
      }
      element.style[upright ? 'height' : 'width'] = `${length}%`;
      layout(slide!);
      outline();
    },
    (cancelled) => {
      if (cancelled || length === undefined) return again();
      redraw();
      send({ type: 'place', version, target, length, ...(at ? { at } : {}) });
    },
  );
}

/** Puts the cursor in the text, at the line that was clicked. */
function pick(element: HTMLElement, event?: MouseEvent, edit = false): void {
  const target = element.closest<HTMLElement>('[data-line]');
  const holder = element.closest<HTMLElement>('.cell, .body');
  // An empty place: what is added next goes there.
  if (holder && !(target && holder.contains(target))) return send({ type: 'cell', path: holder.dataset.cell ?? '', edit });
  if (!target) return;
  const { pic } = target.dataset;
  const drawn = target.closest<HTMLElement>('[data-setting]');
  const word = event && edit && !drawn ? wordAt(target, event) : undefined;
  send({ type: 'pick', line: drawn ? writtenAt(target) : lineOf(target), below: event && !drawn ? linesAbove(target, event) : 0, edit, ...(word ? { word } : {}), ...(pic === undefined ? {} : { rank: Number(pic) }), ...(drawn ? { setting: settingOf(drawn)! } : {}) });
}

/** Lines of the source between the start of the element and the mouse. */
function linesAbove(element: HTMLElement, event: MouseEvent): number {
  const caret = element.matches('p, li, h3') ? document.caretRangeFromPoint(event.clientX, event.clientY) : null;
  if (!caret || !element.contains(caret.startContainer)) return 0;
  const range = document.createRange();
  range.setStart(element, 0);
  range.setEnd(caret.startContainer, caret.startOffset);
  return range.cloneContents().querySelectorAll('br:not(.in)').length;
}

/** The word under the mouse, and how many times it is already in its line. */
function wordAt(element: HTMLElement, { clientX, clientY }: MouseEvent): [text: string, others: number] | undefined {
  const caret = document.caretRangeFromPoint(clientX, clientY);
  const node = caret?.startContainer;
  if (!(node instanceof Text) || !element.contains(node) || node.parentElement!.closest('.katex, .cite')) return undefined;
  const words = (text: string) => [...text.matchAll(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)];
  const found = words(node.data).find(({ index, 0: word }) => index <= caret!.startOffset && index + word.length >= caret!.startOffset);
  if (!found) return undefined;
  const range = document.createRange();
  range.setStart(element, 0);
  range.setEnd(node, found.index);
  const before = range.cloneContents();
  before.querySelectorAll('.katex, .cite').forEach((one) => one.remove());
  before.querySelectorAll('td, th').forEach((one) => one.prepend(' '));
  before.querySelectorAll('br:not(.in)').forEach((one) => one.replaceWith('\n'));
  return [found[0], words(before.textContent!.split('\n').at(-1)!).filter(([word]) => word === found[0]).length];
}

// ---------------------------------------------------------------- events

addEventListener('message', ({ data }: MessageEvent<ToPreview>) => {
  if (data.type === 'stack') return stack(data.way);
  if (data.type === 'free') {
    reveal();
    const found = single();
    if (!found) return;
    const { target, element, length } = lift(found);
    const [width, height] = sizes[format];
    const { x, y } = placeOf(element);
    redraw();
    send({ type: 'place', version, target, at: [Math.round((x / width) * 100), Math.round((y / height) * 100)], ...(length === undefined ? {} : { length }) });
    return;
  }
  if (data.type === 'deck') {
    if (data.format !== format) measured.clear();
    ({ format, version, slides, labels } = data);
    looking = data.look !== undefined;
    if (!looking) {
      const used = new Set(slides.map(({ html }) => drawingOf(html)));
      measured = new Map([...measured].filter(([drawing]) => used.has(drawing)));
    }
    measureNext(300);
    find('look').hidden = !looking;
    find('where').textContent = data.look ?? '';
    find('return').textContent = `← ${labels.back}`;
    document.body.classList.toggle('looking', looking);
    back.title = back.ariaLabel = labels.previous;
    forth.title = forth.ariaLabel = labels.next;
    find('play').title = find('play').ariaLabel = labels.play;
    find('notes-title').textContent = labels.notes;
    find('clicks-title').textContent = labels.animation;
    find('warning').textContent = labels.overflow;
    find('hidden').textContent = labels.hidden;
    find('empty').textContent = labels.empty;
    drawPair(slides[1]?.html ?? '', format, data.sample, labels);
    fit();
  }
  ({ current, chosen, kind, name, can, cell, item, clips } = data);
  if (data.type === 'deck' && nudged) {
    nudged = undefined;
    document.body.classList.remove('moving');
  }
  draw();
  if (data.type === 'deck') resume();
});

function go(by: number): void {
  const index = next(by);
  if (!looking && index !== undefined) send({ type: 'slide', index });
}

// ---------------------------------------------------------------- from an object to another, with the keys

/** Something that Tab can reach: an object, or a container still empty. */
interface Stop {
  go: () => void;
  target?: Target;
  path?: string;
}

/** In the order of the text. */
function stops(): Stop[] {
  if (!slide) return [];
  const all = [...slide.querySelectorAll<HTMLElement>('h2[data-line], .group, [data-pic], .cell:empty, .about [data-setting]')]
    .filter((one) => !one.closest('.recurring') && !(settingOf(one) && writtenAt(one) < 0));
  return all.flatMap((element): Stop[] => {
    if (element.matches('.cell')) {
      const path = element.dataset.cell!;
      return [{ path, go: () => send({ type: 'cell', path, edit: false }) }];
    }
    // The pictures are reached one by one. What is left of their group is the text around them.
    if (element.matches('.group') && [...element.children].every((one) => one.matches('.pictures'))) return [];
    const target: Target = element.matches('h2') ? { line: lineOf(element) } : thing(element)!.target;
    return [{ target, go: () => choose(aimedWith(target)) }];
  });
}

/** Selects objects. It shows at once: the text follows. */
function choose(targets: Target[]): void {
  if (targets.length !== chosen.length || !targets.every(isChosen)) take(targets);
  outline();
  if (targets.length > 1) send({ type: 'choose', targets });
  else send({ type: 'pick', ...targets[0]!, below: 0, edit: false });
}
/** Until the text answers, nothing more is known of them. */
function take(targets: Target[]): void {
  [chosen, name, item] = [targets, undefined, undefined];
}

/** Goes to the object after, or before. Returns false if there is none. */
function move(by: 1 | -1): boolean {
  const all = stops();
  const isHere = ({ target, path }: Stop) => (chosen.length ? !!target && chosen.some((one) => (one.setting ? target.setting === one.setting : isSame(one, target))) : path !== undefined && path === cell);
  const from = by > 0 ? all.findLastIndex(isHere) : all.findIndex(isHere);
  // A title that is not shown is above everything.
  const found = from >= 0 ? all[from + by] : chosen.length && by < 0 ? undefined : by > 0 ? all[0] : all.at(-1);
  found?.go();
  return !!found;
}

/** The length of each selected picture or line, in %, as `w` or `h` would say it. */
function drawn(): (number | null)[] {
  reveal();
  return chosen.map((one) => drawnLength(thing(elementOf(one))) ?? null);
}
function drawnLength(found: Thing | undefined): number | undefined {
  if (!found || !slide || !(found.picture || isRule(found.element))) return undefined;
  const { element, picture } = found;
  const { width, height } = placeOf(element);
  if (picture) return (width / roomFor(slide, element)) * 100;
  const free = element.classList.contains('free');
  const holder = element.parentElement!;
  if (isUpright(element)) return (height / (free ? sizes[format][1] : holder.clientHeight)) * 100;
  return (width / (free ? sizes[format][0] : holder.clientWidth)) * 100;
}

// ---------------------------------------------------------------- the mouse, the buttons and the keys

back.addEventListener('click', () => go(-1));
forth.addEventListener('click', () => go(1));
find('return').addEventListener('click', () => send({ type: 'back' }));
const toNotes = () => !looking && send({ type: 'notes' });
notes.addEventListener('click', (event) => {
  // A link is for the talk.
  event.preventDefault();
  toNotes();
});
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key !== 'Enter' || document.activeElement !== notes) return;
  toNotes();
  event.preventDefault();
});
useKeys({ send, move, go, nudge, settle, stack, drawn, act, stop: () => end(true), isBusy: () => tracking });
useClicks({
  send,
  isThere,
  changed: () => {
    document.body.classList.toggle('acting', isActing());
    hover.hidden = true;
    drawBar();
    outline();
  },
});
usePair((look) => send({ type: 'sample', look }));
stage.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || (looking && !isActing())) return;
  event.preventDefault();
  // The keys are for the slide now.
  window.focus();
  if (isActing()) return act(1);
  if (nudged) return settle();
  // With Alt, the selected object moves, even under another one.
  const same = event.altKey && pile(event.clientX, event.clientY).find(isSelected);
  const found = thing(same || aimed(event));
  if (!found || event.shiftKey) lasso(event, found);
  else drag(event, found);
});
// The frame follows the mouse while a button is down: it receives this event, whatever is under the mouse.
frame.addEventListener('dblclick', (event) => {
  const { clientX, clientY } = event;
  const target = document.elementFromPoint(clientX, clientY);
  if (looking || isActing() || event.shiftKey || !target || !stage.contains(target)) return;
  const element = aimed({ target, clientX, clientY, altKey: false });
  const found = thing(element);
  // In a group, it chooses one object. The next one goes to its text.
  if (found && chosen.length > 1 && together(found.target).length > 1) choose([found.target]);
  else pick(element, event, true);
});
// Links are for the talk: here, a click selects.
stage.addEventListener('click', (event) => (event.target as Element).closest('a') && event.preventDefault());
stage.addEventListener('pointermove', (event) => {
  const found = event.buttons || looking || isActing() ? undefined : thing(aimed(event));
  hover.hidden = !found;
  stage.style.cursor = found ? 'move' : '';
  if (found) put(hover, ...aimedWith(found.target).flatMap((one) => drawnOf(one) ?? []));
});
frame.addEventListener('pointerleave', () => (hover.hidden = true));

// Files, dropped from the explorer of VS Code or from the computer.
const hasFiles = ({ dataTransfer }: DragEvent) => !looking && !!slides.length && !!dataTransfer?.types.some((type) => type === 'Files' || type === 'text/uri-list');
const under = (event: DragEvent) => (event.target instanceof Element ? thing(event.target as HTMLElement) : undefined);
const dropping = (on: boolean) => {
  document.body.classList.toggle('dropping', on);
  if (!on) hover.hidden = true;
};
/** Before VS Code, which would otherwise take the files for itself. */
const first = (type: 'dragenter' | 'dragover' | 'drop', act: (event: DragEvent) => void) =>
  addEventListener(
    type,
    (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      act(event);
    },
    { capture: true },
  );
first('dragenter', () => dropping(true));
first('dragover', (event) => {
  event.dataTransfer!.dropEffect = 'copy';
  const found = under(event);
  hover.hidden = !found;
  if (found) put(hover, found.element);
});
addEventListener('dragleave', (event) => event.relatedTarget || dropping(false));
first('drop', async (event) => {
  dropping(false);
  const { target } = under(event) ?? {};
  // On a photo, or on a name: this author.
  if (target?.setting === 'authors') target.line = lineOf((event.target as HTMLElement).closest<HTMLElement>('[data-line]')!);
  const uris = event.dataTransfer!.getData('text/uri-list').split(/\r?\n/).filter((uri) => /^file:/i.test(uri));
  const files = uris.length ? [] : await Promise.all([...event.dataTransfer!.files].map(async (file) => ({ name: file.name, data: await file.arrayBuffer() })));
  if (uris.length || files.length) send({ type: 'drop', uris, files, ...(target ? { target } : {}) });
});
new ResizeObserver(fit).observe(frame);

send({ type: 'ready' });
