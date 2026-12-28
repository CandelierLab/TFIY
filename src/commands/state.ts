// What the panel knows. It keeps nothing of its own but what is open or folded.
import type { FromCommands, ToCommands } from './messages.ts';

export const names = ['themes', 'recurring', 'numbers', 'look', 'library', 'settings', 'authors', 'logos', 'structure', 'slide', 'insert', 'properties'] as const;
export type SectionName = (typeof names)[number];
export const tabs = {
  themes: ['themes', 'recurring', 'numbers', 'look'],
  file: ['library'],
  presentation: ['settings', 'authors', 'logos', 'structure'],
  slide: ['slide', 'insert', 'properties'],
} as const;
/** What can be used without a presentation. */
export const always: readonly SectionName[] = ['themes', 'look', 'library'];
export type TabName = keyof typeof tabs;

interface Kept {
  tab?: TabName;
  /** Sections folded or unfolded by hand. */
  open: Partial<Record<SectionName, boolean>>;
}
declare function acquireVsCodeApi(): { postMessage(message: FromCommands): void; getState(): Kept | undefined; setState(state: Kept): void };
const vscode = acquireVsCodeApi();
export const send = (message: FromCommands) => vscode.postMessage(message);
export const kept: Kept = vscode.getState() ?? { open: {} };
export const keep = () => vscode.setState(kept);

export type Message<T extends ToCommands['type']> = Extract<ToCommands, { type: T }>;
export const state: {
  texts: Message<'words'>;
  library: Message<'library'>;
  /** The unfolded presentation of the library. */
  talk?: Message<'talk'>;
  deck?: Message<'deck'>;
  selection?: Message<'selection'>;
  themes?: Message<'themes'>;
} = { texts: undefined!, library: { type: 'library', folder: '', talks: [] } };

/** All the drawings received, by key. */
export const drawings = new Map<number, string>();

/** A presentation is about to be opened from here: what comes next is to edit it. */
let leaving: string | undefined;
export const opening = () => (leaving = state.deck?.id ?? '');
export function arrived(): boolean {
  if (leaving === undefined || leaving === (state.deck?.id ?? '')) return false;
  leaving = undefined;
  return true;
}
