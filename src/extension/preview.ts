import * as vscode from 'vscode';
import type { FromPreview, ToPreview } from '../preview/messages.ts';
import { webviewOptions, webviewPage } from './webview.ts';

const body = `<body class="empty">
<div id="look" hidden><span id="where"></span><button id="return"></button></div>
<nav>
<button id="back">‹</button><span id="count"></span><button id="forth">›</button><button id="play" hidden></button><span id="space"></span>
<span id="hidden" hidden></span><span id="warning" hidden></span>
</nav>
<div id="title-name" class="name" hidden></div>
<div id="frame"><div id="stage"></div><div id="cell" hidden></div><div id="dividers"></div><div id="hover" hidden></div><div id="each"></div><div id="box" hidden></div><div id="lasso" hidden></div></div>
<div id="normal-name" class="name" hidden></div>
<div id="second" hidden><div></div></div>
<div id="keys" role="toolbar" hidden></div>
<section id="clicks" hidden><header><h1 id="clicks-title"></h1><button id="start"></button></header><div id="steps"></div></section>
<aside><h1 id="notes-title"></h1><div id="notes" role="button" tabindex="0"></div></aside>
<p id="empty"></p>
<div id="bench" inert></div>
</body>`;

/** The panel that shows the slide under the cursor. There is only one: it follows the active presentation. */
export class PreviewPanel {
  readonly #panel: vscode.WebviewPanel;
  readonly #extension: vscode.Uri;
  #folders = '';

  constructor(extension: vscode.Uri, folders: string[], title: string, receive: (message: FromPreview) => void, closed: () => void) {
    this.#extension = extension;
    this.#folders = folders.join('\n');
    this.#panel = vscode.window.createWebviewPanel(
      'tfiy.preview',
      title,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      webviewOptions(extension, folders),
    );
    this.#panel.webview.onDidReceiveMessage(receive);
    this.#panel.onDidDispose(closed);
    this.#panel.webview.html = webviewPage(this.#panel.webview, extension, 'preview', body);
  }

  get webview(): vscode.Webview {
    return this.#panel.webview;
  }

  get column(): vscode.ViewColumn | undefined {
    return this.#panel.viewColumn;
  }

  get visible(): boolean {
    return this.#panel.visible;
  }

  /** With `focus`, the keys go to the slide. */
  reveal(focus = false): void {
    this.#panel.reveal(undefined, !focus);
  }

  rename(title: string): void {
    this.#panel.title = title;
  }

  /** Gives access to these folders. This loads the panel again: not without a reason. */
  allow(folders: string[]): void {
    if (folders.join('\n') === this.#folders) return;
    this.#folders = folders.join('\n');
    this.#panel.webview.options = webviewOptions(this.#extension, folders);
  }

  send(message: ToPreview): void {
    void this.#panel.webview.postMessage(message);
  }

  close(): void {
    this.#panel.dispose();
  }
}
