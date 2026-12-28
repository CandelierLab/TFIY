// What the settings say on the title page: the authors, the event and the logos.
import { attributes, type FindMedia, type Media } from './html.ts';
import { escapeHtml, plain } from './inline.ts';
import { displayOf, isDisplay, labsOf, logosOf, speakerOf, type Author, type BlockName, type Deck, type Issue } from './model.ts';

/** From this many authors, their photos take several rows. */
const most = { '16:9': 6, '4:3': 4 };

export function drawCover(deck: Deck, find: FindMedia, write: (text: string, line: number) => string, report: (issue: Issue) => void): string {
  /** What the mouse can move. Its line is where it is written, if it is. */
  const block = (name: BlockName, inner: string, more = '', tag = 'div') => {
    const { attrs, line = -1 } = deck[name];
    return inner && `<${tag}${attributes(attrs, line, `${name}${more}`)} data-setting="${name}">${inner}</${tag}>`;
  };
  const authors = deck.people.length ? block('authors', team(deck, find, write), ` by-${displayOf(deck)}`) : isDisplay(deck.authors.value) ? '' : block('authors', write(deck.authors.value, deck.authors.line!), '', 'p');
  const event = block('event', write(deck.event.value, deck.event.line!), '', 'p');

  const hosts = deck.hosts.value === 'off' ? [] : labsOf(deck).map(({ key, name }) => picture(find(key, 'logos'), name));
  const logos = logosOf(deck).map((name) => {
    const media = find(name);
    if (media.issue) report({ code: media.issue, line: deck.logos.line!, mark: name, detail: name });
    return picture(media, '');
  });
  const signs = [block('hosts', hosts.join('')), block('logos', logos.join(''))].filter(Boolean);
  const together = signs.length < 2 || deck.logos.attrs.together;
  return `<div class="about">${authors}${event}${signs.length ? `<div class="signs${signs.length < 2 ? '' : together ? ' both' : ' both apart'}">${signs.join('')}</div>` : ''}</div>`;
}

const picture = (media: Media, name: string): string => (media.url === undefined ? '' : `<img src="${escapeHtml(media.url)}" alt="${escapeHtml(name)}"${media.ratio ? ` style="aspect-ratio:${media.ratio}"` : ''}>`);

/** `Jean-Marc` stays on one line. */
const whole = (html: string): string => (html.includes('<') ? html : html.replace(/[\p{L}\p{M}]+(-[\p{L}\p{M}]+)+/gu, '<span class="whole">$&</span>'));

/** `CD`, for an author without a photo. */
export function initialsOf(name: string): string {
  const words = plain(name).match(/\p{L}[\p{L}\p{M}'’]*/gu) ?? [];
  return [words[0], ...(words.length > 1 ? [words.at(-1)] : [])].map((word) => word?.[0]?.toUpperCase() ?? '').join('');
}

/** The authors, one by one, and where they work. */
function team(deck: Deck, find: FindMedia, write: (text: string, line: number) => string): string {
  const { people, authors, format } = deck;
  const display = displayOf(deck);
  if (display === 'off') return '';
  const labs = labsOf(deck);
  const { affiliations = 'numbers', square } = authors.attrs;
  // When they all work in the same place, nothing has to tell them apart.
  const alike = labs.length < 2 && people.every((one) => one.labs.length === labs.length);
  // Alone, or when nobody is put forward, they all look the same.
  const first = speakerOf(deck) ?? people[0]!;
  const isSpeaker = (one: Author) => (display === 'speaker' ? one === first : one.speaker && people.length > 1);

  const name = (one: Author) => {
    const own = one.labs.map((key) => labs.findIndex((lab) => lab.key === key) + 1).sort((a, b) => a - b);
    return whole(write(one.name, one.line)) + (affiliations === 'numbers' && !alike && own.length ? `<sup>${own.join(',')}</sup>` : '');
  };
  const short = (one: Author) => (affiliations === 'short' ? one.labs.map(escapeHtml).join(', ') : '');
  const start = (tag: string, one: Author) => `<${tag}${isSpeaker(one) ? ' class="orator"' : ''} data-line="${one.line}">`;
  const portrait = (one: Author) => {
    const { url } = find(plain(one.name), 'authors');
    const face = url === undefined ? `<span class="face">${escapeHtml(initialsOf(one.name))}</span>` : `<img class="face" src="${escapeHtml(url)}" alt="">`;
    return `${start('figure', one)}${face}<figcaption>${name(one)}${short(one) && `<small>${short(one)}</small>`}</figcaption></figure>`;
  };

  /** Rows of the same length, or almost. */
  const grid = (all: Author[], longest: number) => {
    const rows = Math.ceil(all.length / longest);
    return `style="--columns:${Math.ceil(all.length / rows)};--rows:${rows}">${all.map(portrait).join('')}</div>`;
  };
  const look = square ? ' square' : '';
  const who =
    display === 'names'
      ? `<p>${people.map((one) => `${start('span', one)}${name(one)}</span>${short(one) && ` <small>(${short(one)})</small>`}`).join(', ')}</p>`
      : display === 'photos'
        ? `<div class="team${look}" ${grid(people, most[format])}`
        : `<div class="lead${look}">${portrait(first)}${people.length > 1 ? `<div class="others" ${grid(people.filter((one) => one !== first), people.length > 11 ? 3 : people.length > 5 ? 2 : 1)}` : ''}</div>`;
  const places = affiliations === 'numbers' ? labs.map((lab, k) => `<span data-line="${lab.line}">${alike ? '' : `<sup>${k + 1}</sup> `}${write(lab.name, lab.line)}</span>`) : [];
  return `${who}${places.length ? `<p class="labs${places.length > 4 ? ' many' : ''}">${places.join('')}</p>` : ''}`;
}
