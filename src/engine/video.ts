// Plays the videos of a slide when it is shown.
const playing = new Set<HTMLVideoElement>();
const videosOf = (slide: HTMLElement) => slide.querySelectorAll<HTMLVideoElement>('video[data-video]');
const from = (video: HTMLVideoElement) => Number(video.dataset.from ?? 0);

/** Puts each video on its first image. */
export function rewind(slide: HTMLElement): void {
  for (const video of videosOf(slide)) stop(video);
}

/** Starts the videos, except those that wait for a click, or that are not there. */
export function playVideos(slide: HTMLElement): void {
  for (const video of videosOf(slide)) {
    if (video.closest('.waiting, .unplayed')) stop(video);
    else if (!playing.has(video)) start(video);
  }
}

function start(video: HTMLVideoElement): void {
  playing.add(video);
  if (from(video) !== video.currentTime) video.currentTime = from(video);
  video.playbackRate = Number(video.dataset.speed ?? 1);
  // Before the first click or key, browsers refuse the sound: it comes with it.
  video.play().catch((error: DOMException) => {
    if (error.name !== 'NotAllowedError' || video.muted) return;
    video.muted = true;
    void video.play().catch(() => {});
    const loud = () => {
      video.muted = false;
      removeEventListener('pointerdown', loud, true);
      removeEventListener('keydown', loud, true);
    };
    addEventListener('pointerdown', loud, true);
    addEventListener('keydown', loud, true);
  });
  const { to } = video.dataset;
  if (to === undefined && !(video.loop && from(video))) return;
  // The browser knows nothing of this end: we look at each image.
  const end = Number(to ?? Infinity);
  const watch = () => {
    if (!playing.has(video)) return;
    if (video.currentTime >= Math.min(end, video.duration - 0.05 || Infinity)) {
      if (video.loop) video.currentTime = from(video);
      else if (end < video.duration) return video.pause();
    }
    requestAnimationFrame(watch);
  };
  watch();
}

function stop(video: HTMLVideoElement): void {
  playing.delete(video);
  video.pause();
  const first = () => {
    if (!playing.has(video) && video.currentTime !== from(video)) video.currentTime = from(video);
  };
  if (video.readyState) first();
  else video.addEventListener('loadedmetadata', first, { once: true });
}

/** Frees what the videos of a slide use, and takes the slide away. */
export function close(slide: HTMLElement): void {
  for (const video of slide.querySelectorAll('video')) {
    playing.delete(video);
    video.removeAttribute('src');
    video.load();
  }
  slide.remove();
}

/** Keeps only one image of a video, where there are many of them. */
export function still(video: HTMLVideoElement): Promise<void> {
  return new Promise((done) => {
    const at = from(video);
    const draw = () => {
      const image = document.createElement('canvas');
      image.width = Math.min(1280, video.videoWidth) || 160;
      image.height = Math.round((image.width * video.videoHeight) / video.videoWidth) || 90;
      image.getContext('2d')!.drawImage(video, 0, 0, image.width, image.height);
      image.className = video.className;
      image.style.cssText = video.style.cssText;
      video.replaceWith(image);
      video.removeAttribute('src');
      video.load();
      done();
    };
    video.addEventListener(at ? 'seeked' : 'loadeddata', draw, { once: true });
    if (at) video.addEventListener('loadedmetadata', () => (video.currentTime = at), { once: true });
    video.addEventListener('error', () => done(), { once: true });
  });
}

/** The controls come with the mouse. The keyboard stays with the presentation. */
export function giveControls(slide: HTMLElement): void {
  for (const video of slide.querySelectorAll<HTMLVideoElement>('video[data-video]:not(.behind)')) {
    video.addEventListener('pointermove', (event) => {
      if (event.movementX || event.movementY) video.controls = true;
    });
    video.addEventListener('pointerleave', () => (video.controls = false));
    video.addEventListener('focus', () => video.blur());
  }
}
