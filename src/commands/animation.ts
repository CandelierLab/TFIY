// What happens to the selection on the clicks, and what goes together.
import type { Clip, Part } from '../core/animate.ts';
import { colors } from '../core/colors.ts';
import { isShowing, type Step } from '../core/model.ts';
import { fill } from '../i18n.ts';
import { button, choice, list, make, text } from './dom.ts';
import { icon } from './icons.ts';
import type { FromCommands } from './messages.ts';
import { palette } from './panels.ts';
import { send, state } from './state.ts';

/** For several objects, or for one of a group. */
export function groupPanel(): HTMLElement[] {
  const { words } = state.texts;
  const { several, can } = state.selection!;
  const isGroup = can.includes('ungroup');
  if (!several && !isGroup) return [];
  return [
    make(
      'div',
      { class: 'bar' },
      several && button({ class: 'grow', disabled: !can.includes('group'), click: () => send({ type: 'group' }) }, words.makeGroup),
      button({ class: 'grow', disabled: !isGroup, click: () => send({ type: 'ungroup' }) }, words.splitGroup),
    ),
    make('p', { class: 'help' }, can.includes('group') ? words.severalHelp : words.groupHelp),
  ];
}

export function animationPanel(): HTMLElement[] {
  const { words } = state.texts;
  const { parts, part: key, kind } = state.selection!;
  const part = parts.find((one) => one.key === key);
  if (!part) return [];
  const named = ({ on, name }: Part) => {
    if (on === 'layer') return name;
    if (on === 'words') return words.theseWords;
    if (on === 'item') return kind === 'table' ? words.thisRow : words.thisItem;
    return on === 'group' ? fill(words.group, name) : (words.whole[kind] ?? words.whole.text!);
  };
  const values = parts.map((one): [string, string] => [one.key, named(one)]);
  const look = (value: string) => send({ type: 'part', key: value });
  const animate = (does: Extract<FromCommands, { type: 'animate' }>['does'], color?: string) => () => send({ type: 'animate', does, ...(color ? { color } : {}) });
  // What already disappears can only appear again. Several objects are not all in the same state.
  const last = part.on === 'objects' ? undefined : inOrder(part.clips).map((clip) => doesOf(clip, part)).findLast((does) => isShowing({ does }));
  const inks = part.clips.filter(({ does }) => does === 'color');
  return [
    make('h2', {}, words.animation),
    ...(values.length < 2 ? [] : parts.some(({ on }) => on === 'layer') || values.length > 3 ? [list(words.animate, values, part.key, look)] : [choice(words.animate, values, part.key, look)]),
    ...inOrder(part.clips).map((clip) => card(clip, part)),
    make(
      'div',
      { class: 'bar wrap' },
      button({ disabled: last === 'appear', click: animate('appear') }, last === 'dim' ? words.restore : words.appear),
      part.on !== 'layer' && button({ title: words.dimHelp, disabled: last === 'dim', click: animate('dim') }, words.dim),
      button({ disabled: last === 'hide', click: animate('hide') }, words.disappear),
      // From one of its items too.
      part.on !== 'words' && parts.some(({ several }) => several) && button({ click: () => send({ type: 'oneByOne' }) }, words.oneByOne),
    ),
    ...(part.inks.length
      ? [
          make(
            'div',
            { class: 'discs' },
            ...colors.map((color) => disc(color, fill(words.turnTo, color), animate('color', color))),
            disc('', words.normal, animate('color', 'normal'), !inks.length),
          ),
        ]
      : []),
  ];
}

/** What it does to this part: a layer appears, or disappears. */
const doesOf = ({ does, layers }: Clip, { on, name }: Part) => (!layers ? does : on === 'layer' && layers[1].includes(name) ? 'hide' : 'appear');
const inOrder = (clips: Clip[]) => clips.toSorted((a, b) => a.click - b.click || a.rank - b.rank);

function disc(color: string, label: string, click: (event: MouseEvent) => void, disabled = false): HTMLButtonElement {
  const one = button({ class: 'disc', label, disabled, click });
  one.style.background = color;
  return one;
}

/** One animation: when it comes, and how. */
function card(clip: Clip, part: Part): HTMLElement {
  const { words } = state.texts;
  const { which, how, color, click, rank, name, layers } = clip;
  const does = doesOf(clip, part);
  const change = (value: Extract<FromCommands, { type: 'animation' }>['change']) => () => send({ type: 'animation', which, change: value });
  const others = state.selection!.clips.filter((one) => one.which !== which);
  const alone = !others.some((one) => one.click === click);
  const last = Math.max(...state.selection!.clips.map((one) => one.click));
  const shows = part.on === 'objects' ? [] : inOrder(part.clips).filter(isShowing);
  const isBack = does === 'appear' && shows[shows.indexOf(clip) - 1]?.does === 'dim';
  const says = isBack ? words.restored : does === 'appear' ? words.appears : does === 'dim' ? words.dims : does === 'hide' ? words.disappears : does === 'play' ? words.starts : color === 'normal' ? words.normal : fill(words.turns, color!);
  // Another color, for the same animation.
  const paint = (event: MouseEvent) => palette(event, colors, (value) => send({ type: 'animation', which, change: { color: value } }), disc('', words.normal, change({ color: 'normal' })));
  const mark = does === 'color' ? disc(color === 'normal' ? '' : color!, words.color, paint) : make('span', { class: `sign ${does}` });
  return make(
    'div',
    { class: 'clip' },
    make('div', { class: 'line' }, mark, text((part.on === 'objects' || (layers?.flat().length ?? 0) > 1) && name ? `${says} · ${name}` : says, 'grow'), button({ label: `${words.remove} : ${says}`, class: 'bare', click: change('remove') }, icon('close'))),
    make(
      'div',
      { class: 'bar' },
      make(
        'div',
        { class: 'width' },
        button({ label: words.sooner, disabled: alone && click === 1, click: change('sooner') }, icon('minus')),
        text(fill(words.click, click), 'when'),
        button({ label: words.later, disabled: alone && click === last, click: change('later') }, icon('plus')),
      ),
      button({ title: words.thenHelp, pressed: rank > 0, disabled: alone && click === 1, click: change('then') }, words.then),
    ),
    clip.does === 'appear' && !isBack && choiceOf(how, part.on !== 'words', (value) => change({ how: value })()),
  );
}

function choiceOf(how: Step, large: boolean, set: (how: Step) => void): HTMLElement {
  const { words } = state.texts;
  const group = choice<Step>(words.effect, [['none', words.atOnce], ['fade', words.fade], ...(large ? ([['zoom', words.zoom]] as [Step, string][]) : []), ['pale', words.pale]], how, set).querySelector<HTMLElement>('.choice')!;
  group.querySelector<HTMLElement>('button:last-child')!.title = words.paleHelp;
  return group;
}
