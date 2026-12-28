import * as vscode from 'vscode';
import type { FromCommands, ToCommands } from '../commands/messages.ts';
import { webviewOptions, webviewPage } from './webview.ts';

/** The panel of commands, in the side bar. VS Code creates it when it is first opened. */
export class CommandsView implements vscode.WebviewViewProvider, vscode.Disposable {
  readonly #extension: vscode.Uri;
  readonly #receive: (message: FromCommands) => void;
  readonly #seen: () => void;
  view: vscode.WebviewView | undefined;
  #parts: vscode.Disposable[] = [];
  #folders: string[] = [];

  constructor(extension: vscode.Uri, receive: (message: FromCommands) => void, seen: () => void) {
    this.#extension = extension;
    this.#receive = receive;
    this.#seen = seen;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = webviewOptions(this.#extension, this.#folders);
    this.dispose();
    this.#parts = [
      view.webview.onDidReceiveMessage(this.#receive),
      view.onDidChangeVisibility(() => view.visible && this.#seen()),
      view.onDidDispose(() => (this.view = undefined)),
    ];
    view.webview.html = webviewPage(view.webview, this.#extension, 'commands', '<body></body>');
  }

  dispose(): void {
    this.#parts.forEach((part) => part.dispose());
  }

  get webview(): vscode.Webview | undefined {
    return this.view?.webview;
  }

  /** Gives access to these folders. This loads the panel again: not without a reason. */
  allow(folders: string[]): void {
    if (folders.join('\n') === this.#folders.join('\n')) return;
    this.#folders = folders;
    if (this.view) this.view.webview.options = webviewOptions(this.#extension, folders);
  }

  send(message: ToCommands): void {
    void this.view?.webview.postMessage(message);
  }
}
