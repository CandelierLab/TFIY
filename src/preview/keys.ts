// The keys on the slide, and the bar that shows them. In the text, a key writes; here, it acts.
import { colors, isDark } from '../core/colors.ts';
import type { FromPreview, Labels, Overlaps, Shown } from './messages.ts';

export type Way = 'up' | 'down' | 'left' | 'right';

/** What the rest of the panel does. */
interface Hands {
  send(message: FromPreview): void;
  /** Selects the object before or after. Returns false if there is none. */
  move(by: 1 | -1): boolean;
  /** Moves the selected object: `settle` writes where it is. */
  nudge(way: Way, fine: boolean): void;
  settle(): void;
  /** Shows the slide before or after. */
  go(by: number): void;
  /** The selected object goes past the next one that overlaps it. */
  stack(way: 1 | -1): void;
  /** The length of each selected object, in %, when it is a picture or a line. */
  drawn(): (number | null)[];
  /** The next click of the slide, or the one before. */
  act(by: 1 | -1): void;
  /** The slide is not played any more. */
  stop(): void;
  /** The mouse is moving something. */
  isBusy(): boolean;
}

interface Key {
  sign: string;
  label?: string;
  help?: string;
  /** Not possible here. */
  off?: boolean;
  /** The text or a list comes next: what is typed until then is not for the slide. */
  leaves?: boolean;
  /** Works while it is held down. */
  held?: boolean;
  act(): void;
}

const bar = document.getElementById('keys')!;
const arrows: Record<string, Way> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

let hands: Hands;
let labels: Labels | undefined;
let shown: Pick<Shown, 'kind' | 'can' | 'name'> & { animated: boolean } = { kind: 'none', can: [], animated: false };
let overlaps: Overlaps = { forward: false, backward: false };
/** On the slide of another presentation, nothing can be changed. Without a slide, one can be added. */
let mode: 'slide' | 'empty' | 'looking' | 'acting' = 'empty';
/** The colors are proposed instead of the keys of the object. */
let painting = false;
let leaving: ReturnType<typeof setTimeout> | undefined;

// ---------------------------------------------------------------- what each key does

function adding({ kinds, keys }: Labels): Key[] {
  const insert = (sign: string, label: string, what: 'text' | 'picture' | 'math' | 'horizontal', more: Partial<Key> = { leaves: true }): Key => ({ sign, label, ...more, act: () => hands.send({ type: 'do', what: { type: 'insert', what } }) });
  const slide: Key = { sign: 'N', label: keys.addSlide, leaves: true, act: () => hands.send({ type: 'do', what: { type: 'addSlide' } }) };
  if (mode === 'empty') return [slide];
  return [
    insert('T', kinds.text, 'text'),
    insert('I', kinds.picture, 'picture'),
    insert('E', kinds.math, 'math'),
    insert('L', kinds.line, 'horizontal', { help: keys.vertical }),
    { sign: 'S', label: keys.split, off: !shown.can.includes('split'), act: () => hands.send({ type: 'do', what: { type: 'split' } }) },
    slide,
  ];
}

/** For the selected object. Several signs with the same label are shown together. */
function changing({ keys }: Labels): Key[] {
  if (mode === 'empty') return [];
  const { can } = shown;
  const scale = (sign: string, by: 1 | -1): Key => ({ sign, held: true, act: () => hands.send({ type: 'scale', by, drawn: hands.drawn() }) });
  return [
    ...(can.includes('size') ? [{ ...scale('+', 1) }, { ...scale('−', -1), label: keys.size }] : []),
    ...(can.includes('color') ? [{ sign: 'C', label: keys.color, act: () => paint(true) }] : []),
    ...(overlaps.forward || overlaps.backward
      ? [
          { sign: 'F', label: keys.forward, help: keys.forwardHelp, off: !overlaps.forward, act: () => hands.stack(1) },
          { sign: 'B', label: keys.backward, help: keys.backwardHelp, off: !overlaps.backward, act: () => hands.stack(-1) },
        ]
      : []),
    ...(can.includes('group') ? [{ sign: 'G', label: keys.group, help: keys.groupHelp, act: () => hands.send({ type: 'do', what: { type: 'group' } }) }] : []),
    ...(can.includes('ungroup') ? [{ sign: `${keys.shift} G`, label: keys.ungroup, act: () => hands.send({ type: 'do', what: { type: 'ungroup' } }) }] : []),
    ...(can.includes('auto') ? [{ sign: 'A', label: keys.auto, help: keys.autoHelp, act: () => hands.send({ type: 'do', what: { type: 'place', free: false } }) }] : []),
    ...(can.includes('remove') ? [{ sign: keys.delete, label: keys.remove, act: () => hands.send({ type: 'remove' }) }] : []),
  ];
}

const toText = (): Key => ({ sign: labels!.keys.enter, label: labels!.keys.toText, leaves: true, act: () => hands.send({ type: 'write' }) });

/** The key in the bar for what was typed. `=` is `+` without Shift, on most keyboards. */
function keyFor({ key, shiftKey }: KeyboardEvent): Key | undefined {
  if (key === 'Enter') return mode === 'empty' ? undefined : toText();
  const sign = key === 'Delete' || key === 'Backspace' ? labels!.keys.delete : key === '=' ? '+' : key === '-' ? '−' : key.toLowerCase() === 'g' && shiftKey ? `${labels!.keys.shift} G` : key.toUpperCase();
  return [...adding(labels!), ...changing(labels!)].find((one) => one.sign === sign && !one.off);
}

function press(key: Key): void {
  if (key.leaves) {
    clearTimeout(leaving);
    leaving = setTimeout(stay, 1000);
  }
  key.act();
}

function stay(): void {
  clearTimeout(leaving);
  leaving = undefined;
}

// ---------------------------------------------------------------- the bar

export function drawKeys(says: Labels, now: typeof shown, where: typeof mode): void {
  labels = says;
  shown = now;
  mode = where;
  painting = false;
  draw();
}

/** Once the slide is drawn. */
export function drawOverlaps(now: Overlaps): void {
  overlaps = now;
  if (!painting) draw();
}

function draw(): void {
  bar.hidden = !labels || mode === 'looking';
  if (bar.hidden) return;
  const { keys, kinds } = labels!;
  const row = (...content: (Node | string)[]) => {
    const line = document.createElement('div');
    line.append(...content);
    return line;
  };
  if (mode === 'empty') return bar.replaceChildren(row(...adding(labels!).map(draws)));
  if (mode === 'acting') return bar.replaceChildren(row(labels!.clicks.playing));
  const kind = document.createElement('b');
  kind.textContent = shown.name ?? kinds[shown.kind];
  /** How to go elsewhere: not the same from the text and from the slide. Both take their place, so that nothing moves below while the mouse is pressed there. */
  const way = (from: 'in-text' | 'on-slide', ...content: HTMLElement[]) => {
    const one = row(...content);
    one.className = from;
    return one;
  };
  const says = (sign: string, label: string) => {
    const one = document.createElement('span');
    one.className = 'key';
    one.append(cap(sign), label);
    return one;
  };
  const moves = says(`${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} ↑ ↓ ← →`, keys.move);
  moves.title = keys.moveHelp;
  const several = says(keys.shift, keys.several);
  several.title = keys.severalHelp;
  bar.replaceChildren(
    row(...adding(labels!).map(draws)),
    // What can be deleted can be moved.
    row(...(painting ? inks() : [kind, ...changing(labels!).map(draws), ...(shown.can.includes('remove') ? [moves] : [])])),
    row(way('in-text', says(keys.escape, keys.toSlide)), way('on-slide', says('← →', keys.otherSlide), ...(shown.animated ? [says('↑ ↓', keys.animations)] : []), says('Tab', keys.other), several, draws(toText()))),
  );
}

function cap(sign: string): HTMLElement {
  const one = document.createElement('kbd');
  one.textContent = sign;
  return one;
}

function draws(key: Key): HTMLElement {
  const one = document.createElement('button');
  one.className = key.label ? 'key' : 'key half';
  one.tabIndex = -1;
  one.disabled = !!key.off;
  one.title = key.help ?? '';
  one.append(cap(key.sign), key.label ?? '');
  one.addEventListener('click', () => press(key));
  return one;
}

// ---------------------------------------------------------------- the colors

function paint(on: boolean): void {
  painting = on;
  draw();
  bar.querySelector<HTMLElement>('.ink')?.focus();
}

/** `0` is the color of the theme. */
function inks(): HTMLElement[] {
  return ['', ...colors].map((color, k) => {
    const one = document.createElement('button');
    one.className = color ? 'ink disc' : 'ink key';
    one.title = one.ariaLabel = color || labels!.keys.theme;
    one.style.background = color;
    if (color) one.style.color = isDark(color) ? '#fff' : '#000';
    one.append(...(color ? [k < 10 ? String(k) : ''] : [cap('0'), labels!.keys.theme]));
    one.addEventListener('click', () => {
      paint(false);
      hands.send({ type: 'do', what: { type: 'color', ...(color ? { value: color } : {}) } });
    });
    return one;
  });
}

/** While the colors are proposed. Enter is for the button that has the focus. */
function choose({ key, code }: KeyboardEvent): boolean {
  if (key === 'Enter' || key === ' ' || key === 'Tab') return false;
  const all = [...bar.querySelectorAll<HTMLButtonElement>('.ink')];
  const way = arrows[key];
  // The digits, with or without Shift.
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  if (way) all.at((all.indexOf(document.activeElement as HTMLButtonElement) + (way === 'left' || way === 'up' ? -1 : 1)) % all.length)?.focus();
  else if (digit) all[Number(digit)]!.click();
  else if (key === 'Escape' || key.toUpperCase() === 'C') paint(false);
  return true;
}

// ---------------------------------------------------------------- events

export function useKeys(given: Hands): void {
  hands = given;
  // Before VS Code, that would look for something to undo or to save in this panel.
  addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || mode === 'looking') return;
    const way = arrows[event.key];
    if (way) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (mode === 'slide' && !painting && !leaving && !hands.isBusy()) hands.nudge(way, event.shiftKey);
      return;
    }
    const key = event.key.toLowerCase();
    const type = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' ? 'redo' : key === 's' && !event.shiftKey ? 'save' : undefined;
    if (!type) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    hands.settle();
    hands.send({ type });
  }, true);
  addEventListener('keyup', ({ key }) => (key === 'Control' || key === 'Meta') && hands.settle());

  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !labels) return;
    if (react(event)) event.preventDefault();
  });

  function react(event: KeyboardEvent): boolean {
    const { key, repeat } = event;
    const way = arrows[key];
    if (mode === 'acting') {
      const by = key === ' ' || key === 'Enter' || way === 'right' || way === 'down' || key === 'PageDown' ? 1 : way === 'left' || way === 'up' || key === 'PageUp' ? -1 : 0;
      if (by) hands.act(by);
      else if (key === 'Escape') hands.stop();
      return by !== 0 || key === 'Escape';
    }
    if (mode === 'looking') {
      if (key === 'Escape') hands.send({ type: 'back' });
      else if (way === 'up' || way === 'down') hands.act(way === 'up' ? -1 : 1);
      else return false;
      return true;
    }
    if (leaving) return true;
    if (hands.isBusy()) return false;
    if (painting) return choose(event);
    // A button reached with Tab, or the notes. Escape goes back to the slide.
    const button = document.activeElement !== document.body && (document.activeElement as HTMLElement | null);
    if (button && (key === 'Enter' || key === ' ' || key === 'Tab')) return false;
    if (button && key === 'Escape') button.blur();
    else if (key === 'PageUp' || way === 'left') hands.go(-1);
    else if (key === 'PageDown' || way === 'right') hands.go(1);
    else if (way) hands.act(way === 'up' ? -1 : 1);
    // After the last object, the buttons under the slide. Before the first one, nothing.
    else if (key === 'Tab') return hands.move(event.shiftKey ? -1 : 1) || event.shiftKey;
    else if (key.toLowerCase() === 'l' && event.shiftKey && mode === 'slide') hands.send({ type: 'do', what: { type: 'insert', what: 'vertical' } });
    else {
      const wanted = keyFor(event);
      if (!wanted) return false;
      if (!repeat || wanted.held) press(wanted);
    }
    return true;
  }

  // After a click, the keys are for the slide again, not for the button.
  addEventListener('click', ({ detail }) => detail && !painting && (document.activeElement as HTMLElement | null)?.blur());
  const here = () => {
    stay();
    document.body.classList.toggle('here', document.hasFocus());
  };
  addEventListener('focus', here);
  addEventListener('blur', () => {
    if (painting) paint(false);
    hands.settle();
    here();
  });
  here();
}
