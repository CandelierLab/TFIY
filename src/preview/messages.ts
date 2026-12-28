import type { Clip } from '../core/animate.ts';
import type { DrawnName, Format } from '../core/model.ts';
import type { Kind } from '../core/select.ts';
import type { FromCommands } from '../commands/messages.ts';
import type { LookName } from '../core/themes.ts';
import type { Words } from '../i18n.ts';

export interface Labels {
  previous: string;
  next: string;
  notes: string;
  animation: string;
  addNotes: string;
  overflow: string;
  hidden: string;
  empty: string;
  start: string;
  back: string;
  play: string;
  recurring: string;
  resize: string;
  kinds: Record<Kind, string>;
  samples: Record<LookName, string>;
  keys: Words['keys'];
  clicks: Words['clicks'];
}

/** What the keys can do to the selected objects, or to their container. */
export type Can = 'size' | 'color' | 'auto' | 'remove' | 'split' | 'group' | 'ungroup';

/** What is shown, and what is selected. */
export interface Shown {
  current: number;
  /** The selected objects, that move together. The first one is where the cursor is. */
  chosen: Target[];
  kind: Kind;
  /** Better than its kind: `Group A`, `3 objects`. */
  name?: string;
  can: Can[];
  /** What is animated in the selection: the line of an item, and the ranks of the animations among those of the slide. */
  item?: number;
  clips: number[];
  /** The container with the cursor, when the slide is split. */
  cell?: string;
}

/** An object of the slide: the line of its group, or its line and its rank for a picture. What the settings draw has the line -1 when nothing is written about it. */
export interface Target {
  line: number;
  rank?: number;
  setting?: DrawnName;
}

/** Whether something overlaps the selected object: over it, so that it can go forward, or under it. */
export interface Overlaps {
  forward: boolean;
  backward: boolean;
}

export interface PreviewSlide {
  html: string;
  /** HTML. */
  notes: string;
  hide: boolean;
  /** It holds what is behind the others. */
  recurring: boolean;
  /** Its objects, in the order of the text, with the group of those that go together. */
  objects: (Target & { group?: string })[];
  /** What happens on its clicks. */
  clips: Clip[];
}

/** Where an object goes, in %, and its length if it changes. */
export interface Move {
  target: Target;
  at: [number, number];
  length?: number;
}

export type ToPreview =
  | ({
      type: 'deck';
      /** Sent back with each change, so that one made on an old text is not applied. */
      version: number;
      format: Format;
      slides: PreviewSlide[];
      /** Where this slide comes from, when it is one of another presentation: it cannot be changed. */
      look?: string;
      /** The two slides of a theme are shown together. `changing` is the one whose style is changed, when the theme can be. */
      sample?: { changing?: LookName };
      labels: Labels;
    } & Shown)
  | ({ type: 'current' } & Shown)
  /** Place the selected object by hand, where it is. */
  | { type: 'free' }
  /** The selected object goes past the next one that overlaps it. */
  | { type: 'stack'; way: 1 | -1 };

export type FromPreview =
  | { type: 'ready' }
  /** Put the cursor there. `below` is a number of lines under the start of the element. A word of this line is selected: this one, after as many others that are the same. */
  | ({ type: 'pick'; below: number; edit: boolean; word?: [text: string, others: number] } & Target)
  /** Select these objects. */
  | { type: 'choose'; targets: Target[] }
  /** Select what this animation is about. */
  | { type: 'clip'; which: number }
  /** Show this slide, and select its last object, or its title. */
  | { type: 'slide'; index: number; last?: boolean }
  /** The same commands as in their panel. */
  | { type: 'do'; what: FromCommands }
  /** One step larger or smaller. `drawn` is the length of each selected object, in %, when it is a picture or a line. */
  | { type: 'scale'; by: 1 | -1; drawn: (number | null)[] }
  | { type: 'remove' }
  /** Go on in the text of the selected object. */
  | { type: 'write' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'save' }
  /** Go into a container. */
  | { type: 'cell'; path: string; edit: boolean }
  /** The sizes of the parts of a container, moved with the mouse. */
  | { type: 'shares'; version: number; path: string; shares: (number | 'fit')[] }
  | { type: 'notes' }
  /** Back from the slide of another presentation, or from a theme. */
  | { type: 'back' }
  /** Of the two slides of a theme, the one whose style is changed. */
  | { type: 'sample'; look: LookName }
  /** Moved or resized with the mouse. In %. The length is the width, or the height of a vertical line. `size` is for a text. */
  | { type: 'place'; version: number; target: Target; at?: [number, number]; length?: number; size?: number }
  /** Several objects at once. */
  | { type: 'places'; version: number; moves: Move[] }
  /** Another order for objects that overlap: their levels. */
  | { type: 'stack'; version: number; levels: (Target & { z: number })[] }
  | ({ type: 'overlaps' } & Overlaps)
  /** Files dropped on the slide, on this object if there is one. Those that do not come from VS Code only have a content. */
  | { type: 'drop'; uris: string[]; files: { name: string; data: ArrayBuffer }[]; target?: Target }
  /** The slides whose content does not fit, among those already measured. */
  | { type: 'full'; version: number; slides: number[] };
