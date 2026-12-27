import type { Format } from '../core/model.ts';

export interface Labels {
  previous: string;
  next: string;
  notes: string;
  overflow: string;
  empty: string;
}

export type ToPreview =
  | { type: 'deck'; format: Format; slides: string[]; notes: string[]; current: number; labels: Labels }
  | { type: 'current'; current: number };

export type FromPreview =
  | { type: 'ready' }
  /** Put the cursor on this line of the source. */
  | { type: 'line'; line: number }
  | { type: 'slide'; index: number }
  | { type: 'overflow'; index: number; overflow: boolean };
