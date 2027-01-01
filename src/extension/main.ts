import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Cover, Frame, FromCommands, Picks, Plan, Themed } from '../commands/messages.ts';
import { animate, animateTogether, caretOf, changeAnimation, clipsOf, follow as followWords, group, moveAnimation, oneByOne, partsOf, placesToChoose, removeAnimations, removeObjects, toAll, ungroup, type Part } from '../core/animate.ts';
import { groupsIn, nameOf, objectsOf } from '../core/clicks.ts';
import {
  addCites, addCover, addRecurring, addSection, addSlide, changes, deleteSection, deleteSlide, dropTheme, duplicateSection, duplicateSlide, elementsOf, enterCell, extract, giveElements, insertObject, insertPictures, insertSlides, marksAt, mergeCell, moveSection,
  moveSlide, nextSplit, notesOf, removeRecurring, renameRecurring, renameTheme, renameTitle, restack, scale, setAttributes, setCell, setDrawn, setSetting, setShares, setTitle, setWithout, shiftItems, splitCell, toggleList, toggleMark, tokens,
  type, useTheme, writing, type Drop, type Place, type Result,
} from '../core/edit.ts';
import { plainTex, shortName } from '../core/bib.ts';
import { initialsOf } from '../core/cover.ts';
import { blocks, cellAt, clean, drawingOf, drawnAt, errors, everywhere, isEverywhere, isNumbered, isProjected, isRecurring, labsOf, logosOf, numberOf, parentOf, pathOf, recurringOf, sizes, slideAt, themeAbove, type Cell, type Deck, type DrawnName, type Group, type Issue, type Portrait, type Slide, type TablePart } from '../core/model.ts';
import { plain } from '../core/inline.ts';
import { page, signature } from '../core/page.ts';
import { item, linesOf, parse, picture } from '../core/parse.ts';
import { addAuthors, addLab, addLogos, changeAuthor, changeLab, cleanKey, listAuthors, moveAuthor, moveLogo, removeAuthor, removeDrawn, removeLab, setLogos } from '../core/people.ts';
import { render, renderNotes } from '../core/render.ts';
import { lengthOf, placing, properties, select, type Selected } from '../core/select.ts';
import { cellsOf, editTable, writeTable, type TableAction } from '../core/table.ts';
import { firstTheme, isThemeName, ownThemes, plainTheme, type LookName } from '../core/themes.ts';
import { explain, fill, languageFor, words, type Language } from '../i18n.ts';
import type { Can, FromPreview, Overlaps, Shown, Target } from '../preview/messages.ts';
import { CommandsView } from './commands.ts';
import { complete } from './complete.ts';
import { bring, bringFiles, followName, isMedia, portraitOf, readTalk, setPortrait, type Given } from './files.ts';
import { createDrawing, openDrawing } from './inkscape.ts';
import { Library } from './library.ts';
import type { FindMedia } from '../core/html.ts';
import { MediaFolder, relativeUrl } from './media.ts';
import { pasteMedia, type Copied } from './paste.ts';
import { PreviewPanel } from './preview.ts';
import { bringTheme, readThemes, samples, ThemeStore } from './themes.ts';
import { fileUrl } from './webview.ts';

const language = (): Language => languageFor(vscode.workspace.getConfiguration('tfiy').get('language', 'auto'), vscode.env.language);
/** By column, from 1. */
const groupNames = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
const isPresentation = (document: vscode.TextDocument) => document.languageId === 'tfiy' && document.uri.scheme === 'file';
const folderOf = (document: vscode.TextDocument): string => path.dirname(document.uri.fsPath);
const images = ['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'];
const videos = ['mp4', 'm4v', 'webm', 'mov', 'ogv'];

/** What is known of an open presentation. */
interface Opened {
  document: vscode.TextDocument;
  media: MediaFolder;
  watcher: vscode.FileSystemWatcher;
  /** Counts the readings. */
  version: number;
  lines: string[];
  deck: Deck;
  slides: string[];
  issues: Issue[];
  /** The text of what is on every slide. */
  behind: string;
  /** Slides that the preview found too full. */
  full: number[];
  /** Kept when its editor is hidden. */
  cursor: vscode.Selection;
  /** The other cursors: one on each of the other selected objects. */
  others: readonly vscode.Selection[];
  /** What is looked at in the selection, when it is not what comes first, and for which selection. */
  part?: { key: string; at: string };
  /** Index of the last slide shown. */
  place: number;
  timer: NodeJS.Timeout | undefined;
}

type Source = ReturnType<typeof readTalk>;

/** Starts everything. Returns the panel of commands. */
export function run(context: vscode.ExtensionContext): CommandsView {
  const opened = new Map<string, Opened>();
  const problems = vscode.languages.createDiagnosticCollection('tfiy');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  const library: Library = new Library(() => words(language()), (folder) => themes.of(folder));
  const themes = new ThemeStore(() => current?.media.folder ?? '');
  const commands = new CommandsView(context.extensionUri, (message) => inTurn(() => command(message)), sendLibrary);
  let panel: PreviewPanel | undefined;
  /** The last presentation used: the one in the preview and in the commands. */
  let current: Opened | undefined;
  /** A slide of another presentation, or a theme, shown in the preview for a moment. */
  let look: { source: Source; index: number } | 'theme' | undefined;
  /** What the preview sees around the selected object. */
  let overlaps: Overlaps = { forward: false, backward: false };
  /** The theme chosen in its panel. By default, the one of the presentation. */
  let theme: string | undefined;
  let themeLook: LookName = 'normal';
  /** Slides copied from the library. */
  let copied: Copied | undefined;
  /** Presentations whose preview was closed by hand: it does not come back by itself. */
  const closed = new Set<string>();

  /** One action after the other: each one starts from the text left by the previous one. */
  let queue = Promise.resolve();
  function inTurn(action: () => unknown): void {
    queue = queue.then(async () => {
      try {
        await action();
      } catch (error) {
        void vscode.window.showErrorMessage(fill(words(language()).error, error instanceof Error ? error.message : String(error)));
      }
    });
  }

  // ---------------------------------------------------------------- reading

  function open(document: vscode.TextDocument): Opened {
    const key = document.uri.toString();
    const known = opened.get(key);
    if (known) return known;
    const media = new MediaFolder(folderOf(document));
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(media.folder, '{media/**,*.theme,themes/*.theme,*.bib}'));
    const start = new vscode.Position(0, 0);
    const one: Opened = {
      document, media, watcher, version: 0, lines: [''], deck: parse(''), slides: [], issues: [], behind: '', full: [], cursor: new vscode.Selection(start, start), others: [], place: 0, timer: undefined,
    };
    const changed = ({ path: file }: vscode.Uri) => {
      if (file.endsWith('.theme')) return void (themeTimer ??= setTimeout(() => {
        themeTimer = undefined;
        // Not after our own changes.
        if (themes.isStale(media.folder)) rereadThemes();
      }, 200));
      media.forget();
      // The recurring elements may not look the same.
      one.behind = '?';
      schedule(one);
    };
    watcher.onDidCreate(changed);
    watcher.onDidChange(changed);
    watcher.onDidDelete(changed);
    opened.set(key, one);
    // Nobody watched them before.
    themes.forget(media.folder);
    read(one);
    return one;
  }

  function schedule(one: Opened): void {
    one.timer ??= setTimeout(() => read(one), 40);
  }

  function read(one: Opened): void {
    clearTimeout(one.timer);
    one.timer = undefined;
    one.version++;
    const { format } = one.deck;
    one.lines = linesOf(one.document.getText());
    one.deck = parse(one.document.getText(), themes.of(one.media.folder));
    const { slides, issues } = render(one.deck, one.media.finder(urls(one.media.folder)), one.media.bibliography());
    // The preview measures again those that changed.
    const full = new Set(one.deck.format === format ? one.full.map((index) => drawingOf(one.slides[index]!)) : []);
    one.full = slides.flatMap((html, k) => (full.size && full.has(drawingOf(html)) ? [k] : []));
    one.slides = slides;
    one.issues = [...one.deck.issues, ...issues];
    showProblems(one);
    const behind = [...one.deck.slides.filter(isRecurring).map(({ theme, line, end }) => [theme, ...one.lines.slice(line, end + 1)].join('\n')), ...numberingOf(one)].join('\n');
    if (one === current) {
      sendDeck();
      sendPlan();
      if (behind !== one.behind) sendThemes();
    }
    one.behind = behind;
    showStatus();
  }

  /** Addresses of the media of a folder, in our panels. */
  function urls(folder: string): (file: string) => string {
    const webview = panel?.webview ?? commands.webview;
    return webview ? (file) => fileUrl(webview, path.join(folder, file)) : relativeUrl;
  }

  function showProblems(one: Opened): void {
    const full = one.full.map((index): Issue => ({ code: 'overflow', line: one.deck.slides[index]?.line ?? 0 }));
    problems.set(
      one.document.uri,
      [...one.issues, ...full].map((issue) => {
        const line = one.document.lineAt(Math.min(issue.line, one.document.lineCount - 1));
        const at = issue.mark ? line.text.indexOf(issue.mark) : -1;
        const range =
          at < 0
            ? new vscode.Range(line.lineNumber, line.firstNonWhitespaceCharacterIndex, line.lineNumber, line.text.trimEnd().length)
            : new vscode.Range(line.lineNumber, at, line.lineNumber, at + issue.mark!.length);
        const severity = errors.has(issue.code) ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning;
        const problem = new vscode.Diagnostic(range, explain(issue, language()), severity);
        problem.source = 'TFIY';
        return problem;
      }),
    );
  }

  // ---------------------------------------------------------------- the selection, and the text

  const editorOf = (one: Opened) => vscode.window.visibleTextEditors.find((editor) => editor.document === one.document);
  function slideOf(one: Opened): number {
    const { deck, cursor: { active: { line } }, place } = one;
    // What the settings draw can be looked at on any slide that shows it.
    const shows = !drawnAt(deck, line) ? undefined : isEverywhere(deck, line) ? isNumbered : isCover;
    if (!shows || !deck.slides.some(shows)) return (one.place = slideAt(deck, line));
    if (!deck.slides[place] || !shows(deck.slides[place])) one.place = deck.slides.findIndex(shows);
    return one.place;
  }
  const isCover = (slide: Slide) => slide.attrs.kind === 'cover';
  /** Where something is added: on the slide shown, even when the cursor is in the settings. */
  const lineIn = (one: Opened) => (drawnAt(one.deck, one.cursor.active.line) ? one.deck.slides[slideOf(one)]?.line : undefined) ?? one.cursor.active.line;
  const selectedIn = (one: Opened): Selected => select(one.deck, one.lines, one.cursor.active.line, one.cursor.active.character);

  /** All the selected objects: the one with the cursor comes first. They are on the same slide. */
  function chosenIn(one: Opened): Selected[] {
    const first = selectedIn(one);
    if (!first.group) return [first];
    const all = [first, ...one.others.map(({ active }) => select(one.deck, one.lines, active.line, active.character))].filter((other) => other.group && other.index === first.index);
    const names = all.map((other) => JSON.stringify(targetOf(other)));
    return all.filter((_, k) => names.indexOf(names[k]!) === k);
  }
  const targetsIn = (one: Opened): Target[] => chosenIn(one).flatMap((selected) => targetOf(selected) ?? []);

  /** A selected object, as the preview knows it. */
  function targetOf({ kind, slide, group, part, rank, drawn }: Selected): Target | undefined {
    if (drawn) return { line: drawn.line ?? -1, setting: drawn.name };
    if (part) return { line: part.line, rank: rank! };
    if (group) return { line: group.line };
    return kind === 'title' ? { line: slide!.line } : undefined;
  }

  async function show(one: Opened, focus = false): Promise<vscode.TextEditor> {
    const editor = editorOf(one);
    if (editor && !focus) return editor;
    return vscode.window.showTextDocument(one.document, { viewColumn: editor?.viewColumn ?? vscode.ViewColumn.One, preserveFocus: !focus });
  }

  const placeOf = (one: Opened, { line, rank }: Target): [Place, Place] => caretOf(one.lines, one.deck, { line, ...(rank === undefined ? {} : { rank }) });

  /** What can be animated in the selection, and the part of it that is looked at. */
  function partsIn(one: Opened): { parts: Part[]; part: Part | undefined; at: string } {
    const chosen = chosenIn(one);
    const [{ part: picture, rank, slide }] = chosen as [Selected];
    const { start, end } = one.cursor;
    const layers = chosen.length === 1 && picture?.kind === 'pictures' ? layersOf(one, picture.pictures[rank!]!.src) : [];
    const parts = partsOf(one.lines, slide, chosen, [[start.line, start.character], [end.line, end.character]], layers);
    const at = JSON.stringify([targetsIn(one), start.line]);
    return { parts, at, part: (one.part?.at === at && parts.find(({ key }) => key === one.part!.key)) || parts[0] };
  }

  /** Puts a cursor at each of these places. */
  async function setCursors(one: Opened, places: [Place, Place][]): Promise<vscode.TextEditor> {
    const editor = await show(one);
    editor.selections = places.map(([start, end]) => new vscode.Selection(new vscode.Position(...start), new vscode.Position(...end)));
    keepCursors(one, editor.selections);
    return editor;
  }
  const keepCursors = (one: Opened, [first, ...others]: readonly vscode.Selection[]) => Object.assign(one, { cursor: first!, others });

  const putCursor = (one: Opened, place: [Place, Place], focus = false) => putCursors(one, [place], focus);
  async function putCursors(one: Opened, places: [Place, Place][], focus = false): Promise<void> {
    if (!places.length) return;
    const editor = await setCursors(one, places);
    editor.revealRange(editor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    sendSelection();
    // The keys only go to the text once it is ready.
    if (focus) await show(one, true);
  }

  /** Changes the text of the current presentation: one step to undo. */
  async function edit(run: (lines: string[], deck: Deck, selected: Selected, line: number) => Result | string[], focus = false): Promise<void> {
    const one = current;
    if (!one) return;
    if (one.timer) read(one);
    const result = run(one.lines, one.deck, selectedIn(one), lineIn(one));
    const { lines, select: chosen } = Array.isArray(result) ? { lines: result } : result;
    const news = changes(one.lines, lines);
    const editor = await show(one);
    if (news.length) {
      const done = await editor.edit((builder) => news.forEach(({ start, end, text }) => builder.replace(new vscode.Range(new vscode.Position(...start), new vscode.Position(...end)), text)));
      if (!done) return;
      keepCursors(one, editor.selections);
      read(one);
    }
    if (chosen) return putCursor(one, chosen, focus);
    if (news.length) sendSelection();
    if (focus) await show(one, true);
  }

  // ---------------------------------------------------------------- preview

  /** What the panels can read: the library, and the current presentation if it is elsewhere. */
  function folders(): string[] {
    const { root } = library;
    const here = current?.media.folder;
    return [...(root ? [root] : []), ...(here && !(root && (here + path.sep).startsWith(root + path.sep)) ? [here] : [])];
  }

  function sendDeck(): void {
    if (!panel) return;
    const say = words(language());
    const { previous, next, notes, animation, addNotes, overflow, hidden, empty, start, back, play, recurring, resize, kinds, keys, clicks } = say;
    const samples = { title: say.commands.titles, normal: say.commands.normals };
    const labels = { previous, next, notes, animation, addNotes, overflow, hidden, empty, start, back, play, recurring, resize, kinds, samples, keys, clicks };
    if (look) {
      const [drawn, from, format] = lookedAt(look);
      const shown = look === 'theme' ? undefined : look.source.deck.slides[look.index];
      const slides = drawn.map((html) => ({ html, notes: '', hide: false, recurring: false, objects: [], clips: shown ? clipsOf(shown) : [] }));
      return panel.send({ type: 'deck', version: 0, format, slides, current: 0, chosen: [], clips: [], kind: 'none', can: [], look: from, ...(look === 'theme' ? { sample: ownThemes.has(themeName()) ? {} : { changing: themeLook } } : {}), labels });
    }
    if (!current) return;
    const { deck, slides, version, media } = current;
    const find = media.finder(urls(media.folder));
    const bib = media.bibliography();
    panel.send({
      type: 'deck',
      version,
      format: deck.format,
      slides: slides.map((html, k) => {
        const slide = deck.slides[k]!;
        const behind = isRecurring(slide);
        const groups = groupsIn(slide);
        const objects = objectsOf(slide).map((one) => {
          const [name, { line, rank }] = [nameOf(one), one];
          return { line, ...(rank === undefined ? {} : { rank }), ...(name !== undefined && groups.get(name)!.length > 1 ? { group: name } : {}) };
        });
        return { html, notes: slide.notes.length ? renderNotes(slide, find, bib) : '', hide: !!slide.attrs.hide, recurring: behind, objects, clips: behind ? [] : clipsOf(slide) };
      }),
      ...shownIn(current),
      labels,
    });
  }

  /** The slide shown, what is selected, and what the keys can do to it. */
  function shownIn(one: Opened): Shown {
    const chosen = chosenIn(one);
    const [{ kind, slide, cell }] = chosen as [Selected];
    const { part } = partsIn(one);
    const own = chosen.map(properties).filter((all) => all !== undefined);
    const { clicks, kinds } = words(language());
    const here = one.deck.slides[slideOf(one)];
    // What is behind the slides is always placed by hand.
    const isFree = !!here && !isRecurring(here);
    const grouped = here && isFree ? own.filter(({ group }) => group !== undefined && groupsIn(here).get(group)!.length > 1) : [];
    const isWhole = grouped.length === own.length && new Set(grouped.map(({ group }) => group)).size === 1;
    const can: Can[] = [
      ...(own.length ? (['size', 'remove'] as const) : []),
      ...(own.length && chosen.some(isWritten) && kind !== 'hosts' && kind !== 'logos' ? (['color'] as const) : []),
      ...(isFree && own.some(({ at, w }) => at || w !== undefined) ? (['auto'] as const) : []),
      ...(isFree ? (['split'] as const) : []),
      ...(isFree && own.length > 1 && !isWhole ? (['group'] as const) : []),
      ...(grouped.length ? (['ungroup'] as const) : []),
    ];
    const inGroup = grouped.length && isWhole ? fill(clicks.group, grouped[0]!.group!) : '';
    const name = own.length > 1 ? inGroup || fill(clicks.objects, own.length) : inGroup && `${kinds[kind]} · ${inGroup}`;
    return {
      current: slideOf(one), kind, can, chosen: targetsIn(one), clips: part?.clips.map(({ which }) => which) ?? [],
      ...(name ? { name } : {}),
      ...(part?.on === 'item' ? { item: part.aims[0]!.line } : {}),
      ...(slide?.cell.split && cell ? { cell: pathOf(slide.cell, cell) ?? '' } : {}) };
  }

  /** The slide, or the two slides of a theme, where it comes from, and its format. */
  function lookedAt(what: NonNullable<typeof look>): [html: string[], from: string, format: Deck['format']] {
    const say = words(language());
    if (what === 'theme') {
      const name = themeName();
      const { title, normal } = sampleOf(name);
      return [[title, normal], fill(say.theme, say.commands.themeNames[name] ?? name), current?.deck.format ?? '16:9'];
    }
    const { talk, deck, media } = what.source;
    const html = render(deck, media.finder(urls(media.folder)), media.bibliography()).slides[what.index]!;
    return [[html], `${fill(say.from, talk.name)} · ${say.slide} ${numberOf(deck, what.index)} · ${say.readOnly}`, deck.format];
  }

  /** Escape goes from the text to the slide, when there is one to go to. */
  const hasPreview = (yes: boolean) => void vscode.commands.executeCommand('setContext', 'tfiy.hasPreview', yes);

  function openPanel(): void {
    if (panel) return;
    hasPreview(true);
    panel = new PreviewPanel(context.extensionUri, folders(), words(language()).preview, (message) => inTurn(() => receive(message)), () => {
      if (current) closed.add(current.document.uri.toString());
      panel = undefined;
      overlaps = { forward: false, backward: false };
      hasPreview(false);
      sendCommandsSelection();
    });
  }

  /** Makes this presentation the current one. */
  function use(document: vscode.TextDocument): void {
    const one = open(document);
    if (one === current) return;
    current = one;
    look = undefined;
    theme = undefined;
    panel?.allow(folders());
    commands.allow(folders());
    read(one);
    sendLibrary();
    sendThemes();
  }

  async function receive(message: FromPreview): Promise<void> {
    if (message.type === 'ready') return sendDeck();
    if (message.type === 'back') return stopLooking();
    if (message.type === 'sample') return command({ type: 'themeLook', look: message.look });
    if (!current || look) return;
    const one = current;
    switch (message.type) {
      case 'full': {
        if (message.version !== one.version || message.slides.join() === one.full.join()) return;
        one.full = message.slides;
        return showProblems(one);
      }
      case 'slide': {
        const line = one.deck.slides[message.index]?.line;
        return line === undefined ? undefined : putCursor(one, [[line, 0], [line, 0]]);
      }
      case 'do':
        return command(message.what);
      case 'scale':
        return edit((lines) => {
          const chosen = chosenIn(one);
          return toAll(lines, chosen, (now, selected) => scale(now, selected, message.by, message.drawn[chosen.indexOf(selected)] ?? undefined));
        });
      case 'remove': {
        const chosen = chosenIn(one);
        const [{ slide, drawn }] = chosen as [Selected];
        if (drawn) return edit(removeDrawn);
        if (!slide) return;
        if (!isRecurring(slide)) return edit((lines, deck) => removeObjects(lines, deck, slideOf(one), targetsIn(one)));
        const names = recurringOf(one.deck).filter(({ group }) => chosen.some((selected) => selected.group === group)).map(({ name }) => name);
        const { themes } = one.deck;
        return edit((lines) => names.reduce((result: Result, name) => removeRecurring(result.lines, parse(result.lines.join('\n'), themes), slide.theme, name), { lines }));
      }
      case 'choose':
        one.part = undefined;
        return putCursors(one, message.targets.map((target) => placeOf(one, target)));
      case 'clip': {
        const slide = one.deck.slides[slideOf(one)];
        if (!slide) return;
        await putCursors(one, placesToChoose(one.lines, slide, message.which));
        const { parts, at } = partsIn(one);
        const found = parts.find(({ clips }) => clips.some(({ which }) => which === message.which));
        if (!found) return;
        one.part = { key: found.key, at };
        return sendSelection();
      }
      case 'write': {
        const { active, isEmpty } = one.cursor;
        if (active.character || !isEmpty) return void (await show(one, true));
        const place = writing(one.lines, selectedIn(one), active.line);
        return putCursor(one, [place, place], true);
      }
      case 'undo':
      case 'redo': {
        // Only a text with the focus can do it. In one go, so that no key is typed there meanwhile.
        const [from, to] = [groupNames[editorOf(one)?.viewColumn ?? 0], groupNames[panel?.column ?? 0]];
        const focus = (name: string) => `workbench.action.focus${name}EditorGroup`;
        if (from && to && from !== to) return void (await vscode.commands.executeCommand('runCommands', { commands: [focus(from), message.type, focus(to)] }));
        await show(one, true);
        await vscode.commands.executeCommand(message.type);
        return panel?.reveal(true);
      }
      case 'save':
        return void (await one.document.save());
      case 'pick': {
        // What the settings draw without a word: from now on, it is written.
        if (message.setting && message.line < 0) return edit((lines) => setDrawn(lines, message.setting!, {}), message.edit);
        one.part = undefined;
        const line = Math.min(message.line + message.below, one.lines.length - 1);
        const word = message.word && wordIn(one.lines[line]!, ...message.word);
        if (word) return putCursor(one, [[line, word[0]], [line, word[1]]], true);
        const character = message.rank === undefined ? 0 : startOf(one.lines[line]!, message.rank);
        return putCursor(one, [[line, character], [line, character]], message.edit);
      }
      case 'notes':
        return edit((lines, deck) => notesOf(lines, deck.slides[slideOf(one)]!), true);
      case 'cell':
        return enter(message.path, message.edit);
      case 'shares': {
        const slide = one.deck.slides[slideOf(one)];
        const cell = slide && cellAt(slide.cell, message.path);
        if (message.version === one.version && cell) await edit((lines) => setShares(lines, { kind: 'none', index: 0, slide }, cell, message.shares));
        if (one.version === message.version) sendDeck();
        return;
      }
      case 'drop': {
        const files = [...message.uris.map((uri) => vscode.Uri.parse(uri).fsPath), ...message.files].filter((file) => isMedia(typeof file === 'string' ? file : file.name));
        const { setting, line: on } = message.target ?? {};
        // On an author: a photo. On the logos: other ones.
        const author = one.deck.people.find(({ line }) => setting === 'authors' && line === on);
        if (author && files.length === 1) return portrait('authors', plain(author.name), files[0]);
        const isLogo = setting === 'logos' || setting === 'hosts';
        const names = await bringFiles(files, one.media, isLogo ? 'media/logos' : 'media');
        if (isLogo) return edit((lines, deck) => addLogos(lines, deck, names));
        if (!names.length) return;
        return edit((lines, deck) => {
          const line = (setting ? undefined : on) ?? deck.slides[slideOf(one)]?.line ?? 0;
          return insertPictures(lines, deck, line, startOf(lines[line]!, message.target?.rank ?? 0), names);
        });
      }
      case 'overlaps': {
        const { forward, backward } = message;
        overlaps = { forward, backward };
        return sendCommandsSelection();
      }
      case 'stack':
        return message.version === one.version ? edit((lines, deck) => restack(lines, deck, message.levels)) : undefined;
      case 'place': {
        const { target, at, length, size, version } = message;
        if (version !== one.version) return sendDeck();
        const written = { ...(at ? { at: tokens.at(...at) } : {}), ...(size === undefined ? {} : { size: size === 1 ? undefined : tokens.size(size) }) };
        const { setting } = target;
        if (setting) await edit((lines) => setDrawn(lines, setting, { ...written, ...(length === undefined ? {} : { w: tokens.w(length) }) }));
        else {
          // What moved becomes the selection.
          const { group, part, rank } = selectedIn(one);
          if (one.others.length || !(target.rank === undefined ? group?.line === target.line : part?.line === target.line && rank === target.rank)) await setCursors(one, [placeOf(one, target)]);
          await edit((lines, _, selected) => setAttributes(lines, selected, { ...written, ...(length === undefined ? {} : { [lengthOf(selected)]: tokens[lengthOf(selected)](length) }) }));
        }
        // Nothing changed: the preview puts the object back.
        if (one.version === version) sendDeck();
        return;
      }
      case 'places': {
        const { moves, version } = message;
        if (version !== one.version) return sendDeck();
        const places = moves.map(({ target }) => placeOf(one, target));
        const now = targetsIn(one);
        if (now.length !== moves.length || !moves.every(({ target }) => now.some(({ line, rank }) => line === target.line && rank === target.rank))) await setCursors(one, places);
        await edit((lines, deck) => {
          const all = places.map(([[line, character]]) => select(deck, lines, line, character));
          return toAll(lines, all, (text, selected) => {
            const { at, length } = moves[all.indexOf(selected)]!;
            return setAttributes(text, selected, { at: tokens.at(...at), ...(length === undefined ? {} : { [lengthOf(selected)]: tokens[lengthOf(selected)](length) }) });
          });
        });
        if (one.version === version) sendDeck();
        return;
      }
    }
  }

  function stopLooking(): void {
    if (!look) return;
    look = undefined;
    if (current) sendDeck();
    else panel?.close();
  }

  /** Puts the cursor in a container of the slide shown. */
  async function enter(path: string, focus = false): Promise<void> {
    const slide = current?.deck.slides[slideOf(current)];
    const cell = slide && cellAt(slide.cell, path);
    if (cell) await edit((lines) => enterCell(lines, slide, cell), focus);
  }

  /** Opens the preview next to a presentation, unless it was closed by hand. */
  function follow(editor: vscode.TextEditor | undefined): void {
    if (editor && editor.viewColumn !== undefined && isPresentation(editor.document)) {
      keepCursors(open(editor.document), editor.selections);
      use(editor.document);
      if (!panel && !closed.has(editor.document.uri.toString())) startPreview();
    }
    showStatus();
  }

  function startPreview(): void {
    openPanel();
    if (current) read(current);
  }

  /** Shows the preview of the active presentation. With `focus`, the keys go to the slide. */
  function preview(focus = false): void {
    const document = vscode.window.activeTextEditor?.document;
    if (!document || document.languageId !== 'tfiy') return;
    if (!isPresentation(document)) return void vscode.window.showInformationMessage(words(language()).noFolder);
    closed.delete(document.uri.toString());
    use(document);
    if (!panel) startPreview();
    panel?.reveal(focus);
  }

  function showStatus(): void {
    const editor = vscode.window.activeTextEditor;
    const one = editor && opened.get(editor.document.uri.toString());
    if (!one?.deck.slides.length) return status.hide();
    const say = words(language());
    const index = slideOf(one);
    status.text = isRecurring(one.deck.slides[index]!) ? say.recurring : `${say.slide} ${numberOf(one.deck, index)} / ${numberOf(one.deck, one.deck.slides.length)}`;
    status.show();
  }

  // ---------------------------------------------------------------- commands: what they show

  /** Drawings already sent to the commands. */
  let known = new Map<string, number>();
  let count = 0;
  let unfolded: Source | undefined;

  /** The slides as the commands list them. Only new drawings are sent. */
  function planOf(...decks: [Deck, string[]][]): Plan[] {
    const used = new Map<string, number>();
    const plans = decks.map(([deck, slides]): Plan => {
      const drawings: Record<number, string> = {};
      const list = slides.map((html, k) => {
        const slide = deck.slides[k]!;
        const drawing = drawingOf(html);
        let key = used.get(drawing) ?? known.get(drawing);
        if (key === undefined) drawings[(key = ++count)] = drawing;
        used.set(drawing, key);
        return { title: plain(slide.title), html: key, hide: !!slide.attrs.hide, number: isRecurring(slide) ? 0 : numberOf(deck, k) };
      });
      return { format: deck.format, sections: deck.sections.map(({ title, first, attrs }) => ({ title: plain(title), first, ...(attrs.theme ? { theme: attrs.theme } : {}) })), slides: list, drawings };
    });
    known = used;
    return plans;
  }

  function sendPlan(): void {
    if (!commands.webview) return;
    const decks: [Deck, string[]][] = [];
    if (current) decks.push([current.deck, current.slides]);
    if (unfolded) decks.push([unfolded.deck, render(unfolded.deck, unfolded.media.finder(urls(unfolded.media.folder)), unfolded.media.bibliography()).slides]);
    const plans = planOf(...decks);
    const plan = current && plans.shift();
    const deck = current?.deck;
    commands.send({
      type: 'deck',
      id: current?.document.uri.fsPath,
      ...(plan ? { plan } : {}),
      settings: deck?.settings ?? {},
      title: plain(deck?.title ?? ''),
      theme: deck?.theme ?? '',
      themes: [...(deck?.themes.keys() ?? [])],
      recurring: deck ? recurringOf(deck).map(({ name, group, slide }) => ({ name, theme: slide.theme, kind: select(deck, current!.lines, group.line).kind, drawing: !!drawingIn(group) })) : [],
      cover: coverOf(current),
    });
    if (unfolded) commands.send({ type: 'talk', id: unfolded.talk.file, plan: plans[0]! });
    sendCommandsSelection();
  }

  /** The authors and the logos, with their pictures. */
  function coverOf(one: Opened | undefined): Cover {
    const deck = one?.deck ?? parse('');
    const find: FindMedia = one?.media.finder(urls(one.media.folder)) ?? (() => ({ issue: 'file-missing' }));
    const names = [...everywhere, ...blocks];
    const picture = (name: string, portrait?: Portrait) => {
      const { url } = find(name, portrait);
      return url === undefined ? {} : { url };
    };
    // Those that only the authors name are in the list too.
    const places = [...deck.labs, ...labsOf(deck).filter((lab) => !deck.labs.some(({ key }) => key === lab.key))];
    return {
      drawn: Object.fromEntries(names.map((name) => [name, deck[name]])) as Cover['drawn'],
      people: deck.people.map(({ name, labs, speaker }) => ({ name, labs, speaker, initials: initialsOf(name), ...picture(plain(name), 'authors') })),
      places: places.map(({ key, name }) => ({ key, name, ...picture(key, 'logos') })),
      logos: logosOf(deck).map((name) => ({ name, ...picture(name) })),
      exists: deck.slides.some(isCover),
    };
  }

  function sendWords(): void {
    const { commands: texts, kinds, help, sample } = words(language());
    commands.send({ type: 'words', words: texts, kinds, numberings: help.numbers, talk: sample.talk });
  }

  function sendSelection(): void {
    if (!current) return;
    if (look) stopLooking();
    else panel?.send({ type: 'current', ...shownIn(current) });
    sendCommandsSelection();
    showStatus();
  }

  function sendCommandsSelection(): void {
    if (!current) return;
    const selected = selectedIn(current);
    const { active, start, end } = current.cursor;
    const slide = selected.slide ?? current.deck.slides[slideOf(current)];
    const { deck } = current;
    const themed: Themed = { own: slide?.attrs.theme, inherited: slide ? themeAbove(deck, slide) : deck.theme };
    const { section } = selected;
    const table = tableOf(selected);
    const levels = slide && !table ? levelsAt(current) : undefined;
    // In a table and in a list, Tab is for us.
    void vscode.commands.executeCommand('setContext', 'tfiy.inTable', !!table || !!levels);
    const root = slide?.cell;
    const cell = (selected.slide && selected.cell) ?? root;
    const names = [...new Set(recurringOf(deck, slide?.theme).map((one) => one.name))];
    const { without = [] } = slide?.attrs ?? {};
    const { parts, part } = partsIn(current);
    const { can, name, chosen } = shownIn(current);
    commands.send({
      type: 'selection',
      current: slideOf(current),
      kind: selected.kind,
      properties: properties(selected),
      several: chosen.length > 1,
      ...(name ? { name } : {}),
      can,
      parts,
      ...(part ? { part: part.key } : {}),
      clips: slide && parts.length ? clipsOf(slide) : [],
      overlaps,
      marks: start.line === end.line ? marksAt(current.lines[active.line] ?? '', start.character, end.character) : [],
      ...(levels ? { levels } : {}),
      text: ['title', 'text', 'list', 'notes'].includes(selected.kind) || (selected.kind === 'none' && !!selected.slide),
      theme: themed,
      ...(slide?.attrs.bg ? { background: slide.attrs.bg } : {}),
      notitle: !!slide?.attrs.notitle,
      slideKind: slide?.attrs.kind ?? 'normal',
      ...(table ? { align: table.align[cellsOf(current.lines[active.line]!).filter((cell) => cell.from <= active.character).length - 1] ?? '' } : {}),
      drawing: selected.part?.kind === 'pictures' && /\.svg$/i.test(selected.part.pictures[selected.rank!]!.src),
      ...(section ? { section: { index: deck.sections.indexOf(section), own: section.attrs.theme, inherited: deck.theme } } : {}),
      frame: root ? frameOf(root) : { share: 1, cells: [] },
      cell: (root && cell && pathOf(root, cell)) ?? '',
      placing: slide && cell ? placing(deck, slide, cell) : { own: {}, used: { vertical: 'top', horizontal: 'left', spacing: 0, margin: [0, 0] } },
      next: slide && cell ? nextSplit(slide, cell) : 'across',
      shown: without === true ? [] : names.filter((name) => !without.includes(name)),
      ...(slide && isRecurring(slide) && selected.group ? { element: { theme: slide.theme, name: recurringOf(deck).find(({ group }) => group === selected.group)!.name } } : {}),
      ...(selected.author ? { author: deck.people.indexOf(selected.author) } : {}),
    });
  }

  /** The first SVG of a group: it can be drawn. */
  const drawingIn = (group: Group): string | undefined => group.parts.flatMap((part) => (part.kind === 'pictures' ? part.pictures : [])).find(({ src }) => /\.svg$/i.test(src))?.src;

  const frameOf = ({ split, share, fit, cells }: Cell): Frame => ({ ...(split ? { split } : {}), share, ...(fit ? { fit } : {}), cells: cells.map(frameOf) });

  /** The table with the cursor. */
  const tableOf = ({ group }: Selected): TablePart | undefined => group?.parts.find((part) => part.kind === 'table' && current!.cursor.active.line >= part.line && current!.cursor.active.line <= part.end) as TablePart | undefined;

  /** With the cursor in a list, of a slide or of the notes: can its items go one level deeper, or back? */
  function levelsAt({ lines, cursor: { start, end } }: Opened): { deeper: boolean; back: boolean } | undefined {
    const first = lines.slice(0, start.line + 1).findLastIndex((line) => !/^\s+\S/.test(line) || item.test(line));
    if (!item.test(`${lines[first] ?? ''} `)) return undefined;
    const [deeper, back] = [true, false].map((way) => shiftItems(lines, start.line, end.line, way).some((line, k) => line !== lines[k]));
    return { deeper: deeper!, back: back! };
  }

  const isInTable = (): boolean => !!current && !!tableOf(select(current.deck, current.lines, current.cursor.active.line, current.cursor.active.character));
  const shift = (deeper: boolean) => edit((lines) => shiftItems(lines, current!.cursor.start.line, current!.cursor.end.line, deeper), true);

  /** A name with a comma could not be written. */
  const layersOf = (one: Opened, src: string) => (/\.svg$/i.test(src) ? one.media.layers(src).proposed.filter((name) => !name.includes(',')) : []);

  function sendLibrary(): void {
    library.refresh();
    if (unfolded && !library.find(unfolded.talk.file)) unfolded = undefined;
    commands.send({ type: 'library', folder: library.root && library.place, talks: library.items() });
  }

  const say = (text: string) => commands.send({ type: 'say', text });

  /** The theme shown in its panel. */
  function themeName(): string {
    const all = themes.of();
    return [theme, current?.deck.theme].find((one) => one !== undefined && all.has(one)) ?? firstTheme;
  }

  /** The settings that are drawn on every slide. */
  function numberingOf({ deck, lines }: Opened): string[] {
    return [deck.numbers, deck.progress].flatMap(({ line }) => (line === undefined ? [] : [lines[line]!]));
  }

  /** What a theme looks like in this presentation. */
  function sampleOf(name: string): Record<LookName, string> {
    const { sample } = words(language());
    const value = themes.of().get(name) ?? plainTheme;
    return current ? samples(value, sample, elementsOf(current.lines, current.deck, name), numberingOf(current), current.media.finder(urls(current.media.folder))) : samples(value, sample);
  }

  function sendThemes(): void {
    if (!commands.webview) return;
    const chosen = themeName();
    const all = themes.of();
    const list = [...all.keys()].map((name) => ({ name, own: ownThemes.has(name), ...sampleOf(name) }));
    commands.send({ type: 'themes', themes: list, chosen, look: themeLook, values: all.get(chosen)!, undo: themes.canUndo(chosen) });
  }

  let themeTimer: NodeJS.Timeout | undefined;
  /** The themes are not the same any more. */
  function rereadThemes(): void {
    themeTimer = undefined;
    themes.forget();
    opened.forEach(read);
    sendThemes();
    if (look && !current) sendDeck();
  }

  function showTheme(): void {
    look = 'theme';
    openPanel();
    sendDeck();
  }

  // ---------------------------------------------------------------- commands: the themes

  async function changeThemes({ name, action }: Extract<FromCommands, { type: 'themes' }>): Promise<void> {
    const say = words(language());
    if (action === 'use') {
      if (!current) return;
      if (look === 'theme') look = undefined;
      await edit((lines) => useTheme(lines, current!.deck, name));
      return sendThemes();
    }
    if (action === 'undo') themes.undo(name);
    if (action === 'duplicate' && current) {
      const chosen = await askTheme(themes.freeName(fill(say.copyName, say.commands.themeNames[name] ?? name)));
      if (!chosen) return;
      themes.write(chosen, themes.of().get(name) ?? plainTheme);
      theme = chosen;
      await give(chosen, elementsOf(current.lines, current.deck, name));
    }
    if (action === 'import' && !(await importTheme())) return;
    if (action === 'rename') {
      const chosen = await askTheme(name);
      if (!chosen || chosen === name) return;
      themes.rename(name, chosen);
      theme = chosen;
      await edit((lines, deck) => renameTheme(lines, deck, name, chosen));
    }
    if (action === 'remove') {
      if ((await vscode.window.showWarningMessage(fill(say.trashTheme, name), { modal: true }, say.trashYes)) !== say.trashYes) return;
      const before = themes.of();
      await vscode.workspace.fs.delete(vscode.Uri.file(themes.fileOf(name)), { useTrash: true });
      theme = undefined;
      await edit((lines) => dropTheme(lines, parse(lines.join('\n'), before), name));
    }
    if (action === 'choose') theme = name;
    if (action !== 'undo') look = 'theme';
    if (look === 'theme') openPanel();
    rereadThemes();
  }

  /** Gives a theme its recurring elements. */
  async function give(name: string, elements: string[]): Promise<void> {
    if (elements.length) await edit((lines, deck) => giveElements(lines, deck, name, elements));
  }

  /** Copies a theme of another presentation. Returns false if none was chosen. */
  async function importTheme(): Promise<boolean> {
    if (!current) return false;
    const say = words(language());
    const here = current.media.folder;
    const others = library.talks.filter(({ folder }, k, all) => folder !== here && all.findIndex((one) => one.folder === folder) === k);
    const found = others.flatMap((talk) => [...readThemes(talk.folder).keys()].map((name) => ({ label: name, description: talk.name, talk })));
    if (!found.length) {
      void vscode.window.showInformationMessage(say.noOtherTheme);
      return false;
    }
    const chosen = await vscode.window.showQuickPick(found, { title: say.chooseTheme, matchOnDescription: true });
    const source = chosen && sourceOf(chosen.talk.file);
    if (!source) return false;
    const { name, copied: isNew } = bringTheme(chosen.label, source.media.folder, here);
    themes.forget();
    theme = name;
    if (isNew) await give(name, (await bring(elementsOf(source.lines, source.deck, chosen.label), source.media, current.media)).lines);
    return true;
  }

  /** A name for a theme, that no other one has. */
  async function askTheme(value: string): Promise<string | undefined> {
    const say = words(language());
    const problem = (text: string) => (!isThemeName(text) ? say.badTheme : text !== value && themes.isTaken(text) ? say.takenName : undefined);
    return (await vscode.window.showInputBox({ title: say.newName, value, validateInput: (text) => problem(text.trim()) }))?.trim();
  }

  // ---------------------------------------------------------------- commands: what they do

  /** A presentation of the library, as it is in its editor if it is open. */
  function sourceOf(id: string): Source | undefined {
    const talk = library.find(id);
    if (talk) themes.forget(talk.folder);
    const document = vscode.workspace.textDocuments.find((one) => one.uri.fsPath === id);
    return talk && readTalk(talk, document?.getText(), themes.of(talk.folder));
  }

  /** `2 slides`, `1 section + 1 slide`. */
  function amount({ sections, slides }: Pick<Picks, 'sections' | 'slides'>): string {
    const { oneSection, sections: many, oneSlide, slides: all } = words(language()).commands;
    const parts = [sections.length && fill(sections.length > 1 ? many : oneSection, sections.length), slides.length && fill(slides.length > 1 ? all : oneSlide, slides.length)];
    return parts.filter(Boolean).join(' + ');
  }

  async function bringSlides(picks: Picks, drop?: Drop): Promise<void> {
    const source = sourceOf(picks.id);
    if (!source || !current) return;
    const block = extract(source.lines, source.deck, picks.sections, picks.slides);
    if (!block.length) return;
    const { lines: ready, copied: files, themes: news } = await bring(block, source.media, current.media);
    // The recurring elements of a theme come with it.
    const elements = await Promise.all(news.map(async ([old, name]) => [name, (await bring(elementsOf(source.lines, source.deck, old), source.media, current!.media)).lines] as const));
    themes.forget();
    look = undefined;
    await edit((before, deck, _, line) => {
      const { lines: added, select: chosen } = insertSlides(before, deck, line, ready, drop);
      const lines = elements.reduce((all, [name, own]) => giveElements(all, parse(all.join('\n'), deck.themes), name, own), added);
      const down = lines.length - added.length;
      return { lines, ...(chosen ? { select: chosen.map(([line, character]): Place => [line + down, character]) as [Place, Place] } : {}) };
    });
    if (news.length) rereadThemes();
    const { added, oneFile, files: many } = words(language()).commands;
    say(fill(added, amount(picks)) + (files ? ` · ${fill(files > 1 ? many : oneFile, files)}` : ''));
  }

  async function command(message: FromCommands): Promise<void> {
    const { sample } = words(language());
    switch (message.type) {
      case 'ready': {
        known.clear();
        sendWords();
        sendLibrary();
        sendThemes();
        // The addresses of the media depend on a panel: this may be the first one.
        return current && !panel ? read(current) : sendPlan();
      }
      case 'text':
        return void (current && (await show(current, true)));
      case 'folder':
        return library.choose(current?.media.folder);
      case 'tab':
        if (message.themes) return showTheme();
        return look === 'theme' ? stopLooking() : undefined;
      case 'themes':
        return changeThemes(message);
      case 'themeLook':
        themeLook = message.look;
        sendThemes();
        return showTheme();
      case 'themeValue': {
        const name = themeName();
        themes.set(name, themeLook, message.key, message.value);
        // The slide shown is a better example, if it has this theme.
        const slide = current?.deck.slides[slideOf(current)];
        if (look === undefined && slide?.theme !== name) return showTheme();
        sendThemes();
        if (look) sendDeck();
        // A color goes through many others: the slides follow a little later.
        clearTimeout(themeTimer);
        themeTimer = setTimeout(rereadThemes, 200);
        return;
      }
      case 'create':
        await library.create(message.name, message.like);
        return sendLibrary();
      case 'talk': {
        const talk = library.find(message.id);
        if (message.action === 'unfold') {
          unfolded = talk && unfolded?.talk.file !== talk.file ? sourceOf(message.id) : undefined;
          stopLooking();
          return sendPlan();
        }
        if (!talk) return;
        if (message.action === 'open') return library.open(talk.file);
        if (message.action === 'show') return void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(talk.file));
        await library[message.action](talk);
        return sendLibrary();
      }
      case 'look': {
        const source = message.index === undefined ? undefined : sourceOf(message.id);
        if (!source?.deck.slides[message.index!]) return stopLooking();
        look = { source, index: message.index! };
        openPanel();
        return sendDeck();
      }
      case 'bring':
        return bringSlides(message, message.drop);
      case 'copy': {
        const source = sourceOf(message.id);
        if (!source) return;
        const text = extract(source.lines, source.deck, message.sections, message.slides).join('\n') + '\n';
        copied = { text, folder: source.media.folder };
        await vscode.env.clipboard.writeText(text);
        return say(fill(words(language()).commands.copied, amount(message)));
      }
    }

    if (!current) return;
    if (current.timer) read(current);
    const { deck } = current;
    const slide = 'index' in message ? deck.slides[message.index] : deck.slides[slideOf(current)];
    switch (message.type) {
      case 'addRecurring':
        return addElement(message.what);
      case 'recurring':
        return changeElement(message.name, message.action);
      case 'draw': {
        const { part, rank } = selectedIn(current);
        return part?.kind === 'pictures' ? draw(part.pictures[rank!]!.src) : undefined;
      }
      case 'authors':
        return changeAuthors(message);
      case 'places':
        return changePlaces(message);
      case 'logos': {
        if (message.action === 'move') return edit((lines, now) => moveLogo(lines, now, message.at, message.to));
        if (message.action === 'remove') return edit((lines, now) => setLogos(lines, logosOf(now).toSpliced(message.at, 1)));
        const names = await chooseMedia(words(language()).chooseLogos, images, true, 'media/logos');
        return edit((lines, now) => addLogos(lines, now, names));
      }
      case 'addCover':
        return edit((lines, now) => addCover(lines, now, now.title || sample.talk));
      case 'setting': {
        const { name, value } = message;
        if (name === 'theme') return edit((lines, now) => useTheme(lines, now, value));
        // Its attributes stay.
        if (name === 'event' || name === 'authors') return edit((lines) => setDrawn(lines, name, { value: value.trim() }).lines);
        return edit((lines) => setSetting(lines, name, value.trim()));
      }
      case 'number': {
        const { line } = current.deck.slides[slideOf(current)] ?? {};
        const isChosen = !look && selectedIn(current).kind === 'number';
        return isChosen && line !== undefined ? putCursor(current, [[line, 0], [line, 0]]) : edit((lines) => setDrawn(lines, 'numbers', {}));
      }
      case 'drawn': {
        const { name, key, value } = message;
        if (key === 'at') return placeDrawn(name, !!value);
        const isAlone = key === 'square' || key === 'together';
        return edit((lines) => setDrawn(lines, name, { [key]: value && (key === 'value' ? value : key === 'size' ? tokens.size(Number(value)) : isAlone ? key : `${key}=${value}`) }));
      }
      case 'go':
      case 'goSection': {
        const line = (message.type === 'go' ? slide : deck.sections[message.index])?.line;
        return line === undefined ? undefined : putCursor(current, [[line, 0], [line, 0]]);
      }
      case 'addSection':
        return edit((lines, now, _, line) => addSection(lines, now, line, sample.section), true);
      case 'addSlide':
        return edit((lines, now, _, line) => addSlide(lines, now, line, sample.slide), true);
      case 'moveSlide':
        return slide && edit((lines, now) => moveSlide(lines, now, message.index, message.drop));
      case 'section':
        return edit((lines, now) => {
          if (message.action === 'rename') return renameTitle(lines, now.sections[message.index]!.line);
          if (message.action === 'duplicate') return duplicateSection(lines, now, message.index);
          return deleteSection(lines, now, message.index, message.action === 'remove');
        }, message.action === 'rename');
      case 'moveSection':
        return edit((lines, now) => moveSection(lines, now, message.index, message.after));
    }

    if (!slide) return;
    /** On the slide shown, when the cursor is outside of the slides. */
    const within = (selected: Selected): Selected => (selected.slide ? selected : { kind: 'none', index: slideOf(current!), slide });
    const attributes = (tokens: Parameters<typeof setAttributes>[2], which: (selected: Selected) => boolean = () => true) =>
      edit((lines) => toAll(lines, chosenIn(current!).filter(which), (now, selected) => setAttributes(now, selected, tokens)));
    const { part, at } = partsIn(current);
    const index = slideOf(current);
    /** What is on the clicks. The words selected in the text stay selected, and the same part is looked at, even when its line has moved. */
    const animations = async (run: (lines: string[], deck: Deck) => string[], key = part?.key) => {
      await edit((lines, now) => {
        const after = run(lines, now);
        const [aim] = part?.aims ?? [];
        const words = aim?.on === 'words' && !current!.cursor.isEmpty ? followWords(lines[aim.line]!, after[aim.line] ?? '', aim.from, aim.to) : undefined;
        return { lines: after, ...(words ? { select: words.map((character): Place => [aim!.line, character]) as [Place, Place] } : {}) };
      });
      if (!current) return;
      current.part = key === undefined ? undefined : { key, at: partsIn(current).at };
      sendSelection();
    };
    switch (message.type) {
      case 'slide':
        return edit((lines) => {
          if (message.action === 'duplicate') return duplicateSlide(lines, slide);
          if (message.action === 'remove') return deleteSlide(lines, slide);
          if (message.action === 'rename') return renameTitle(lines, slide.line);
          return setTitle(lines, slide, 'hide', slide.attrs.hide ? undefined : 'hide');
        }, message.action === 'rename');
      case 'theme': {
        const { of, section: index, value } = message;
        // The slides show it better than the example.
        if (look === 'theme') look = undefined;
        return edit((lines, now, { section }) => setTitle(lines, (of === 'section' && (index === undefined ? section : now.sections[index])) || slide, 'theme', value && tokens.theme(value)));
      }
      case 'insertTable': {
        const names = Array.from({ length: message.columns }, (_, k) => String.fromCharCode(65 + k));
        const block = writeTable([names, ...Array.from({ length: message.rows - 1 }, () => names.map(() => ''))].map((cells) => ({ cells })), true, []);
        return edit((lines, _, selected, line) => {
          const added = insertObject(lines, within(selected), line, block);
          return { lines: added.lines, select: [[added.line, 2], [added.line, 3]] };
        }, true);
      }
      case 'table':
        return changeTable(message.action);
      case 'cite': {
        const keys = await chooseWorks();
        if (!keys.length) return;
        if (message.where === 'slide') return edit((lines, now) => addCites(lines, now.slides[slideOf(current!)]!, keys));
        const { active } = current.cursor;
        return edit((lines) => type(lines, [active.line, active.character], `[${keys.map((key) => `@${key}`).join('; ')}]`), true);
      }
      case 'slideKind':
        return edit((lines) => setTitle(lines, slide, 'kind', message.kind === 'normal' ? undefined : message.kind));
      case 'notes':
        return edit((lines) => notesOf(lines, slide), true);
      case 'background':
        return edit((lines) => setTitle(lines, slide, 'bg', message.value && tokens.bg(message.value)));
      case 'backgroundFile': {
        const [name] = await chooseMedia(words(language()).chooseBackground, [...images, ...videos], false);
        if (!name) return;
        return edit((lines, now) => setTitle(lines, now.slides[slideOf(current!)]!, 'bg', tokens.bg(name)));
      }
      case 'showTitle':
        return edit((lines) => setTitle(lines, slide, 'notitle', message.show ? undefined : 'notitle'));
      case 'video':
        return attributes({ [message.key]: message.value && tokens.video(message.key, message.value) });
      case 'starts': {
        const [target] = targetsIn(current);
        if (!target) return;
        const { line, rank } = target;
        const starts = part?.clips.filter(({ does }) => does === 'play').map(({ which }) => which) ?? [];
        if (!message.onClick) return animations((lines, now) => removeAnimations(lines, now, index, starts));
        return animations((lines, now) => animate(lines, now, index, [{ on: 'object', line, ...(rank === undefined ? {} : { rank }) }], { does: 'play', how: 'none' }));
      }
      case 'part':
        current.part = { key: message.key, at };
        return sendSelection();
      case 'animate': {
        const { does, color } = message;
        if (!part) return;
        const effect = { does, how: 'none', ...(color ? { color } : {}) } as const;
        const old = part.clips.filter((clip) => clip.does === does).map(({ which }) => which);
        return animations((lines, now) => (part.on === 'objects' && does !== 'color' ? animateTogether(lines, now, index, part.aims, effect, old) : animate(lines, now, index, does === 'color' ? part.inks : part.aims, effect)));
      }
      case 'oneByOne': {
        const [aim] = partsIn(current).parts.find(({ several }) => several)?.aims ?? [];
        return aim ? animations((lines, now) => oneByOne(lines, now, index, aim), 'item') : undefined;
      }
      case 'animation': {
        const { which, change } = message;
        return animations((lines, now) => {
          if (change === 'remove') return removeAnimations(lines, now, index, [which]);
          return typeof change === 'object' && !Array.isArray(change) ? changeAnimation(lines, now, index, which, change) : moveAnimation(lines, now, index, which, change);
        });
      }
      case 'group':
      case 'ungroup': {
        const targets = targetsIn(current);
        return edit((lines, now) => (message.type === 'group' ? group : ungroup)(lines, now, index, targets));
      }
      case 'split':
        return edit((lines, _, selected) => splitCell(lines, within(selected), message.split));
      case 'merge':
        return edit((lines, _, selected) => mergeCell(lines, within(selected)));
      case 'cell':
        return enter(message.path);
      case 'share':
        return edit((lines, _, selected) => {
          const { cell = slide.cell } = selected.slide ? selected : {};
          const parent = parentOf(slide.cell, cell);
          if (!parent) return lines;
          const { value } = message;
          if (value === 'fit') return setShares(lines, within(selected), parent, parent.cells.map((one) => (one === cell || one.fit ? 'fit' : one.share)));
          // The others share the rest.
          const rest = parent.cells.reduce((sum, one) => sum + (one === cell || one.fit ? 0 : one.share), 0);
          return setShares(lines, within(selected), parent, parent.cells.map((one) => (one === cell ? value / 100 : one.fit ? 'fit' : (one.share * (1 - value / 100)) / rest)));
        });
      case 'placing':
        return edit((lines, _, selected) => setCell(lines, within(selected), message.key, message.value));
      case 'without':
        return edit((lines, now) => setWithout(lines, now, slide, message.name, message.shown));
      case 'font':
        return attributes({ font: message.value && tokens.font(message.value) }, isWritten);
      case 'insert': {
        if (message.what === 'picture' || message.what === 'video') return insertMedia(message.what);
        if (message.what === 'horizontal' || message.what === 'vertical') {
          // In the flow, a vertical line would have to be alone in its container.
          const line = message.what === 'vertical' ? '| {at=50,20 h=60}' : isRecurring(slide) ? '___ {at=5,16 w=90}' : '___';
          return edit((lines, _, selected, at) => {
            const added = insertObject(lines, within(selected), at, [line]);
            return { lines: added.lines, select: [[added.line, 0], [added.line, 0]] };
          });
        }
        const [text, from, to] = {
          text: [sample.text, 0, sample.text.length] as const,
          math: ['$$ x $$', 3, 4] as const,
          html: [`<div>${sample.html}</div>`, 5, 5 + sample.html.length] as const,
        }[message.what];
        return edit((lines, _, selected, line) => {
          const added = insertObject(lines, within(selected), line, [text]);
          return { lines: added.lines, select: [[added.line, from], [added.line, to]] };
        }, true);
      }
      case 'level':
        return shift(message.deeper);
      case 'mark':
      case 'list': {
        const { start, end } = current.cursor;
        return edit((lines) => {
          if (message.type === 'list') return toggleList(lines, start.line, end.line, message.ordered);
          return toggleMark(lines, [start.line, start.character], [end.line, end.character], message.kind, message.value);
        }, true);
      }
      case 'place': {
        // Automatic: the width goes too, since it was in % of the slide.
        if (!message.free) return attributes({ at: undefined, w: undefined, h: undefined, z: undefined });
        if (panel?.visible) return panel.send({ type: 'free' });
        return attributes({ at: tokens.at(25, 25) });
      }
      case 'stack':
        return panel?.send(message);
      case 'width':
        return edit((lines, _, selected) => setAttributes(lines, selected, { [lengthOf(selected)]: message.value === undefined ? undefined : tokens[lengthOf(selected)](message.value) }));
      case 'color':
        return attributes({ color: message.value && tokens.color(message.value) }, isWritten);
      case 'thick':
        return attributes({ thick: message.value === undefined ? undefined : tokens.thick(message.value) });
      case 'size':
        return attributes({ size: message.value === 1 ? undefined : tokens.size(message.value) }, isWritten);
    }
  }

  /** Placed by hand, where it is, or automatically. */
  async function placeDrawn(name: DrawnName, free: boolean): Promise<void> {
    if (!free) return edit((lines) => setDrawn(lines, name, { at: undefined, z: undefined, ...(name === 'numbers' ? {} : { w: undefined }) }));
    if (name === 'numbers' || !panel?.visible) return edit((lines) => setDrawn(lines, name, { at: name === 'numbers' ? tokens.at(90, 93) : tokens.at(25, 50) }));
    // Selected, so that the preview knows what to place.
    await edit((lines) => setDrawn(lines, name, {}));
    panel?.send({ type: 'free' });
  }

  async function changeAuthors(message: Extract<FromCommands, { type: 'authors' }>): Promise<void> {
    if (!current) return;
    if (message.action === 'list') return edit(listAuthors);
    if (message.action === 'add') return edit((lines, deck) => addAuthors(lines, deck, message.text));
    const { at } = message;
    if (message.action === 'move') return edit((lines, deck) => moveAuthor(lines, deck, at, message.to));
    if (message.action === 'remove') return edit((lines, deck) => removeAuthor(lines, deck, at));
    const { media, deck } = current;
    const name = plain(deck.people[at]?.name ?? '');
    if (!name) return;
    if (message.action === 'change') {
      if (message.change.name) await followName(media, 'authors', name, plain(message.change.name));
      return edit((lines, now) => changeAuthor(lines, now, at, message.change));
    }
    await askPortrait('authors', name, message.action === 'noPhoto');
  }

  async function changePlaces(message: Extract<FromCommands, { type: 'places' }>): Promise<void> {
    if (!current) return;
    if (message.action === 'add') return edit((lines, deck) => addLab(lines, deck, message.text));
    const { key } = message;
    if (message.action === 'remove') return edit((lines, deck) => removeLab(lines, deck, key));
    if (message.action === 'change') {
      const { change } = message;
      if (change.key) await followName(current.media, 'logos', key, cleanKey(change.key));
      return edit((lines, deck) => changeLab(lines, deck, key, change));
    }
    await askPortrait('logos', key, message.action === 'noLogo');
  }

  /** Asks for the picture of an author or of a place, or takes it away. */
  async function askPortrait(kind: Portrait, name: string, none: boolean): Promise<void> {
    if (!current) return;
    if (none) {
      const file = portraitOf(current.media, kind, name);
      if (!file) return;
      await toTrash(file);
      current.media.forget();
      return read(current);
    }
    const { choosePhoto, chooseLogo } = words(language());
    const [file] = await askFiles(fill(kind === 'authors' ? choosePhoto : chooseLogo, name), images, false);
    if (file) await portrait(kind, name, file);
  }

  async function portrait(kind: Portrait, name: string, file: Given | undefined): Promise<void> {
    if (!current || !file) return;
    await setPortrait(file, current.media, kind, name, toTrash);
    read(current);
  }

  const toTrash = (file: string) => vscode.workspace.fs.delete(vscode.Uri.file(file), { useTrash: true });

  /** Adds something behind the slides of the theme shown in its panel, and selects it. */
  async function addElement(what: Extract<FromCommands, { type: 'addRecurring' }>['what']): Promise<void> {
    const { sample, choosePicture, kinds } = words(language());
    const [file] = what === 'picture' ? await chooseMedia(choosePicture, images, false) : [what === 'svg' ? await newDrawing(sample.background) : ''];
    if (file === undefined) return;
    const stem = path.basename(file, path.extname(file));
    const names = { text: sample.element, picture: stem, svg: stem, line: kinds.line, html: 'html' };
    const base = clean(names[what]);
    const name = themeName();
    await edit((lines, deck) => {
      let text = '';
      // Next to those already there.
      const there = recurringOf(deck, name).map(({ group }) => group.parts[0]?.kind);
      const rank = there.filter((kind) => kind !== 'line' && (kind === 'pictures') === (what === 'picture')).length % 6;
      const added = addRecurring(lines, deck, name, base, (name) => {
        const own = name === base ? '' : ` ${tokens.name(name)}`;
        if (what === 'svg') return [`![](${file}) {at=0,0 w=100${own}}`];
        // A text at the bottom, a logo in the corner of the title.
        if (what === 'picture') return [(text = `![](${file}) {at=${88 - 11 * rank},3 w=9${own}}`)];
        // Under the titles, then above the text at the bottom.
        if (what === 'line') return [`___ {at=5,${there.includes('line') ? 91 : 16} w=90 ${tokens.name(name)}}`];
        if (what === 'text') return [`${(text = name)} {at=5,${93 - 6 * rank} size=0.6}`];
        return [(text = `<div>${sample.html}</div>`), `{at=5,5${own}}`];
        // Behind the others.
      }, what === 'svg');
      const [from, to] = what === 'text' ? [0, text.length] : what === 'html' ? [5, 5 + sample.html.length] : [0, 0];
      return { lines: added.lines, select: [[added.line, from], [added.line, to]] };
    }, what === 'text' || what === 'html');
    if (what === 'svg') await draw(file);
  }

  /** An empty drawing of the size of the slides, for the theme shown in its panel. */
  async function newDrawing(stem: string): Promise<string | undefined> {
    if (!current) return undefined;
    const { deck, media } = current;
    const name = await createDrawing(media.folder, stem, sizes[deck.format], (themes.of().get(themeName()) ?? plainTheme).normal.background);
    media.forget();
    return name;
  }

  /** Opens a drawing. What is saved there shows at once. */
  async function draw(name: string): Promise<void> {
    const file = current?.media.locate(name);
    if (file) await openDrawing(path.join(current!.media.folder, file));
  }

  async function changeElement(name: string, action: Extract<FromCommands, { type: 'recurring' }>['action']): Promise<void> {
    if (!current) return;
    const names = recurringOf(current.deck).map((one) => one.name);
    const theme = themeName();
    const found = recurringOf(current.deck, theme).find((one) => one.name === name);
    if (!found) return;
    const { group, group: { line } } = found;
    if (action === 'draw') return draw(drawingIn(group) ?? '');
    if (action === 'go') return putCursor(current, [[line, 0], [line, 0]]);
    if (action === 'remove') return edit((lines, deck) => removeRecurring(lines, deck, theme, name));
    const say = words(language());
    const problem = (text: string) => (!text || clean(text) !== text ? say.badElement : text !== name && names.includes(text) ? say.takenName : undefined);
    const chosen = (await vscode.window.showInputBox({ title: say.newName, value: name, validateInput: (text) => problem(text.trim()) }))?.trim();
    if (chosen && chosen !== name) await edit((lines, deck) => renameRecurring(lines, deck, name, chosen));
  }

  /** Asks for files of these types. Those that come from elsewhere are copied. Returns their names. */
  async function chooseMedia(title: string, types: string[], several: boolean, place?: string): Promise<string[]> {
    const files = await askFiles(title, types, several);
    return current && files.length ? bringFiles(files, current.media, place) : [];
  }

  /** The same, and the files stay where they are. */
  async function askFiles(title: string, types: string[], several: boolean): Promise<string[]> {
    if (!current) return [];
    const { media } = current;
    const say = words(language());
    const files = media.files().filter((file) => types.includes(path.extname(file).slice(1).toLowerCase()));
    const browse = { label: `$(folder-opened) ${say.browse}`, description: say.copyHere, alwaysShow: true, file: '' };
    const chosen = await vscode.window.showQuickPick(
      [browse, ...files.map((file) => ({ label: path.posix.basename(file), description: path.posix.dirname(file).replace(/^media\/?/, ''), file, alwaysShow: false }))],
      { title, matchOnDescription: true },
    );
    if (!chosen) return [];
    return chosen.file ? [path.join(media.folder, chosen.file)] : browseFiles(title, types, several);
  }

  /** Asks for files anywhere on the computer. */
  async function browseFiles(title: string, types: string[], several: boolean): Promise<string[]> {
    const { kinds } = words(language());
    const found = await vscode.window.showOpenDialog({ canSelectMany: several, title, filters: { [kinds[types.includes('mp4') ? 'video' : 'picture']]: types } });
    return (found ?? []).map((file) => file.fsPath);
  }

  async function changeTable(action: TableAction): Promise<void> {
    if (!current) return;
    if (current.timer) read(current);
    const { active } = current.cursor;
    await edit((lines, _, selected) => {
      const table = tableOf(selected);
      if (!table) return lines;
      const { lines: text, line, from, to } = editTable(lines, table, active.line, active.character, action);
      return { lines: text, select: [[line, from], [line, to]] };
    }, true);
  }

  /** Asks for works of the .bib files. Without any, asks for a file first. */
  async function chooseWorks(): Promise<string[]> {
    if (!current) return [];
    const { media } = current;
    const say = words(language());
    if (!media.bibFiles().length) {
      if ((await vscode.window.showInformationMessage(say.noBib, { modal: true }, say.chooseBib)) !== say.chooseBib) return [];
      const [file] = (await vscode.window.showOpenDialog({ title: say.chooseBib, filters: { BibTeX: ['bib'] } })) ?? [];
      if (!file) return [];
      await fs.promises.copyFile(file.fsPath, path.join(media.folder, path.basename(file.fsPath)), fs.constants.COPYFILE_EXCL);
      media.forget();
    }
    const works = [...media.bibliography().values()].map((one) => ({ label: shortName(one), description: plainTex(one.fields.title ?? ''), detail: plainTex(one.fields.journal ?? one.fields.booktitle ?? ''), key: one.key }));
    const chosen = await vscode.window.showQuickPick(works, { title: say.chooseWork, canPickMany: true, matchOnDescription: true, matchOnDetail: true });
    return chosen?.map((one) => one.key) ?? [];
  }

  async function insertMedia(what: 'picture' | 'video'): Promise<void> {
    const say = words(language());
    const names = await (what === 'picture' ? chooseMedia(say.choosePicture, images, true) : chooseMedia(say.chooseVideo, videos, true));
    if (!names.length) return;
    await edit((lines, deck, selected, line) => {
      const place = selected.slide ? selected : { kind: 'none' as const, index: slideAt(deck, line), slide: deck.slides[slideAt(deck, line)] };
      const added = insertObject(lines, place, line, [names.map((name) => `![](${name})`).join(' ')]);
      return { lines: added.lines, select: [[added.line, 0], [added.line, 0]] };
    });
  }

  // ---------------------------------------------------------------- the .html

  const pageOf = (document: vscode.TextDocument) => document.uri.fsPath.replace(/\.slides$/i, '') + '.html';

  /** Writes the page to project next to the source. Returns false if it was not written. */
  async function write(document: vscode.TextDocument): Promise<boolean> {
    const file = pageOf(document);
    const name = path.basename(file);
    const say = words(language());
    const { media } = open(document);
    const deck = parse(document.getText(), themes.of(media.folder));
    if (!deck.slides.some(isProjected)) return false;
    if (fs.existsSync(file) && !isOurs(file)) {
      const answer = await vscode.window.showWarningMessage(fill(say.foreign, name), say.replace);
      if (answer !== say.replace) return false;
    }
    const read = (asset: string) => fs.readFileSync(path.join(context.extensionPath, 'dist', asset), 'utf8');
    try {
      const options = { name: path.basename(file, '.html'), language: language(), words: say.present, css: read('present.css'), font: (name: string) => read(`font-${name}.css`), js: read('present.js'), read: (name: string) => media.read(name), bib: media.bibliography() };
      fs.writeFileSync(file, page(deck, media.finder(relativeUrl), options));
    } catch (error) {
      void vscode.window.showErrorMessage(`${fill(say.failed, name)}. ${error instanceof Error ? error.message : ''}`);
      return false;
    }
    vscode.window.setStatusBarMessage(fill(say.written, name), 3000);
    return true;
  }

  async function browse(): Promise<void> {
    const active = vscode.window.activeTextEditor?.document;
    const document = active && isPresentation(active) ? active : current?.document;
    if (!document) return;
    if (document.isDirty) await document.save();
    if (await write(document)) await vscode.env.openExternal(vscode.Uri.file(pageOf(document)));
  }

  // ---------------------------------------------------------------- events

  context.subscriptions.push(
    problems,
    status,
    commands,
    vscode.window.registerWebviewViewProvider('tfiy.commands', commands),
    pasteMedia((text) => (copied?.text === text ? copied : undefined), () => words(language())),
    vscode.commands.registerCommand('tfiy.preview', () => preview()),
    vscode.commands.registerCommand('tfiy.slide', () => preview(true)),
    vscode.commands.registerCommand('tfiy.browser', browse),
    vscode.commands.registerCommand('tfiy.bold', () => inTurn(() => command({ type: 'mark', kind: 'bold' }))),
    vscode.commands.registerCommand('tfiy.nextCell', () => inTurn(() => (isInTable() ? changeTable('next') : shift(true)))),
    vscode.commands.registerCommand('tfiy.previousCell', () => inTurn(() => (isInTable() ? changeTable('previous') : shift(false)))),
    vscode.commands.registerCommand('tfiy.italic', () => inTurn(() => command({ type: 'mark', kind: 'italic' }))),
    complete((document) => open(document), () => words(language())),
    vscode.commands.registerCommand('tfiy.browseMedia', () => inTurn(async () => {
      const files = await browseFiles(words(language()).browse, [...images, ...videos], false);
      const [name] = current ? await bringFiles(files, current.media) : [];
      if (name) await edit((lines, _, __, line) => type(lines, [line, current!.cursor.active.character], name), true);
    })),
    vscode.commands.registerCommand('tfiy.syntax', () => vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(context.extensionUri, 'docs', 'syntax.md'))),
    vscode.commands.registerCommand('tfiy.settings', () => vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${context.extension.id}`)),
    vscode.workspace.onDidOpenTextDocument((document) => void (isPresentation(document) && open(document))),
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      const one = opened.get(document.uri.toString());
      if (!one) return;
      schedule(one);
      // Back to work.
      if (one === current && contentChanges.length) look = undefined;
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (!isPresentation(document)) return;
      sendLibrary();
      void write(document);
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      const key = document.uri.toString();
      const one = opened.get(key);
      if (!one) return;
      clearTimeout(one.timer);
      one.watcher.dispose();
      opened.delete(key);
      problems.delete(document.uri);
      if (one === current) {
        current = undefined;
        if (!look) panel?.close();
        sendPlan();
        sendThemes();
      }
      sendLibrary();
    }),
    vscode.window.onDidChangeActiveTextEditor(follow),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
      const one = opened.get(textEditor.document.uri.toString());
      if (!one) return;
      keepCursors(one, textEditor.selections);
      // While typing, the slides are about to be read again: that will send the selection too.
      if (one === current && !one.timer) sendSelection();
      else showStatus();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('tfiy')) return;
      panel?.rename(words(language()).preview);
      if (event.affectsConfiguration('tfiy.folder')) {
        panel?.allow(folders());
        commands.allow(folders());
      }
      sendWords();
      sendLibrary();
      rereadThemes();
    }),
    {
      dispose: () => {
        panel?.close();
        clearTimeout(themeTimer);
        for (const { watcher, timer } of opened.values()) {
          watcher.dispose();
          clearTimeout(timer);
        }
      },
    },
  );

  commands.allow(folders());
  vscode.workspace.textDocuments.filter(isPresentation).forEach(open);
  follow(vscode.window.activeTextEditor);
  return commands;
}

/** Not a picture: it can have another color, another size. */
const isWritten = ({ part }: Selected): boolean => part?.kind !== 'pictures';

/** A word of a line, after as many others that are the same. */
function wordIn(line: string, word: string, others: number): [number, number] | undefined {
  const found = [...line.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[^\p{L}\p{N}]/gu, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'))];
  const { index } = found[Math.min(others, found.length - 1)] ?? {};
  return index === undefined ? undefined : [index, index + word.length];
}

/** Where the picture of this rank starts in its line. */
const startOf = (line: string, rank: number): number => [...line.matchAll(picture)][rank]?.index ?? 0;

/** True for a page generated by TFIY. */
function isOurs(file: string): boolean {
  const descriptor = fs.openSync(file, 'r');
  const start = Buffer.alloc(1000);
  fs.readSync(descriptor, start);
  fs.closeSync(descriptor);
  return start.includes(signature);
}
