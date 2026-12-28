// The view of the speaker: this slide, the next one, the notes and the time.
import type { Action, Talk } from './present.ts';
import { after, clicksOf, sources, Stage, words } from './stage.ts';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  element.className = name;
  element.append(...children);
  return element;
};

/** The time spent, kept if the window is opened again. */
const clock = {
  /** Before the last start. */
  spent: Number(sessionStorage.getItem('tfiy spent') ?? 0),
  since: 0,
  now: () => clock.spent + (clock.since ? Date.now() - clock.since : 0),
  run(on: boolean) {
    clock.spent = clock.now();
    clock.since = on ? Date.now() : 0;
  },
  clear() {
    clock.spent = 0;
    clock.since = clock.since && Date.now();
  },
};
const minutes = (time: number) => {
  const [h, m, s] = [Math.floor(time / 3600000), Math.floor(time / 60000) % 60, Math.floor(time / 1000) % 60];
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

/** Draws the view, and returns what brings it up to date. */
export function speaker(talk: Talk, act: (action: Action) => void): (moving: boolean) => void {
  document.title = `${words.speaker} · ${document.title}`;
  document.body.classList.add('speaker');
  const button = (label: string, title: string, click: () => void) => {
    const one = make('button', '', label);
    one.title = one.ariaLabel = title;
    one.addEventListener('click', () => {
      one.blur();
      click();
    });
    return one;
  };
  const place = make('span', 'place');
  const time = make('span', 'time');
  const hour = make('span', 'hour');
  const run = button('▶', words.run!, () => clock.run(!clock.since));
  const black = button(words.black!, 'B', () => act('black'));
  const now = make('div', 'now');
  const next = make('div', 'next');
  const label = make('h2');
  const notes = make('div', 'notes');
  let size = Number(localStorage.getItem('tfiy notes') ?? 22);
  const resize = (by: number) => {
    size = Math.min(60, Math.max(12, size + by));
    localStorage.setItem('tfiy notes', String(size));
    notes.style.fontSize = `${size}px`;
  };
  document.body.append(
    make(
      'header',
      '',
      button('‹', words.previous!, () => act('previous')), place, button('›', words.next!, () => act('next')),
      make('span', 'grow'), time, run, button('↺', words.reset!, () => clock.clear()), make('span', 'grow'), hour, black, button(words.overview!, 'O', () => act('overview')),
    ),
    make('main', '', now, make('aside', '', label, next)),
    make('footer', '', make('div', 'tools', make('h2', '', words.notes!), button('A−', words.smaller!, () => resize(-2)), button('A+', words.larger!, () => resize(2))), notes),
  );
  resize(0);
  const [here, coming] = [new Stage(now, true), new Stage(next, true)];
  const fit = () => {
    here.fit(now.clientWidth, now.clientHeight);
    coming.fit(next.clientWidth, next.clientHeight);
  };
  new ResizeObserver(fit).observe(document.body);

  const tick = () => {
    time.textContent = minutes(clock.now());
    run.textContent = clock.since ? '⏸' : '▶';
    hour.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    sessionStorage.setItem('tfiy spent', String(clock.now()));
  };
  setInterval(tick, 250);
  tick();

  let shown = -1;
  return (moving) => {
    const { index, step } = talk.position;
    // The talk starts when the first slide moves.
    if (!clock.since && !clock.spent && shown >= 0 && (index !== shown || step)) clock.run(true);
    const clicks = clicksOf(index);
    place.textContent = `${index + 1} / ${sources.length}${clicks ? ` · ${step} / ${clicks} ${words.clicks}` : ''}`;
    here.show(talk.position, moving);
    const then = after(talk.position);
    next.classList.toggle('none', !then);
    label.textContent = then ? (then.index === index ? words.nextClick! : words.nextSlide!) : words.atEnd!;
    if (then) coming.show(then);
    if (shown !== index) {
      notes.innerHTML = sources[index]!.notes;
      notes.scrollTop = 0;
    }
    now.classList.toggle('dark', talk.black);
    black.ariaPressed = String(talk.black);
    shown = index;
    fit();
  };
}
