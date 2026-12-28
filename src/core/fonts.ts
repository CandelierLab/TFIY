// The fonts. All of them come with TFIY, and those used go inside the .html: they are the same on every computer.
export const fonts = {
  sans: { family: 'Inter Variable', or: 'system-ui, sans-serif' },
  /** Drawn to replace Arial: the same widths. */
  arial: { family: 'Arimo Variable', or: 'Arial, Helvetica, sans-serif' },
  rounded: { family: 'Nunito Variable', or: 'sans-serif' },
  condensed: { family: 'Roboto Condensed Variable', or: "'Arial Narrow', sans-serif" },
  serif: { family: 'STIX Two Text Variable', or: "'Times New Roman', serif" },
  slab: { family: 'Roboto Slab Variable', or: 'serif' },
  mono: { family: 'JetBrains Mono Variable', or: 'ui-monospace, monospace' },
  poster: { family: 'League Gothic', or: "Impact, 'Arial Narrow', sans-serif" },
  script: { family: 'Caveat Variable', or: 'cursive' },
} as const;

export type FontName = keyof typeof fonts;
export const fontNames = Object.keys(fonts) as FontName[];
export const isFont = (name: string): name is FontName => name in fonts;

/** For CSS. */
export const familyOf = (name: FontName): string => `'${fonts[name].family}',${fonts[name].or}`;

/** The fonts that some HTML needs, besides the default one that is always there. */
export const fontsIn = (html: string): FontName[] => fontNames.filter((name) => name !== 'sans' && html.includes(fonts[name].family));
