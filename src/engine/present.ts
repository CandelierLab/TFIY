// The presentation itself, in the generated .html: scaling, navigation, click steps.
import { mount } from './layout.ts';

const stage = document.getElementById('stage')!;
const sources = [...document.querySelectorAll<HTMLTemplateElement>('template.source')];
const slides = new Map<number, HTMLElement>();
const [width, height] = [stage.offsetWidth, stage.offsetHeight];

let current = 0;
let step = 0;

function slideAt(index: number): HTMLElement | undefined {
  const source = sources[index];
  if (source && !slides.has(index)) slides.set(index, mount(stage, source.innerHTML));
  return slides.get(index);
}

const stepsOf = (slide: HTMLElement) => slide.querySelectorAll('.step');

function show(index: number, at: number): void {
  if (!sources.length) return;
  current = Math.min(Math.max(index, 0), sources.length - 1);
  const slide = slideAt(current)!;
  const steps = stepsOf(slide);
  step = Math.min(at, steps.length);
  steps.forEach((one, k) => one.classList.toggle('waiting', k >= step));
  slides.forEach((one, k) => (one.style.visibility = k === current ? 'visible' : 'hidden'));
  document.body.style.background = getComputedStyle(slide).backgroundColor;
  const hash = `#${current + 1}${step ? `.${step}` : ''}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  // The neighbours are prepared in advance, so that they appear at once.
  setTimeout(() => {
    for (const k of [current + 1, current - 1]) {
      const other = slideAt(k);
      if (other && k !== current) other.style.visibility = 'hidden';
    }
  }, 50);
}

function next(): void {
  const slide = slideAt(current);
  if (slide && step < stepsOf(slide).length) show(current, step + 1);
  else if (current < sources.length - 1) show(current + 1, 0);
}

function previous(): void {
  if (step > 0) show(current, step - 1);
  else if (current > 0) show(current - 1, Infinity);
}

function fromHash(): void {
  const [index, at] = location.hash.slice(1).split('.').map(Number);
  show((index || 1) - 1, at || 0);
}

function fit(): void {
  const scale = Math.min(innerWidth / width, innerHeight / height);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

const keys: Record<string, () => void> = {
  ArrowRight: next,
  ArrowDown: next,
  PageDown: next,
  ' ': next,
  Enter: next,
  ArrowLeft: previous,
  ArrowUp: previous,
  PageUp: previous,
  Backspace: previous,
  Home: () => show(0, 0),
  End: () => show(sources.length - 1, 0),
  f: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
};

addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if ((event.target as Element).closest?.('input, textarea, select, button, [contenteditable]')) return;
  const action = event.shiftKey && event.key === ' ' ? previous : keys[event.key];
  if (!action) return;
  event.preventDefault();
  action();
});
addEventListener('click', (event) => {
  if (!(event.target as Element).closest('a, button, input, textarea, select, label, video, audio, iframe, summary')) next();
});
addEventListener('resize', fit);
addEventListener('hashchange', fromHash);

fit();
fromHash();
