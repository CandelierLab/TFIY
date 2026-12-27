// Fits a slide: pictures give way first, the text keeps its size.

/** Pictures do not get lower than this, in pixels of the slide. */
const least = 72;

/** Creates the slide in `parent`. `done` is called after each layout, with what sticks out. */
export function mount(parent: HTMLElement, html: string, done: (overflow: boolean) => void = () => {}): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  const slide = document.importNode(template.content, true).firstElementChild as HTMLElement;
  parent.append(slide);
  const update = () => slide.isConnected && done(layout(slide));
  for (const image of slide.querySelectorAll('img')) {
    image.draggable = false;
    image.addEventListener('load', update);
  }
  document.fonts.ready.then(update);
  update();
  return slide;
}

/** Sizes the pictures. Returns true if the content still sticks out of the slide. */
export function layout(slide: HTMLElement): boolean {
  const body = slide.querySelector<HTMLElement>('.body')!;
  const pictures = [...slide.querySelectorAll<HTMLImageElement>('img[data-w]')];
  const flowing = pictures.filter((image) => !image.closest('.free'));
  const limit = (images: HTMLImageElement[], height: number) => images.forEach((image) => resize(slide, image, height));
  limit(pictures, Infinity);
  limit(flowing, body.clientHeight);

  const tooHigh = () => body.scrollHeight > body.clientHeight + 1;
  if (tooHigh()) {
    // Pictures whose width was set by hand give way last.
    for (const fixed of [false, true]) {
      const sets = independent(flowing).map((set) => set.filter((image) => 'fixed' in image.dataset === fixed));
      sets.forEach((set) => limit(set, least));
      if (tooHigh()) continue;
      for (const set of sets) {
        let low = least;
        let high = body.clientHeight;
        while (set.length && high - low > 1) {
          const middle = (low + high) / 2;
          limit(set, middle);
          if (tooHigh()) high = middle;
          else low = middle;
        }
        limit(set, low);
      }
      break;
    }
  }
  return tooHigh() || body.scrollWidth > body.clientWidth + 1 || [...slide.querySelectorAll<HTMLElement>('.free')].some((one) => outside(slide, one));
}

/** Pictures of separate columns are sized separately, unless something else shares the height. */
function independent(pictures: HTMLImageElement[]): HTMLImageElement[][] {
  const blocks = new Set(pictures.map((image) => image.closest('.columns')));
  if (blocks.size !== 1 || blocks.has(null)) return [pictures];
  const columns = [...new Set(pictures.map((image) => image.closest('.column')))];
  return columns.map((column) => pictures.filter((image) => image.closest('.column') === column));
}

function resize(slide: HTMLElement, image: HTMLImageElement, height: number): void {
  const row = image.closest<HTMLElement>('.pictures')!;
  const free = image.closest<HTMLElement>('.free');
  const alone = free && (free === image || !free.style.width);
  const count = row.childElementCount;
  const available = alone ? slide.clientWidth : row.clientWidth - (count - 1) * parseFloat(getComputedStyle(row).columnGap || '0');
  const ratio = Number(image.dataset.ratio) || image.naturalWidth / image.naturalHeight;
  const width = (available * Number(image.dataset.w)) / 100;
  image.style.width = `${ratio > 0 ? Math.min(width, height * ratio) : width}px`;
  image.style.height = 'auto';
  if (ratio > 0) image.style.aspectRatio = String(ratio);
}

function outside(slide: HTMLElement, one: HTMLElement): boolean {
  const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = one;
  return x < -1 || y < -1 || x + w > slide.clientWidth + 1 || y + h > slide.clientHeight + 1;
}
