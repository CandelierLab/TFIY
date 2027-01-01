// The clicks of the slide, under it: what happens on each of them. The slide is shown as it is after one of them, chosen here or with
// the up and down arrows, or played from the start.
import type { Clip } from '../core/animate.ts';
import { isShowing } from '../core/model.ts';
import { fill } from '../i18n.ts';
import { clicksIn, run, setSteps } from '../engine/steps.ts';
import { playVideos, rewind } from '../engine/video.ts';
import type { FromPreview, Labels } from './messages.ts';

interface Hands {
  send(message: FromPreview): void;
  /** Something of it can be seen now. */
  isThere(element: HTMLElement): boolean;
  /** The slide is not as it was, or it starts to be played, or it is not any more. */
  changed(): void;
}

const find = (id: string) => document.getElementById(id)!;
const section = find('clicks');
const rows = find('steps');
const start = find('start');
/** For the videos alone. */
const play = find('play');

let hands: Hands;
let labels: Labels | undefined;
let slide: HTMLElement | undefined;
let clips: Clip[] = [];
/** The animations of what is selected, and where it is drawn. */
let mine: number[] = [];
let aims: HTMLElement[] = [];
/** On the slide of another presentation. */
let fixed = false;
/** The click after which the slide is shown. By default, after all of them. */
let step: number | undefined;
/** From the start, as during the talk. */
let acting = false;
/** The videos, where they are. */
let playing = false;
let stop = () => {};
/** The mouse is moving an animation. */
let dragging = false;
/** An animation goes to another click: the slide stays after the same one. */
let arranged = false;
/** What the rows show. */
let shown = '';

export const isActing = (): boolean => acting;
export const isAnimated = (): boolean => clicksOf() > 0;

/** `now`: this slide, once more, or another one. */
export function drawClicks(says: Labels, one: HTMLElement | undefined, now: { clips: Clip[]; mine: number[]; aims: HTMLElement[]; fixed: boolean; another: boolean }): void {
  labels = says;
  let isNew = String(now.mine) !== String(mine) || now.aims.length !== aims.length || now.aims.some((aim, k) => aim !== aims[k]);
  if (one !== slide) {
    if (acting) end();
    playing = false;
    if (now.another) step = undefined;
    slide = one;
    isNew = !arranged;
    arranged = false;
  }
  ({ clips, mine, aims, fixed } = now);
  if (step !== undefined) step = Math.min(step, clicksOf());
  if (acting) draw();
  else if (isNew) reveal();
  else {
    show();
    draw();
  }
}

const clicksOf = () => (slide ? clicksIn(slide) : 0);

/** What was just selected or changed can be seen: the slide goes to the nearest click after which it is there. */
export function reveal(): void {
  const last = clicksOf();
  const from = step ?? last;
  const near = Array.from({ length: last + 1 }, (_, k) => (from + k <= last ? from + k : last - k)).find(showsAll);
  if (near !== undefined && near !== from) step = near;
  show();
  draw();
}

function showsAll(click: number): boolean {
  if (slide) setSteps(slide, click);
  // Where the words are is not known, only what happens to them.
  const shows = mine
    .flatMap((which) => clips[which] ?? [])
    .filter((one) => one.on === 'words' && isShowing(one))
    .sort((a, b) => a.click - b.click || a.rank - b.rank);
  const last = shows.findLast((one) => one.click <= click);
  const waits = last ? last.does === 'hide' : shows[0]?.does === 'appear' && shows[0].how !== 'pale';
  return !waits && aims.every(hands.isThere);
}

/** As the audience sees it. */
function show(): void {
  stop();
  play.textContent = playing ? '⏸' : '▶';
  if (!slide) return;
  setSteps(slide, step ?? Infinity);
  if (playing) playVideos(slide);
  else rewind(slide);
}

/** The next click, or the one before. The last one ends the talk. Here, where the slide is first shown as it is at the end, the start comes after. */
export function act(by: 1 | -1): void {
  if (!slide || !isAnimated()) return;
  const now = slide;
  const count = clicksOf() + 1;
  const to = (step ?? count - 1) + by;
  if (acting && to === count) return end(true);
  if (acting && to < 0) return;
  stop();
  step = (to + count) % count;
  stop = run(now, step, by > 0 && step > 0, () => (acting || playing ? playVideos : rewind)(now));
  draw();
  hands.changed();
}

// ---------------------------------------------------------------- as during the talk

function begin(): void {
  if (!slide) return;
  [acting, playing, step] = [true, false, 0];
  show();
  playVideos(slide);
  draw();
  hands.changed();
}

export function end(redraw = false): void {
  stop();
  [acting, step] = [false, undefined];
  if (!redraw) return;
  show();
  draw();
  hands.changed();
}

// ---------------------------------------------------------------- the rows

/** What is animated. */
const nameOf = ({ on, name, what }: Clip) => (on === 'group' ? fill(labels!.clicks.group, name) : name || labels!.kinds[what]);

function saysOf({ does, color, layers }: Clip): string {
  const { clicks } = labels!;
  if (does === 'color') return color === 'normal' ? clicks.normal : fill(clicks.color, color!);
  if (does === 'play') return clicks.starts;
  if (does === 'dim') return clicks.dim;
  return does === 'hide' || (layers && !layers[0].length) ? clicks.hide : clicks.appear;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, ...content: (Node | string)[]): HTMLElementTagNameMap[K] {
  const one = document.createElement(tag);
  one.className = name;
  one.append(...content);
  return one;
}

function chip(clip: Clip): HTMLElement {
  const { which, does, color, layers } = clip;
  const sign = make('i', `sign ${does === 'layers' ? (layers![0].length ? 'appear' : 'hide') : does}`);
  if (color && color !== 'normal') sign.style.background = color;
  const one = make('button', mine.includes(which) ? 'chip on' : 'chip', sign, make('span', '', nameOf(clip)));
  one.disabled = fixed;
  one.dataset.which = String(which);
  one.title = `${nameOf(clip)} : ${saysOf(clip)}${fixed ? '' : `\n${labels!.clicks.help}`}`;
  one.addEventListener('pointerdown', (event) => event.button === 0 && !fixed && drag(event, clip, one));
  one.addEventListener('keydown', (event) => {
    const change = { ArrowLeft: 'sooner', ArrowRight: 'later', Delete: 'remove', Backspace: 'remove' } as const;
    if (event.key === 'Enter' || event.key === ' ') select(which);
    else if (event.key in change) move(which, change[event.key as keyof typeof change]);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  return one;
}

function select(which: number): void {
  hands.send({ type: 'clip', which });
  if (mine.includes(which)) reveal();
}

function move(which: number, change: 'sooner' | 'later' | 'remove' | [click: number, rank: number]): void {
  arranged = true;
  hands.send({ type: 'do', what: { type: 'animation', which, change } });
}

function draw(): void {
  const last = clicksOf();
  section.hidden = !last;
  play.hidden = !slide?.querySelector('video[data-video]');
  if (!labels || dragging) return;
  // A row drawn again between the two halves of a click would lose it.
  const now = JSON.stringify([clips, mine, last, step, acting, fixed, labels.clicks, labels.kinds]);
  if (now === shown) return;
  shown = now;
  start.textContent = acting ? `◼ ${labels.clicks.stop}` : `▶ ${labels.clicks.play}`;
  start.title = labels.clicks.playHelp;
  const head = (text: string, at: number) => {
    const one = make('button', 'head', text);
    // During the talk, the last click made. Here, the slide as it is at the end is not after one of them.
    one.ariaPressed = String(step === at);
    one.addEventListener('click', () => {
      if (acting) end();
      step = step === at ? undefined : at;
      show();
      draw();
      hands.changed();
    });
    return one;
  };
  const zone = (name: string, click: number, rank: number, ...content: Node[]) => {
    const one = make('div', `zone ${name}`, ...(name ? [make('span', 'then', labels!.clicks.then)] : []), ...content);
    one.dataset.drop = `${click},${rank}`;
    return one;
  };
  const between = (click: number) => {
    const one = make('div', 'gap');
    one.dataset.drop = `${click},0`;
    return one;
  };
  const row = (...content: Node[]) => make('div', 'row', ...content);
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.which : undefined;
  rows.replaceChildren(
    row(head(labels.start, 0)),
    between(0.5),
    ...Array.from({ length: last }, (_, k) => k + 1).flatMap((click) => {
      const here = clips.filter((clip) => clip.click === click);
      const deepest = Math.max(0, ...here.map(({ rank }) => rank));
      const zones = Array.from({ length: deepest + 1 }, (_, rank) => zone(rank ? 'after' : '', click, rank, ...here.filter((clip) => clip.rank === rank).map(chip)));
      return [row(head(fill(labels!.clicks.click, click), click), make('div', 'zones', ...zones), zone('more', click, deepest + 1)), between(click + 0.5)];
    }),
  );
  if (focused !== undefined) rows.querySelector<HTMLElement>(`[data-which="${focused}"]`)?.focus();
}

/** Moves an animation to another click. Without moving, selects what it is about. */
function drag(event: PointerEvent, clip: Clip, from: HTMLElement): void {
  event.preventDefault();
  const { clientX, clientY, pointerId } = event;
  let ghost: HTMLElement | undefined;
  let over: HTMLElement | undefined;
  dragging = true;
  // The rows stay, whatever is drawn meanwhile.
  rows.setPointerCapture(pointerId);
  const moved = (now: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(now.clientX - clientX, now.clientY - clientY) < 5) return;
      ghost = from.cloneNode(true) as HTMLElement;
      ghost.classList.add('ghost');
      document.body.append(ghost);
      rows.classList.add('sorting');
    }
    ghost.style.left = `${now.clientX + 8}px`;
    ghost.style.top = `${now.clientY + 6}px`;
    over?.classList.remove('over');
    const under = document.elementFromPoint(now.clientX, now.clientY);
    over = under?.closest<HTMLElement>('[data-drop]') ?? under?.closest('.row')?.querySelector<HTMLElement>('[data-drop]') ?? undefined;
    over?.classList.add('over');
  };
  const done = (now: Event) => {
    rows.removeEventListener('pointermove', moved);
    rows.removeEventListener('pointerup', done);
    rows.removeEventListener('pointercancel', done);
    dragging = false;
    ghost?.remove();
    rows.classList.remove('sorting');
    const place = over?.dataset.drop?.split(',').map(Number) as [number, number] | undefined;
    if (now.type === 'pointerup') {
      if (!ghost) select(clip.which);
      else if (place) move(clip.which, place);
    }
    draw();
  };
  rows.addEventListener('pointermove', moved);
  rows.addEventListener('pointerup', done);
  rows.addEventListener('pointercancel', done);
}

export function useClicks(given: Hands): void {
  hands = given;
  start.addEventListener('click', () => (acting ? end(true) : begin()));
  play.addEventListener('click', () => {
    if (acting) end();
    playing = !playing;
    show();
    draw();
    hands.changed();
  });
}
