// The presentation itself, in the generated .html. The same page, opened twice, also gives the view of the speaker.
import { change } from './change.ts';
import { overview } from './overview.ts';
import { print } from './print.ts';
import { speaker } from './speaker.ts';
import { after, before, clicksOf, sources, Stage, words, type Position } from './stage.ts';

export interface Talk {
  position: Position;
  black: boolean;
  go(to: Position | undefined): void;
  /** A window without the slide in full: the one of the speaker. */
  aside: boolean;
}

/** Both windows stay on the same slide. */
type News = { hello: true } | { position: Position; black: boolean };
const channel = new BroadcastChannel(`tfiy ${location.pathname}`);

const fromHash = (): Position => {
  const [index, step] = location.hash.slice(1).split('.').map(Number);
  return { index: (index || 1) - 1, step: step || 0 };
};
const aside = location.hash === '#speaker';
const talk: Talk = { position: aside ? { index: 0, step: 0 } : fromHash(), black: false, go: (to) => to && show(to), aside };

// ---------------------------------------------------------------- showing

const stage = aside ? undefined : new Stage(document.body);
const view = aside ? speaker(talk, act) : undefined;

/** Around the slide, on a screen of another shape: its background goes on, unless it is a picture. */
function paint(slide: HTMLElement): void {
  const { backgroundColor, backgroundImage } = getComputedStyle(slide);
  const { width, height } = slide.getBoundingClientRect();
  document.body.style.background = slide.querySelector('.behind') ? '#000' : backgroundImage === 'none' ? backgroundColor : backgroundImage.replace('(', `(${width / Math.SQRT2}px ${height / Math.SQRT2}px at center,`);
}

function show({ index, step }: Position, black = false, tell = true): void {
  if (!sources.length) return;
  index = Math.min(Math.max(index, 0), sources.length - 1);
  const { index: from, step: before } = talk.position;
  talk.position = { index, step: Math.min(Math.max(step, 0), clicksOf(index)) };
  talk.black = black;
  const moving = from === index && talk.position.step === before + 1;
  if (stage) {
    const draw = () => {
      stage.show(talk.position, moving);
      document.documentElement.classList.toggle('black', talk.black);
      const slide = stage.current!;
      paint(slide);
    };
    if (stage.current && !black) change(stage, from, index, draw);
    else draw();
    const hash = `#${index + 1}${talk.position.step ? `.${talk.position.step}` : ''}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }
  view?.(moving);
  if (tell) channel.postMessage({ position: talk.position, black } satisfies News);
}

channel.addEventListener('message', ({ data }: MessageEvent<News>) => {
  if ('position' in data) show(data.position, data.black, false);
  else if (!aside) channel.postMessage({ position: talk.position, black: talk.black } satisfies News);
});

// ---------------------------------------------------------------- what can be done

export type Action = 'next' | 'previous' | 'first' | 'last' | 'black' | 'overview' | 'full' | 'speaker' | 'help' | 'print' | 'close';

function act(action: Action): void {
  // Behind a black screen, nothing moves by accident.
  if (talk.black && ['next', 'previous', 'black', 'close'].includes(action)) return show(talk.position);
  switch (action) {
    case 'next':
      return talk.go(after(talk.position));
    case 'previous':
      return talk.go(before(talk.position));
    case 'first':
      return show({ index: 0, step: 0 });
    case 'last':
      return show({ index: sources.length - 1, step: 0 });
    case 'black':
      return show(talk.position, true);
    case 'overview':
      return overview(talk);
    case 'full':
      return void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
    case 'speaker':
      return void open(`${location.href.replace(/#.*/, '')}#speaker`, 'tfiy speaker', 'popup,width=1200,height=760');
    case 'help':
      return help();
    case 'print':
      return void print();
  }
}

const keys: Record<string, Action> = {
  ArrowRight: 'next', ArrowDown: 'next', PageDown: 'next', ' ': 'next', Enter: 'next',
  ArrowLeft: 'previous', ArrowUp: 'previous', PageUp: 'previous', Backspace: 'previous',
  Home: 'first', End: 'last', b: 'black', '.': 'black', o: 'overview', f: 'full', s: 'speaker', '?': 'help', h: 'help', Escape: 'close',
};

/** The number being typed: Enter goes to this slide. */
let typed = '';
const typing = document.createElement('div');
typing.className = 'typed';
function type(digits: string): void {
  typed = digits;
  typing.textContent = digits;
  typing.hidden = !digits;
  if (digits) document.body.append(typing);
}

addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'p') {
    event.preventDefault();
    return act('print');
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if ((event.target as Element).closest?.('input, textarea, select, button, [contenteditable]') && event.key !== 'Escape') return;
  if (document.querySelector('.over')) return;
  if (/^\d$/.test(event.key)) return type((typed + event.key).slice(-4));
  const number = Number(typed);
  type('');
  const action = event.shiftKey && event.key === ' ' ? 'previous' : keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!action) return;
  event.preventDefault();
  if (number && event.key === 'Enter') show({ index: number - 1, step: 0 });
  else act(action);
});

// ---------------------------------------------------------------- the keys, and the buttons

const shortcuts: [string, Action][] = [['→', 'next'], ['←', 'previous'], ['F', 'full'], ['S', 'speaker'], ['O', 'overview'], ['B', 'black'], ['Ctrl P', 'print'], ['?', 'help']];

function help(): void {
  const over = document.createElement('div');
  over.className = 'over help';
  const list = document.createElement('dl');
  for (const [key, action] of [...shortcuts, ['12 ↵', 'number'], ['Home', 'first'], ['End', 'last']] as [string, string][]) {
    const [term, what] = [document.createElement('dt'), document.createElement('dd')];
    term.textContent = key;
    what.textContent = words[action]!;
    list.append(term, what);
  }
  over.append(list);
  document.body.append(over);
  const close = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    over.remove();
    removeEventListener('keydown', close, true);
  };
  over.addEventListener('click', close);
  addEventListener('keydown', close, true);
}

if (stage) {
  const bar = document.createElement('div');
  bar.className = 'bar';
  for (const [key, action] of shortcuts.filter(([, one]) => ['full', 'speaker', 'overview', 'help'].includes(one))) {
    const button = document.createElement('button');
    button.textContent = words[action]!;
    button.title = key;
    button.addEventListener('click', () => {
      button.blur();
      act(action);
    });
    bar.append(button);
  }
  document.body.append(bar);

  // The mouse and the buttons go away when the mouse stops.
  let timer = 0;
  addEventListener('pointermove', (event) => {
    if (!event.movementX && !event.movementY) return;
    document.body.classList.add('mouse');
    clearTimeout(timer);
    timer = window.setTimeout(() => document.body.classList.remove('mouse'), 2000);
  });
  addEventListener('click', (event) => {
    if (!(event.target as Element).closest('a, button, input, textarea, select, label, video, audio, iframe, summary, .over')) act('next');
  });
  addEventListener('hashchange', () => show(fromHash()));
  const fit = () => {
    stage.fit(innerWidth, innerHeight);
    if (stage.current) paint(stage.current);
  };
  addEventListener('resize', fit);
  fit();
}

if (location.hash === '#print') void print().then(() => show({ index: 0, step: 0 }));
else if (aside) {
  show(talk.position, false, false);
  channel.postMessage({ hello: true } satisfies News);
} else show(talk.position);
