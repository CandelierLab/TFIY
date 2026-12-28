// One page per slide, with everything on it, for a PDF.
import { mount } from './layout.ts';
import { height, sources, width } from './stage.ts';
import { still } from './video.ts';

export async function print(): Promise<void> {
  const style = document.createElement('style');
  style.textContent = `@page { size: ${width}px ${height}px; margin: 0; }`;
  const pages = document.createElement('div');
  pages.className = 'pages';
  document.head.append(style);
  document.body.append(pages);
  const waiting: Promise<unknown>[] = [document.fonts.ready];
  for (const source of sources) {
    const page = document.createElement('div');
    page.className = 'page';
    Object.assign(page.style, { width: `${width}px`, height: `${height}px` });
    pages.append(page);
    const slide = mount(page, source.html);
    for (const image of slide.querySelectorAll('img')) waiting.push(image.decode().catch(() => {}));
    for (const video of slide.querySelectorAll('video')) waiting.push(still(video));
  }
  document.documentElement.classList.add('printing');
  await Promise.all(waiting);
  // The slides are laid out again with the pictures that have just arrived.
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const clean = () => {
    document.documentElement.classList.remove('printing');
    pages.remove();
    style.remove();
  };
  addEventListener('afterprint', clean, { once: true });
  window.print();
}
