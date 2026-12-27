// The preview panel, inside VS Code.
import { sizes, type Format } from '../core/model.ts';
import { mount } from '../engine/layout.ts';
import type { FromPreview, Labels, ToPreview } from './messages.ts';

declare function acquireVsCodeApi(): { postMessage(message: FromPreview): void };
const vscode = acquireVsCodeApi();

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const frame = find('frame');
const stage = find('stage');
const count = find('count');
const back = find<HTMLButtonElement>('back');
const forth = find<HTMLButtonElement>('forth');
const warning = find('warning');
const notes = find('notes');
const empty = find('empty');

let format: Format = '16:9';
let slides: string[] = [];
let spoken: string[] = [];
let current = 0;
let shown = '';
let labels: Labels | undefined;

function draw(): void {
  current = Math.min(current, Math.max(0, slides.length - 1));
  const html = slides[current] ?? '';
  document.body.classList.toggle('empty', !html);
  count.textContent = `${slides.length ? current + 1 : 0} / ${slides.length}`;
  back.disabled = current === 0;
  forth.disabled = current >= slides.length - 1;
  notes.textContent = spoken[current] ?? '';
  notes.parentElement!.hidden = !spoken[current];
  if (html === shown) return;
  shown = html;
  const old = [...stage.children];
  if (html) {
    const index = current;
    mount(stage, html, (overflow) => {
      if (shown !== html) return;
      warning.hidden = !overflow;
      vscode.postMessage({ type: 'overflow', index, overflow });
    });
  }
  old.forEach((one) => one.remove());
}

function fit(): void {
  const [width, height] = sizes[format];
  const scale = frame.clientWidth / width;
  frame.style.height = `${height * scale}px`;
  Object.assign(stage.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
}

function go(by: number): void {
  const index = current + by;
  if (index >= 0 && index < slides.length) vscode.postMessage({ type: 'slide', index });
}

addEventListener('message', ({ data }: MessageEvent<ToPreview>) => {
  if (data.type === 'deck') {
    ({ format, slides, labels } = data);
    spoken = data.notes;
    back.title = back.ariaLabel = labels.previous;
    forth.title = forth.ariaLabel = labels.next;
    find('notes-title').textContent = labels.notes;
    warning.textContent = labels.overflow;
    empty.textContent = labels.empty;
    fit();
  }
  current = data.current;
  draw();
});

back.addEventListener('click', () => go(-1));
forth.addEventListener('click', () => go(1));
addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) go(-1);
  else if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key)) go(1);
  else return;
  event.preventDefault();
});
stage.addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLElement>('[data-line]');
  if (target) vscode.postMessage({ type: 'line', line: Number(target.dataset.line) });
});
new ResizeObserver(fit).observe(frame);

vscode.postMessage({ type: 'ready' });
