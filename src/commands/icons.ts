// Drawn like the icons of VS Code: on a grid of 16, with a line of 1.
const paths = {
  right: 'M6 3.500l4.500 4.500L6 12.500',
  down: 'M3.500 6L8 10.500 12.500 6',
  folder: 'M1.500 12V4A1.500 1.500 0 0 1 3 2.500h3l1.500 2H13A1.500 1.500 0 0 1 14.500 6v6a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 12z',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3.500 8h9',
  check: 'M3 8.500l3.500 3.500L13 4.500',
  close: 'M4 4l8 8M12 4l-8 8',
  dots: 'M3.500 8h.01M8 8h.01M12.500 8h.01',
  grip: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01',
  section: 'M2.500 3.500h7M4.500 3.500v9h3M4.500 8h3M10 8h4M10 12.500h4',
  slide: 'M1.500 5A1.500 1.500 0 0 1 3 3.500h10A1.500 1.500 0 0 1 14.500 5v6a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 11z',
  hidden: 'M2 2l12 12M6 4.300A7 7 0 0 1 14.500 8a9 9 0 0 1-2 2.700M4 5.300A9 9 0 0 0 1.500 8 7 7 0 0 0 10 11.700',
  text: 'M3 5V3.500h10V5M8 3.500v9M6 12.500h4',
  math: 'M12.500 5V3.500h-9L8 8l-4.500 4.500h9V11',
  picture: 'M1.500 4A1.500 1.500 0 0 1 3 2.500h10A1.500 1.500 0 0 1 14.500 4v8a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 12zM2 11.500l3.500-3.500 3 3L10.500 9l3.500 3M10.500 6h.01',
  svg: 'M9.500 13.500H3A1.500 1.500 0 0 1 1.500 12V4A1.500 1.500 0 0 1 3 2.500h10A1.500 1.500 0 0 1 14.500 4v4M4.500 9.500C6 5 8 5 9 7M12.500 10v4.500M10.250 12.250h4.500',
  video: 'M1.500 5A1.500 1.500 0 0 1 3 3.500h6A1.500 1.500 0 0 1 10.500 5v6A1.500 1.500 0 0 1 9 12.500H3A1.500 1.500 0 0 1 1.500 11zM10.500 7l4-2.500v7l-4-2.500',
  table: 'M1.500 4A1.500 1.500 0 0 1 3 2.500h10A1.500 1.500 0 0 1 14.500 4v8a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 12zM1.500 6h13M1.500 9.700h13M6 6v7.500M10.300 6v7.500',
  horizontal: 'M1.500 8h13',
  vertical: 'M8 1.500v13',
  reference: 'M3 2.500h7.500l2.500 2.500v8.500H3zM5.500 6h3M5.500 8.500h5M5.500 11h5',
  notes: 'M2.500 2.500h11v8h-6L4.500 13.500v-3h-2zM5 5.500h6M5 7.700h4',
  html: 'M5.500 4L1.500 8l4 4M10.500 4l4 4-4 4',
  bullets: 'M2.500 4h.01M2.500 8h.01M2.500 12h.01M6 4h8M6 8h8M6 12h8',
  deeper: 'M2.500 3.500h11M8 6.500h5.500M8 9.500h5.500M2.500 12.500h11M2.500 6l2.200 2-2.200 2',
  back: 'M2.500 3.500h11M8 6.500h5.500M8 9.500h5.500M2.500 12.500h11M4.700 6L2.500 8l2.200 2',
  beside: 'M1.500 4A1.500 1.500 0 0 1 3 2.500h10A1.500 1.500 0 0 1 14.500 4v8a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 12zM8 2.500v11',
  stacked: 'M1.500 4A1.500 1.500 0 0 1 3 2.500h10A1.500 1.500 0 0 1 14.500 4v8a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 12zM1.500 8h13',
  trash: 'M2.500 4h11M6 4V2.500h4V4M4 4l.7 9.500h6.600L12 4M6.700 6.700v4M9.300 6.700v4',
  undo: 'M5.500 3L2.500 6l3 3M2.500 6h7a3.500 3.500 0 0 1 0 7H6',
  alignLeft: 'M2.500 4h11M2.500 8h7M2.500 12h9',
  alignCenter: 'M2.500 4h11M4.500 8h7M3.500 12h9',
  alignRight: 'M2.500 4h11M6.500 8h7M4.500 12h9',
  alignTop: 'M2 2.500h12M5 5v7h6V5z',
  alignMiddle: 'M2 8h2M12 8h2M4.500 4.500v7h7v-7z',
  alignBottom: 'M2 13.500h12M5 4v7h6V4z',
  spread: 'M2 2h12M2 14h12M5 4.500h6v2.500H5zM5 9h6v2.500H5z',
  even: 'M2 1.500h12M2 14.500h12M5 4h6v1.500H5zM5 7.200h6v1.500H5zM5 10.400h6v1.500H5z',
  link: 'M6.500 9.500l3-3M7 4.500l1.500-1.500a3.200 3.200 0 0 1 4.500 4.500L11.500 9M9 11.500L7.500 13A3.200 3.200 0 0 1 3 8.500L4.500 7',
};
/** Letters say more than a drawing. */
const letters = {
  bold: '<b>B</b>',
  italic: '<i class="serif">I</i>',
  color: '<span class="ink">A</span>',
  sup: '<span>x<sup>2</sup></span>',
  sub: '<span>x<sub>2</sub></span>',
  inlineMath: '<i class="serif">η</i>',
  ordered: '<span class="digits">1.<br>2.</span>',
  citation: '<span class="mono">[@]</span>',
  code: '<span class="mono">`a`</span>',
};

export type IconName = keyof typeof paths | keyof typeof letters;

export function icon(name: IconName): HTMLElement {
  const holder = document.createElement('span');
  holder.className = 'icon';
  holder.ariaHidden = 'true';
  if (name in letters) holder.innerHTML = letters[name as keyof typeof letters];
  else {
    const width = name === 'dots' || name === 'grip' || name === 'check' ? 1.6 : 1;
    holder.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name as keyof typeof paths]}"/></svg>`;
  }
  return holder;
}
