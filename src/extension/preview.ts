import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { FromPreview, ToPreview } from '../preview/messages.ts';

/** The panel that shows the slide under the cursor. There is only one: it follows the active presentation. */
export class PreviewPanel {
  readonly #panel: vscode.WebviewPanel;
  readonly #extension: vscode.Uri;

  constructor(extension: vscode.Uri, folder: string, title: string, receive: (message: FromPreview) => void, closed: () => void) {
    this.#extension = extension;
    this.#panel = vscode.window.createWebviewPanel(
      'tfiy.preview',
      title,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      this.#options(folder),
    );
    this.#panel.webview.onDidReceiveMessage(receive);
    this.#panel.onDidDispose(closed);
    this.#panel.webview.html = this.#html();
  }

  get visible(): boolean {
    return this.#panel.visible;
  }

  reveal(): void {
    this.#panel.reveal(undefined, true);
  }

  rename(title: string): void {
    this.#panel.title = title;
  }

  /** Gives access to the media of this folder. */
  allow(folder: string): void {
    this.#panel.webview.options = this.#options(folder);
  }

  send(message: ToPreview): void {
    void this.#panel.webview.postMessage(message);
  }

  /** Address of a file in the panel. It changes with the file, so that a new version is loaded again. */
  url(file: string): string {
    const time = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    return `${this.#panel.webview.asWebviewUri(vscode.Uri.file(file))}?${Math.round(time)}`;
  }

  #options(folder: string): vscode.WebviewOptions {
    return { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.#extension, 'dist'), vscode.Uri.file(folder)] };
  }

  #html(): string {
    const { webview } = this.#panel;
    const dist = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(this.#extension, 'dist', name));
    const nonce = crypto.randomUUID();
    const policy = [
      "default-src 'none'",
      `img-src ${webview.cspSource} https: data:`,
      `media-src ${webview.cspSource} https:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource} data:`,
      'frame-src https:',
      `script-src 'nonce-${nonce}'`,
    ].join('; ');
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<link rel="stylesheet" href="${dist('engine.css')}">
<link rel="stylesheet" href="${dist('preview.css')}">
</head>
<body class="empty">
<nav>
<button id="back">‹</button><span id="count"></span><button id="forth">›</button>
<span id="warning" hidden></span>
</nav>
<div id="frame"><div id="stage"></div></div>
<aside hidden><h1 id="notes-title"></h1><div id="notes"></div></aside>
<p id="empty"></p>
<script nonce="${nonce}" src="${dist('preview.js')}"></script>
</body>
</html>`;
  }
}

export const folderOf = (document: vscode.TextDocument): string => path.dirname(document.uri.fsPath);
