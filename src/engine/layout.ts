// Fits a slide: pictures give way first, the text keeps its size.
import { fill } from './layers.ts';
import { setSteps } from './steps.ts';

/** An image, a video, or an SVG with layers. */
type Picture = HTMLElement;
/** Pictures do not get lower than this, in pixels of the slide. */
const least = 72;

/** Creates the slide in `parent`. `done` is called after each layout: does something stick out, and has everything arrived? */
export function mount(parent: HTMLElement, html: string, done: (overflow: boolean, complete: boolean) => void = () => {}): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  const slide = document.importNode(template.content, true).firstElementChild as HTMLElement;
  parent.append(slide);
  // As it is after all its clicks, unless something else is asked.
  setSteps(slide, Infinity);
  const pictures = [...slide.querySelectorAll<Picture>('img, video')];
  const layered = [...slide.querySelectorAll<Picture>('.layered')];
  let expected = pictures.length + layered.length + 1;
  const update = () => slide.isConnected && done(layout(slide), expected <= 0);
  const arrived = () => {
    expected--;
    update();
  };
  for (const picture of pictures) {
    picture.draggable = false;
    picture.addEventListener(picture instanceof HTMLVideoElement ? 'loadedmetadata' : 'load', arrived);
    picture.addEventListener('error', arrived);
  }
  for (const picture of layered) void fill(picture).then(arrived, arrived);
  document.fonts.ready.then(arrived);
  update();
  return slide;
}

/** Sizes the pictures. Returns true if the content still sticks out of the slide. */
export function layout(slide: HTMLElement): boolean {
  const body = slide.querySelector<HTMLElement>('.body')!;
  const pictures = [...slide.querySelectorAll<Picture>(':is(img, video, .layered)[data-w]')];
  const flowing = pictures.filter((image) => !image.closest('.free'));
  const limit = (images: Picture[], height: number) => images.forEach((image) => resize(slide, image, height));
  limit(pictures, Infinity);
  const cells = [body, ...body.querySelectorAll<HTMLElement>('.cell')];
  const leaves = cells.filter((one) => !one.matches('.across, .down'));
  const isFull = (one: HTMLElement) => one.scrollHeight > one.clientHeight + 1 || one.scrollWidth > one.clientWidth + 1;
  /** Gives these pictures up to `room`, as long as the slide holds it. Those whose width was set by hand are served first. */
  const serve = (mine: Picture[], room: number, tooHigh: () => boolean) => {
    limit(mine, room);
    if (!mine.length || !tooHigh()) return;
    limit(mine, least);
    for (const fixed of [true, false]) {
      const set = mine.filter((image) => 'fixed' in image.dataset === fixed);
      let low = least;
      let high = room;
      while (set.length && high - low > 1) {
        const middle = (low + high) / 2;
        limit(set, middle);
        if (tooHigh()) high = middle;
        else low = middle;
      }
      limit(set, low);
    }
  };

  limit(flowing, least);
  fitCover(slide);
  // What fits its content comes first: a picture there says how large its container is.
  const [fitting, others] = [leaves.filter((leaf) => leaf.closest('.fit')), leaves.filter((leaf) => !leaf.closest('.fit'))];
  for (const leaf of fitting) {
    const mine = flowing.filter((image) => leaf.contains(image));
    if (!mine.length) continue;
    const around = leaf.closest('.fit')!.parentElement!;
    // Without a size, no more than an equal part.
    const part = around.matches('.down') && mine.every((image) => !('fixed' in image.dataset)) ? around.childElementCount : 1;
    serve(mine, around.clientHeight / part, () => cells.some(isFull));
  }
  // Each of the others gets its room from its size and from its text. Then its pictures fill it, whatever the others hold.
  const rooms = others.map((leaf) => Math.max(leaf.clientHeight, leaf.scrollHeight));
  others.forEach((leaf, k) => serve(flowing.filter((image) => leaf.contains(image)), rooms[k]!, () => leaf.scrollHeight > rooms[k]! + 1));
  return [body, ...leaves].some(isFull) || isTooHigh(slide) || [...slide.querySelectorAll<HTMLElement>('.free, .references')].some((one) => !one.closest('.recurring') && outside(slide, one));
}

/** On the title page, what is under the title does not fit. */
function isTooHigh(slide: HTMLElement): boolean {
  const about = slide.querySelector<HTMLElement>('.about');
  return !!about && about.offsetTop + about.offsetHeight > slide.clientHeight - parseFloat(getComputedStyle(slide).paddingBottom) + 1;
}

/** The logos and the photos of the authors give way too. */
function fitCover(slide: HTMLElement): void {
  const about = slide.querySelector<HTMLElement>('.about');
  if (!about) return;
  const shrink = (one: HTMLElement | null, to: number, isFull: () => boolean) => {
    for (let fit = 100; one && fit >= to; fit -= 5) {
      one.style.setProperty('--fit', String(fit / 100));
      if (!isFull()) return;
    }
  };
  const signs = about.querySelector<HTMLElement>('.signs');
  const rows = [...(signs?.querySelectorAll<HTMLElement>(':scope > :not(.free)') ?? [])];
  const isWide = () => rows.reduce((sum, row) => sum + row.offsetWidth, (rows.length - 1) * parseFloat(getComputedStyle(signs!).columnGap)) > about.clientWidth + 1;
  signs?.classList.remove('wrapped');
  shrink(signs, 50, isWide);
  signs?.classList.toggle('wrapped', isWide());
  const team = about.querySelector<HTMLElement>(':scope > .authors:not(.free, .by-names)');
  about.classList.remove('tight');
  shrink(team, 70, () => isTooHigh(slide));
  if (!isTooHigh(slide)) return;
  about.classList.add('tight');
  shrink(team, 40, () => isTooHigh(slide));
}

/** What the width of a picture is a percentage of, in pixels of the slide. */
export function roomFor(slide: HTMLElement, image: HTMLElement): number {
  const row = image.closest<HTMLElement>('.pictures')!;
  const free = image.closest<HTMLElement>('.free');
  const alone = free && (free === image || !free.style.width);
  // Of what is around, when its container is only as wide as the picture.
  const fit = free ? null : image.closest<HTMLElement>('.across > .fit');
  if (fit) return fit.parentElement!.clientWidth;
  return alone ? slide.clientWidth : row.clientWidth - (row.childElementCount - 1) * parseFloat(getComputedStyle(row).columnGap || '0');
}

function resize(slide: HTMLElement, image: Picture, height: number): void {
  const ratio = Number(image.dataset.ratio) || ratioOf(image);
  const width = (roomFor(slide, image) * Number(image.dataset.w)) / 100;
  image.style.width = `${ratio > 0 ? Math.min(width, height * ratio) : width}px`;
  image.style.height = 'auto';
  if (ratio > 0) image.style.aspectRatio = String(ratio);
}

function ratioOf(image: Picture): number {
  if (image instanceof HTMLImageElement) return image.naturalWidth / image.naturalHeight;
  if (image instanceof HTMLVideoElement) return image.videoWidth / image.videoHeight;
  const box = image.shadowRoot?.querySelector('svg')?.viewBox.baseVal;
  return box ? box.width / box.height : NaN;
}

function outside(slide: HTMLElement, one: HTMLElement): boolean {
  const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = one;
  return x < -1 || y < -1 || x + w > slide.clientWidth + 1 || y + h > slide.clientHeight + 1;
}
