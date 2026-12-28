// Small slides, for the overview.
import { mount } from './layout.ts';
import { height, sources, width } from './stage.ts';
import { still } from './video.ts';

const seen = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      const holder = target as HTMLElement;
      const slide = mount(holder.firstElementChild as HTMLElement, sources[Number(holder.dataset.index)]!.html);
      for (const video of slide.querySelectorAll('video')) void still(video);
    }
  },
  { rootMargin: '300px' },
);

/** Drawn when it comes into view. */
export function small(index: number, across: number): HTMLElement {
  const stage = document.createElement('div');
  stage.className = 'stage';
  Object.assign(stage.style, { width: `${width}px`, height: `${height}px` });
  stage.style.setProperty('--scale', String(across / width));
  const holder = document.createElement('div');
  holder.className = 'small';
  holder.inert = true;
  holder.dataset.index = String(index);
  Object.assign(holder.style, { width: `${across}px`, height: `${(across * height) / width}px` });
  holder.append(stage);
  seen.observe(holder);
  return holder;
}
