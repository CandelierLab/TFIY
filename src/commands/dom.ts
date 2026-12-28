// Small pieces of interface.
import { icon } from './icons.ts';
import { names, type SectionName } from './state.ts';

export type Child = Node | string | false | undefined;
export type Options = { class?: string; click?: (event: MouseEvent) => void; label?: string; pressed?: boolean; disabled?: boolean; title?: string };

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, options: Options = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (options.class) element.className = options.class;
  if (options.click) element.addEventListener('click', options.click as (event: Event) => void);
  if (options.label) element.ariaLabel = element.title = options.label;
  if (options.title) element.title = options.title;
  if (options.pressed !== undefined) element.ariaPressed = String(options.pressed);
  if (options.disabled && 'disabled' in element) element.disabled = true;
  element.append(...children.filter((child) => child !== false && child !== undefined));
  return element;
}

export const button = (options: Options, ...children: Child[]) => make('button', options, ...children);
export const text = (content: string, name?: string) => make('span', name ? { class: name } : {}, content);
export const row = (label: string, ...content: Child[]) => make('div', { class: 'row' }, text(label, 'label'), ...content);

/** A choice between a few values. With a drawing, the name says what it is. `usual` is what applies without any choice. */
export function choice<T>(label: string, values: [T, string, HTMLElement?][], value: T | undefined, set: (value: T) => void, usual?: T): HTMLElement {
  const group = make('div', { class: 'choice' }, ...values.map(([one, name, drawing]) => button({ class: value === undefined && one === usual ? 'usual' : '', pressed: one === value, click: () => set(one), ...(drawing ? { label: name } : {}) }, drawing ?? name)));
  group.role = 'group';
  group.ariaLabel = label;
  return row(label, group);
}

/** The same, when there are many of them. */
export function list(label: string, values: [string, string][], value: string, set: (value: string) => void): HTMLElement {
  const select = make('select', {}, ...values.map(([one, name]) => new Option(name, one)));
  select.value = value;
  select.ariaLabel = label;
  select.addEventListener('change', () => set(select.value));
  return row(label, select);
}

/** Something typed: sent when it is finished. */
export function field(label: string, value: string, placeholder: string, set: (value: string) => void): HTMLInputElement {
  const input = make('input');
  Object.assign(input, { value, placeholder, ariaLabel: label });
  input.addEventListener('change', () => {
    input.blur();
    set(input.value.trim());
  });
  input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
  return input;
}

/** A number, that two buttons change. */
export function stepper(label: string, input: HTMLInputElement, less: Options, more: Options): HTMLElement {
  return row(label, make('div', { class: 'width' }, button(less, icon('minus')), input, button(more, icon('plus'))));
}

/** Something is being typed there: it cannot be drawn again. */
export const isTyping = (body: HTMLElement): boolean => document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement);

/** A small menu, at the mouse or under a button. */
export function menu(event: MouseEvent, items: [string, () => void][] | HTMLElement[], anchor = event.currentTarget as HTMLElement): void {
  event.preventDefault();
  event.stopPropagation();
  document.querySelector('.menu')?.remove();
  const close = () => {
    list.remove();
    removeEventListener('pointerdown', outside, true);
    removeEventListener('blur', close);
  };
  const outside = (one: Event) => !list.contains(one.target as Node) && close();
  const list = make(
    'div',
    { class: 'menu' },
    ...items.map((item) => {
      if (item instanceof HTMLElement) return item;
      const entry = button({ click: item[1] }, item[0]);
      entry.role = 'menuitem';
      return entry;
    }),
  );
  list.role = 'menu';
  list.addEventListener('click', close);
  list.addEventListener('keydown', (key) => {
    const entries = [...list.querySelectorAll('button')];
    const at = entries.indexOf(document.activeElement as HTMLButtonElement);
    if (key.key === 'Escape') {
      close();
      anchor.focus();
    } else if (key.key === 'ArrowDown') entries[(at + 1) % entries.length]?.focus();
    else if (key.key === 'ArrowUp') entries.at(at - 1)?.focus();
    else return;
    key.preventDefault();
  });
  document.body.append(list);
  const { left, bottom } = anchor.getBoundingClientRect();
  const [x, y] = event.type === 'contextmenu' ? [event.clientX, event.clientY] : [left, bottom + 2];
  list.style.left = `${Math.max(4, Math.min(x, document.documentElement.clientWidth - list.offsetWidth - 4))}px`;
  list.style.top = `${Math.max(4, Math.min(y, innerHeight - list.offsetHeight - 4))}px`;
  list.querySelector('button')?.focus();
  addEventListener('pointerdown', outside, true);
  addEventListener('blur', close);
}

/** Where each section is drawn. */
export const bodies = Object.fromEntries(names.map((name) => [name, make('div', { class: `panel panel-${name}` })])) as unknown as Record<SectionName, HTMLElement>;
