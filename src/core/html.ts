// What the elements of a slide have in common.
import { familyOf } from './fonts.ts';
import type { Animation, Attrs, Issue, Portrait } from './model.ts';

/** Where a file named in the source really is, or what is wrong with it. */
export type Media = { url: string; ratio?: number; issue?: Issue['code']; layers?: () => string[] } | { url?: undefined; issue: Issue['code'] };
/** With `portrait`, the name is the one of an author or of a place: any picture named after it. */
export type FindMedia = (name: string, portrait?: Portrait) => Media;

/** What happens to an element, for the engine: `1.0:appear:fade 3.1:color:crimson`. */
const moments = (steps: Animation[]): string =>
  steps.map(({ click, rank, does, how, color }) => [`${click}.${rank}`, does, color ?? (how === 'none' ? '' : how)].filter(Boolean).join(':')).join(' ');
/** The attributes of words that are animated. */
export const animated = (steps: Animation[]): string => ` class="step" data-steps="${moments(steps)}"`;

export function attributes(attrs: Attrs, line: number, name = '', style = ''): string {
  // What is said of a group is for each of its objects as a whole, wherever it is written.
  const steps = [...(attrs.steps ?? []).filter((one) => !one.group), ...(attrs.shared ?? [])];
  const classes = [name, attrs.at && 'free', attrs.z && 'raised', steps.length && 'step'].filter(Boolean).join(' ');
  const styles = [
    style,
    attrs.at && `left:${attrs.at[0]}%;top:${attrs.at[1]}%`,
    attrs.w !== undefined && `width:${attrs.w}%`,
    attrs.size !== undefined && `font-size:${attrs.size}em`,
    attrs.font && `font-family:${familyOf(attrs.font)}`,
    attrs.color && `color:${attrs.color}`,
    attrs.z && `--z:${attrs.z}`,
  ].filter(Boolean);
  return (
    (classes ? ` class="${classes}"` : '') + (styles.length ? ` style="${styles.join(';')}"` : '') + (steps.length ? ` data-steps="${moments(steps)}"` : '') + ` data-line="${line}"`
  );
}
