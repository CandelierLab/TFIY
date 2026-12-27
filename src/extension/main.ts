import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { errors, slideAt, type Deck, type Issue } from '../core/model.ts';
import { page, signature } from '../core/page.ts';
import { parse } from '../core/parse.ts';
import { render } from '../core/render.ts';
import { explain, fill, words, type Language } from '../i18n.ts';
import type { FromPreview } from '../preview/messages.ts';
import { MediaFolder, relativeUrl } from './media.ts';
import { folderOf, PreviewPanel } from './preview.ts';

const language = (): Language => vscode.workspace.getConfiguration('tfiy').get<Language>('language', 'en');
const isPresentation = (document: vscode.TextDocument) => document.languageId === 'tfiy' && document.uri.scheme === 'file';

/** What is known of an open presentation. */
interface Opened {
  document: vscode.TextDocument;
  media: MediaFolder;
  watcher: vscode.FileSystemWatcher;
  deck: Deck;
  slides: string[];
  issues: Issue[];
  /** Slides that the preview found too full. */
  full: Set<number>;
  timer: NodeJS.Timeout | undefined;
}

export function activate(context: vscode.ExtensionContext): void {
  const opened = new Map<string, Opened>();
  const problems = vscode.languages.createDiagnosticCollection('tfiy');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  let panel: PreviewPanel | undefined;
  /** The presentation in the panel. */
  let shown: Opened | undefined;
  /** Presentations whose preview was closed by hand: it does not come back by itself. */
  const closed = new Set<string>();

  // ---------------------------------------------------------------- reading

  function open(document: vscode.TextDocument): Opened {
    const key = document.uri.toString();
    const known = opened.get(key);
    if (known) return known;
    const media = new MediaFolder(folderOf(document));
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(media.folder, 'media/**'));
    const one: Opened = { document, media, watcher, deck: parse(''), slides: [], issues: [], full: new Set(), timer: undefined };
    const changed = () => {
      media.forget();
      schedule(one);
    };
    watcher.onDidCreate(changed);
    watcher.onDidChange(changed);
    watcher.onDidDelete(changed);
    opened.set(key, one);
    read(one);
    return one;
  }

  function schedule(one: Opened): void {
    one.timer ??= setTimeout(() => {
      one.timer = undefined;
      read(one);
    }, 40);
  }

  function read(one: Opened): void {
    one.deck = parse(one.document.getText());
    const url = panel && one === shown ? (file: string) => panel!.url(path.join(one.media.folder, file)) : relativeUrl;
    const { slides, issues } = render(one.deck, one.media.finder(url));
    for (const index of one.full) if (slides[index] !== one.slides[index]) one.full.delete(index);
    one.slides = slides;
    one.issues = [...one.deck.issues, ...issues];
    showProblems(one);
    if (one === shown) sendDeck();
    showStatus();
  }

  function showProblems(one: Opened): void {
    const full = [...one.full].map((index): Issue => ({ code: 'overflow', line: one.deck.slides[index]?.line ?? 0 }));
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

  // ---------------------------------------------------------------- preview

  const editorOf = (one: Opened) => vscode.window.visibleTextEditors.find((editor) => editor.document === one.document);
  const currentSlide = (one: Opened) => slideAt(one.deck, editorOf(one)?.selection.active.line ?? 0);

  function sendDeck(): void {
    if (!panel || !shown) return;
    const { deck, slides } = shown;
    const { previous, next, notes, overflow, empty } = words(language());
    panel.send({
      type: 'deck',
      format: deck.format,
      slides,
      notes: deck.slides.map((slide) => slide.notes.join('\n\n')),
      current: currentSlide(shown),
      labels: { previous, next, notes, overflow, empty },
    });
  }

  function preview(document: vscode.TextDocument): void {
    const one = open(document);
    if (one === shown && panel) return;
    shown = one;
    if (panel) panel.allow(one.media.folder);
    else {
      panel = new PreviewPanel(context.extensionUri, one.media.folder, words(language()).preview, receive, () => {
        if (shown) closed.add(shown.document.uri.toString());
        panel = shown = undefined;
      });
    }
    read(one);
  }

  function receive(message: FromPreview): void {
    if (!shown) return;
    if (message.type === 'ready') sendDeck();
    else if (message.type === 'overflow') {
      const known = shown.full.has(message.index);
      if (known === message.overflow) return;
      if (message.overflow) shown.full.add(message.index);
      else shown.full.delete(message.index);
      showProblems(shown);
    } else {
      const line = message.type === 'line' ? message.line : shown.deck.slides[message.index]?.line;
      if (line !== undefined) void putCursor(shown, line);
    }
  }

  async function putCursor(one: Opened, line: number): Promise<void> {
    const editor = editorOf(one) ?? (await vscode.window.showTextDocument(one.document, { viewColumn: vscode.ViewColumn.One, preserveFocus: true }));
    const place = new vscode.Position(Math.min(line, one.document.lineCount - 1), 0);
    editor.selection = new vscode.Selection(place, place);
    editor.revealRange(new vscode.Range(place, place), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  /** Opens the preview next to a presentation, unless it was closed by hand. */
  function follow(editor: vscode.TextEditor | undefined): void {
    showStatus();
    if (!editor || editor.viewColumn === undefined || !isPresentation(editor.document)) return;
    if (panel || !closed.has(editor.document.uri.toString())) preview(editor.document);
  }

  function showStatus(): void {
    const editor = vscode.window.activeTextEditor;
    const one = editor && opened.get(editor.document.uri.toString());
    if (!one?.deck.slides.length) return status.hide();
    status.text = `${words(language()).slide} ${currentSlide(one) + 1} / ${one.deck.slides.length}`;
    status.show();
  }

  // ---------------------------------------------------------------- the .html

  const pageOf = (document: vscode.TextDocument) => document.uri.fsPath.replace(/\.slides$/i, '') + '.html';

  /** Writes the page to project next to the source. Returns false if it was not written. */
  async function write(document: vscode.TextDocument): Promise<boolean> {
    const file = pageOf(document);
    const name = path.basename(file);
    const say = words(language());
    const { media } = open(document);
    const deck = parse(document.getText());
    if (!deck.slides.length) return false;
    if (fs.existsSync(file) && !isOurs(file)) {
      const answer = await vscode.window.showWarningMessage(fill(say.foreign, name), say.replace);
      if (answer !== say.replace) return false;
    }
    const read = (asset: string) => fs.readFileSync(path.join(context.extensionPath, 'dist', asset), 'utf8');
    try {
      const { slides } = render(deck, media.finder(relativeUrl));
      const title = plain(deck.title) || path.basename(file, '.html');
      fs.writeFileSync(file, page({ title, format: deck.format, slides, css: read('engine.css'), js: read('present.js') }));
    } catch (error) {
      void vscode.window.showErrorMessage(`${fill(say.failed, name)}. ${error instanceof Error ? error.message : ''}`);
      return false;
    }
    vscode.window.setStatusBarMessage(fill(say.written, name), 3000);
    return true;
  }

  async function browse(): Promise<void> {
    const active = vscode.window.activeTextEditor?.document;
    const document = active && isPresentation(active) ? active : shown?.document;
    if (!document) return;
    if (document.isDirty) await document.save();
    if (await write(document)) await vscode.env.openExternal(vscode.Uri.file(pageOf(document)));
  }

  // ---------------------------------------------------------------- events

  context.subscriptions.push(
    problems,
    status,
    vscode.commands.registerCommand('tfiy.preview', () => {
      const document = vscode.window.activeTextEditor?.document;
      if (!document || document.languageId !== 'tfiy') return;
      if (!isPresentation(document)) return void vscode.window.showInformationMessage(words(language()).noFolder);
      closed.delete(document.uri.toString());
      preview(document);
      panel?.reveal();
    }),
    vscode.commands.registerCommand('tfiy.browser', browse),
    vscode.workspace.onDidOpenTextDocument((document) => void (isPresentation(document) && open(document))),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      const one = opened.get(document.uri.toString());
      if (one) schedule(one);
    }),
    vscode.workspace.onDidSaveTextDocument((document) => void (isPresentation(document) && write(document))),
    vscode.workspace.onDidCloseTextDocument((document) => {
      const key = document.uri.toString();
      const one = opened.get(key);
      if (!one) return;
      clearTimeout(one.timer);
      one.watcher.dispose();
      opened.delete(key);
      problems.delete(document.uri);
    }),
    vscode.window.onDidChangeActiveTextEditor(follow),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
      const one = opened.get(textEditor.document.uri.toString());
      if (!one) return;
      // While typing, the slides are about to be read again: that will send the current one too.
      if (one === shown && !one.timer) panel?.send({ type: 'current', current: currentSlide(one) });
      showStatus();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('tfiy')) return;
      panel?.rename(words(language()).preview);
      opened.forEach(read);
    }),
    { dispose: () => opened.forEach((one) => one.watcher.dispose()) },
  );

  vscode.workspace.textDocuments.filter(isPresentation).forEach(open);
  follow(vscode.window.activeTextEditor);
}

/** True for a page generated by TFIY. */
function isOurs(file: string): boolean {
  const descriptor = fs.openSync(file, 'r');
  const start = Buffer.alloc(1000);
  fs.readSync(descriptor, start);
  fs.closeSync(descriptor);
  return start.includes(signature);
}

/** A title without its markup. */
const plain = (title: string): string => title.replace(/<[^>]*>/g, '').replace(/[*`$]/g, '').trim();
