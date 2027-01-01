import type { Clip, Part, Way } from '../core/animate.ts';
import type { CellKey, Drop } from '../core/edit.ts';
import type { MarkKind } from '../core/inline.ts';
import type { FontName } from '../core/fonts.ts';
import type { Animation, Author, Drawn, DrawnName, Format, SlideKind, Step, VideoAttrs } from '../core/model.ts';
import type { Align, TableAction } from '../core/table.ts';
import type { Kind, Placing, Properties } from '../core/select.ts';
import type { LookKey, LookName, Theme } from '../core/themes.ts';
import type { Can, Overlaps } from '../preview/messages.ts';
import type { Words } from '../i18n.ts';

/** A slide in a list. `html` is a key of `drawings`: only what the panel does not know yet is sent. */
export interface PlanSlide {
  title: string;
  html: number;
  hide: boolean;
  /** From 1. The slide that holds the recurring elements has none, and is not in the list. */
  number: number;
}

/** A container of the slide, as the map draws it. */
export interface Frame {
  split?: 'across' | 'down';
  share: number;
  fit?: boolean;
  cells: Frame[];
}

export interface ThemeItem {
  name: string;
  /** It comes with TFIY: it cannot be changed. */
  own: boolean;
  /** What a title and an ordinary slide look like. */
  title: string;
  normal: string;
}

export interface Plan {
  format: Format;
  /** With the theme of their own, if they have one. */
  sections: { title: string; first: number; theme?: string }[];
  slides: PlanSlide[];
  drawings: Record<number, string>;
}

/** A theme, and the one that applies without it. */
export interface Themed {
  own?: string;
  inherited: string;
}

/** What the settings draw on the slides. */
export interface Cover {
  drawn: Record<DrawnName, Drawn>;
  people: Person[];
  places: Place[];
  logos: Logo[];
  /** There is a title page to show them. */
  exists: boolean;
}

export interface TalkItem {
  id: string;
  name: string;
  slides: number;
  open: boolean;
}

/** An author, a place where they work, or a logo, with the address of its picture if there is one. */
export type Person = Omit<Author, 'line'> & { initials: string; url?: string };
export type Place = { key: string; name: string; url?: string };
export type Logo = { name: string; url?: string };

export type ToCommands =
  | { type: 'words'; words: Words['commands']; kinds: Words['kinds']; numberings: Record<string, string>; talk: string }
  | { type: 'library'; folder: string; talks: TalkItem[] }
  /** The slides of a presentation of the library. */
  | { type: 'talk'; id: string; plan: Plan }
  | { type: 'deck'; id?: string; plan?: Plan; settings: Record<string, string>; title: string; theme: string; themes: string[]; recurring: { name: string; theme: string; kind: Kind; drawing: boolean }[]; cover: Cover }
  | { type: 'themes'; themes: ThemeItem[]; chosen: string; look: LookName; values: Theme; undo: boolean }
  | {
      type: 'selection';
      /** Index of the slide shown. */
      current: number;
      kind: Kind;
      properties?: Properties;
      /** Several objects are selected. */
      several: boolean;
      /** `Group A`, `3 objects`. */
      name?: string;
      can: Can[];
      /** What can be animated in the selection, and the part that is looked at. */
      parts: Part[];
      part?: string;
      /** All that is animated on the slide. */
      clips: Clip[];
      overlaps: Overlaps;
      marks: MarkKind[];
      /** With the cursor in a list: its items can go one level deeper, or back. */
      levels?: { deeper: boolean; back: boolean };
      /** The cursor is in a text. */
      text: boolean;
      /** Of the slide. */
      theme: Themed;
      background?: string;
      notitle: boolean;
      slideKind: 'normal' | SlideKind;
      /** Of the column of the table with the cursor. */
      align?: Align;
      /** The selected picture can be opened in Inkscape. */
      drawing: boolean;
      /** The section whose title has the cursor. */
      section?: Themed & { index: number };
      /** The containers of the slide, and the one with the cursor. */
      frame: Frame;
      cell: string;
      placing: Placing;
      /** How it would be split. */
      next: 'across' | 'down';
      /** The recurring elements: those that the slide shows, and the selected one. */
      shown: string[];
      element?: { theme: string; name: string };
      /** The rank of the author on the line of the cursor. */
      author?: number;
    }
  /** Something was done. */
  | { type: 'say'; text: string };

export interface Picks {
  id: string;
  sections: number[];
  slides: number[];
}

export type FromCommands =
  | { type: 'ready' }
  /** Back to the text. */
  | { type: 'text' }
  | { type: 'folder' }
  | { type: 'talk'; id: string; action: 'open' | 'duplicate' | 'rename' | 'show' | 'trash' | 'unfold' }
  | { type: 'create'; name: string; like: string }
  /** Show a slide of another presentation, or the current one again. */
  | { type: 'look'; id: string; index?: number }
  | ({ type: 'bring'; drop?: Drop } & Picks)
  | ({ type: 'copy' } & Picks)
  | { type: 'setting'; name: string; value: string }
  /** What the settings draw on the slides: what they say, or one attribute. Without a value, it is taken away. `at=here` leaves it where it is. */
  /** Selects the number of the slides, or goes back to the slide: it cannot be selected on it. */
  | { type: 'number' }
  | { type: 'drawn'; name: DrawnName; key: 'value' | 'at' | 'size' | 'font' | 'color' | 'thick' | 'square' | 'affiliations' | 'together'; value?: string }
  /** The authors, by rank. `list` makes a list of those written as a text. */
  | { type: 'authors'; action: 'add'; text: string }
  | { type: 'authors'; action: 'list' }
  | { type: 'authors'; action: 'change'; at: number; change: Partial<Omit<Author, 'line'>> }
  | { type: 'authors'; action: 'move'; at: number; to: number }
  | { type: 'authors'; action: 'remove' | 'photo' | 'noPhoto'; at: number }
  /** Where they work, by key. */
  | { type: 'places'; action: 'add'; text: string }
  | { type: 'places'; action: 'change'; key: string; change: { key?: string; name?: string } }
  | { type: 'places'; action: 'remove' | 'logo' | 'noLogo'; key: string }
  /** The other logos, by rank. */
  | { type: 'logos'; action: 'add' }
  | { type: 'logos'; action: 'move'; at: number; to: number }
  | { type: 'logos'; action: 'remove'; at: number }
  | { type: 'addCover' }
  | { type: 'go'; index: number }
  | { type: 'goSection'; index: number }
  | { type: 'addSection' }
  | { type: 'addSlide' }
  | { type: 'slide'; index: number; action: 'rename' | 'duplicate' | 'hide' | 'remove' }
  /** `ungroup` takes only the title of the section away. */
  | { type: 'section'; index: number; action: 'rename' | 'duplicate' | 'ungroup' | 'remove' }
  | { type: 'moveSlide'; index: number; drop: Drop }
  | { type: 'moveSection'; index: number; after: number }
  | { type: 'split'; split?: 'across' | 'down' }
  /** Takes the container with the cursor away. */
  | { type: 'merge' }
  /** Of the container with the cursor, in %. */
  | { type: 'share'; value: number | 'fit' }
  /** How it places its content. Without a value: as what is around it. */
  | { type: 'placing'; key: CellKey; value?: string }
  | { type: 'cell'; path: string }
  /** Recurring elements, on this slide. Without a name: all of them. */
  | { type: 'without'; name?: string; shown: boolean }
  /** Those of the chosen theme. */
  | { type: 'addRecurring'; what: 'text' | 'picture' | 'svg' | 'line' | 'html' }
  | { type: 'recurring'; name: string; action: 'go' | 'draw' | 'rename' | 'remove' }
  /** Opens the selected drawing. */
  | { type: 'draw' }
  /** The user looks at the themes, or not any more. */
  | { type: 'tab'; themes: boolean }
  | { type: 'themes'; name: string; action: 'choose' | 'import' | 'duplicate' | 'rename' | 'remove' | 'use' | 'undo' }
  | { type: 'themeLook'; look: LookName }
  | { type: 'themeValue'; key: LookKey; value: string }
  | { type: 'font'; value?: FontName }
  /** Without a value: the one of the section, or of the presentation. */
  /** Of the slide, or of a section: this one, or the one whose title has the cursor. */
  | { type: 'theme'; of: 'section' | 'slide'; section?: number; value?: string }
  /** A color, or nothing. */
  | { type: 'background'; value?: string }
  | { type: 'backgroundFile' }
  | { type: 'showTitle'; show: boolean }
  /** An attribute of the selected video: without a value, it is taken away. */
  | { type: 'video'; key: Exclude<keyof VideoAttrs, 'paused'>; value?: string }
  /** The selected video waits for a click, or not. */
  | { type: 'starts'; onClick: boolean }
  /** Looks at another part of the selection. */
  | { type: 'part'; key: string }
  /** This part appears, turns pale, disappears or has another color, on a new click. */
  | { type: 'animate'; does: 'appear' | 'dim' | 'hide' | 'color'; color?: string }
  | { type: 'oneByOne' }
  /** One of the animations of the slide shown, by its rank among them. */
  | { type: 'animation'; which: number; change: 'remove' | Way | [click: number, rank: number] | { how: Step } | Pick<Animation, 'color'> }
  /** The selected objects go together, or not any more. */
  | { type: 'group' }
  | { type: 'ungroup' }
  | { type: 'insertTable'; columns: number; rows: number }
  | { type: 'table'; action: TableAction }
  /** Asks for works to cite. */
  | { type: 'cite'; where: 'slide' | 'text' }
  | { type: 'slideKind'; kind: 'normal' | SlideKind }
  | { type: 'notes' }
  | { type: 'insert'; what: 'text' | 'math' | 'picture' | 'video' | 'horizontal' | 'vertical' | 'html' }
  | { type: 'mark'; kind: MarkKind; value?: string }
  | { type: 'list'; ordered: boolean }
  /** The items of a list go one level deeper, or back. */
  | { type: 'level'; deeper: boolean }
  | { type: 'place'; free: boolean }
  /** The selected object goes past the next one that overlaps it. */
  | { type: 'stack'; way: 1 | -1 }
  | { type: 'width'; value?: number }
  | { type: 'size'; value: number }
  /** Without a value: the one of the theme. */
  | { type: 'color'; value?: string }
  | { type: 'thick'; value?: number };
