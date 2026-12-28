// Help while typing: files, works, layers, attributes, and objects after a /.
import * as path from 'node:path';
import * as vscode from 'vscode';
import { plainTex, shortName } from '../core/bib.ts';
import { colors, hex, papers } from '../core/colors.ts';
import { fontNames } from '../core/fonts.ts';
import { freeName } from '../core/animate.ts';
import { groupsIn } from '../core/clicks.ts';
import { displays, labsOf, pictureFile, recurringOf, slideAt, transitions, videoFile, type Deck } from '../core/model.ts';
import { linesOf } from '../core/parse.ts';
import { attributesOf, settings, step, suggest, valued, type Holder, type Wanted } from '../core/suggest.ts';
import { fill, type Words } from '../i18n.ts';
import type { MediaFolder } from './media.ts';

const { CompletionItem: Item, CompletionItemKind: Kind, SnippetString: Snippet } = vscode;
/** Opens the next list by itself: the files after `![](`, the values after `theme=`. */
const more = { command: 'editor.action.triggerSuggest', title: '' };

export function complete(read: (document: vscode.TextDocument) => { media: MediaFolder; deck: Deck }, words: () => Words): vscode.Disposable {
  return vscode.languages.registerCompletionItemProvider(
    { language: 'tfiy', scheme: 'file' },
    {
      provideCompletionItems(document, { line, character }, _, { triggerCharacter }) {
        const lines = linesOf(document.getText());
        const wanted = suggest(lines, line, character);
        // After a `:`, only what happens on a click: `+2:`.
        if (!wanted || (triggerCharacter === ':' && wanted.kind !== 'effect')) return undefined;
        const range = new vscode.Range(line, wanted.from, line, wanted.to);
        const items = itemsFor(wanted, lines, line, read(document), words());
        items.forEach((item, k) => {
          item.range = range;
          item.sortText = String(k).padStart(5, '0');
        });
        return items;
      },
    },
    '/', '(', '@', '{', '=', ' ', ',', '+', ':',
  );
}

function itemsFor(wanted: Wanted, lines: string[], line: number, { media, deck }: { media: MediaFolder; deck: Deck }, words: Words): vscode.CompletionItem[] {
  const { commands: say, help, sample } = words;

  const file = (name: string, folder: string, text = name) => {
    const item = new Item({ label: name, description: folder }, Kind.File);
    item.insertText = text;
    item.filterText = text;
    if (pictureFile.test(name)) item.documentation = new vscode.MarkdownString(`![](${vscode.Uri.file(path.join(media.folder, media.locate(name) ?? name))}|width=240)`);
    return item;
  };
  const files = (types: RegExp[], write = (name: string) => name) =>
    media
      .files()
      .filter((one) => types.some((type) => type.test(one)))
      .map((one) => file(media.nameOf(one), path.posix.dirname(one).replace(/^media\/?/, ''), write(media.nameOf(one))));
  const named = (name: string, detail = '', kind = Kind.Property) => {
    const item = new Item({ label: name.replace(/=$/, ''), description: detail }, kind);
    item.insertText = name;
    if (name.endsWith('=') && valued.includes(name.slice(0, -1))) item.command = more;
    return item;
  };
  const values = (list: string[], detail = (_: string) => '') => list.map((name) => named(name, detail(name), Kind.Value));
  const paints = (list: string[]) =>
    list.map((name) => {
      const item = new Item(name, Kind.Color);
      item.documentation = `#${hex(name)}`;
      return item;
    });

  /** Another color, on a click. A picture has none. */
  const turns = (on?: Holder) => (on === 'picture' || on === 'video' ? [] : ['normal', ...colors]);
  const inks = (list: string[], before = '') =>
    list.map((name) => {
      const item = name === 'normal' ? named(before + name, help.attributes['+normal'], Kind.Value) : paints([name])[0]!;
      item.label = { label: before + name, description: name === 'normal' ? help.attributes['+normal']! : before && fill(say.turns, name) };
      item.insertText = item.filterText = before + name;
      return item;
    });

  switch (wanted.kind) {
    case 'object': {
      const object = (label: string, english: string, text: string, next = false) => {
        const item = new Item(label, Kind.Snippet);
        item.filterText = `/${label} ${english}`;
        item.insertText = new Snippet(text);
        if (next) item.command = more;
        return item;
      };
      // The same first word, so that the first one stays first.
      const line = (label: string, text: string) => Object.assign(object(label, '', text), { filterText: `/${say.line} line rule ${label}` });
      const objects = [
        object(say.slide, 'slide', `## \${1:${sample.slide}}\n\n$0`),
        object(words.kinds.section, 'section', `# \${1:${sample.section}}\n\n$0`),
        object(help.heading, 'heading', '### $0'),
        object(say.bullets, 'bullet list', '- $0'),
        object(help.across, 'split columns side', '|||\n\n$0'),
        object(help.down, 'split rows above below', '---\n\n$0'),
        object(say.picture, 'image picture', '![]($0)', true),
        object(say.video, 'video movie', '![]($0)', true),
        object(say.table, 'table', '| $1 | $2 |\n|---|---|\n| $3 | $4 |\n$0'),
        line(say.horizontalLine, '___'),
        line(say.verticalLine, '| {at=50,20 h=60}'),
        object(say.math, 'equation math', '\\$\\$ $1 \\$\\$$0'),
        object(say.reference, 'reference citation', 'cite: $0', true),
        object(say.notes, 'notes', 'note: $0'),
        object('HTML', 'html', '<div>$1</div>$0'),
      ];
      return wanted.settings ? [...missing(lines, help.settings).map((item) => ((item.filterText = `/${item.insertText as string}`), item)), ...objects] : objects;
    }
    case 'setting':
      return missing(lines, help.settings);
    case 'attribute':
      return [
        ...attributesOf[wanted.on].filter((name) => !wanted.present.includes(name.replace('=', ''))).map((name) => named(name, help.attributes[name.replace('=', '')] ?? '')),
        // The colors are many: once there is a `+`.
        ...(lines[line]![wanted.from] === '+' && attributesOf[wanted.on].includes('+') ? inks(turns(wanted.on), '+') : []),
      ];
    case 'effect':
      return [...step.slice(1).map((name) => named(name.slice(1), help.attributes[name], Kind.Value)), ...(wanted.on === 'video' ? [named('play', help.attributes['+play'], Kind.Value)] : []), ...inks(turns(wanted.on))];
    case 'value':
      switch (wanted.of) {
        case 'theme':
          return values([...deck.themes.keys()].map(quoted), (name) => say.themeNames[name] ?? '');
        case 'transition':
          return values([...transitions], (name) => say.transitions[name] ?? '');
        case 'format':
          return values(['16:9', '4:3']);
        case 'numbers':
          return values(['x/N', 'on', 'off'], (one) => help.numbers[one]!);
        case 'progress':
        case 'hosts':
          return values(['on', 'off']);
        case 'authors':
          return values([...displays], (one) => help.authors[one]!);
        case 'affiliations':
          return values(['short', 'off']);
        case 'size':
          return values(['XS', 'S', 'M', 'L', 'XL']);
        case 'font':
          return values(fontNames, (name) => say.fonts[name]!);
        case 'without':
          return values([...new Set(recurringOf(deck, deck.slides[slideAt(deck, line)]?.theme).map((one) => one.name))].map(quoted));
        case 'group': {
          const names = [...(deck.slides[slideAt(deck, line)] ? groupsIn(deck.slides[slideAt(deck, line)]!).keys() : [])];
          return values([...names, freeName(new Set(names))].map(quoted));
        }
        case 'speed':
          return values(['0.25', '0.5', '1.5', '2', '4', '8']);
        case 'color':
          return paints(colors);
        case 'spacing':
        case 'margin':
          return values(['0', '8', '16', '24', '48', '96'], (size) => `${size} px`);
        case 'thick':
          return values(['1', '2', '4', '8']);
        case 'z':
          return values(['1', '-1'], (level) => (level === '1' ? say.forward : say.backward));
        case 'h':
        case 'w':
          return values(['25', '33', '50', '66', '75', '100'], (width) => `${width} %`);
        case 'logos':
          return files([pictureFile]);
        case 'bg':
          return [...paints(papers), ...files([pictureFile, videoFile], quoted)];
        default:
          return [];
      }
    case 'place': {
      const places = [...deck.labs, ...labsOf(deck).filter((lab) => !deck.labs.some(({ key }) => key === lab.key))].filter(({ key }) => !wanted.present.includes(quoted(key)));
      return [...places.map(({ key, name }) => named(quoted(key), name, Kind.Value)), ...(wanted.present.includes('speaker') ? [] : [named('speaker', help.attributes.speaker!)])];
    }
    case 'color':
      return [
        // The color comes first.
        ...(wanted.present.length || lines[line]![wanted.from] === '+' ? [] : paints(colors)),
        ...step.filter((name) => !wanted.present.includes(name)).map((name) => named(name, help.attributes[name])),
        ...(lines[line]![wanted.from] === '+' ? inks(turns(), '+') : []),
      ];
    case 'share':
      return [
        ...values(['1/2', '1/3', '2/3', '1/4', '3/4', '40%', '60%', 'fit'], (one) => (one === 'fit' ? words.commands.fitHelp : '')),
        ...(wanted.first ? values(['first'], () => help.first) : []),
      ];
    case 'media': {
      const browse = new Item({ label: words.browse, description: words.copyHere }, Kind.Folder);
      browse.insertText = '';
      browse.filterText = ' ';
      browse.command = { command: 'tfiy.browseMedia', title: '' };
      return [...files([pictureFile, videoFile]), browse];
    }
    case 'work':
      return [...media.bibliography().values()].map((one) => {
        const title = plainTex(one.fields.title ?? '');
        const item = new Item({ label: one.key, description: shortName(one) }, Kind.Reference);
        item.filterText = `${one.key} ${shortName(one)} ${title}`;
        item.detail = title;
        item.documentation = plainTex(one.fields.journal ?? one.fields.booktitle ?? '');
        return item;
      });
    case 'layer': {
      const names = media.layers(wanted.src).proposed.filter((name) => !name.includes(','));
      if (wanted.verb) return names.map((name) => named(name, '', Kind.EnumMember));
      return (['show', 'hide'] as const).flatMap((verb) =>
        names.map((name) => {
          const item = named(`${verb} ${name}`, help[verb], Kind.EnumMember);
          if (/@[\d.]*$/.test(lines[line]!.slice(0, wanted.from))) item.insertText = ` ${verb} ${name}`;
          return item;
        }),
      );
    }
  }
}

/** As it is written after `=`. In the settings, quotes are not needed. */
const quoted = (name: string) => (/\s/.test(name) ? `"${name}"` : name);

/** The settings that are not written yet. */
function missing(lines: string[], help: Record<string, string>): vscode.CompletionItem[] {
  return settings
    // There can be many authors.
    .filter((name) => name === 'author' || name === 'affiliation' || !lines.some((line) => line.startsWith(`${name}:`)))
    .map((name) => {
      const item = new Item({ label: name, description: help[name]! }, Kind.Property);
      item.insertText = `${name}: `;
      if (valued.includes(name)) item.command = more;
      return item;
    });
}
