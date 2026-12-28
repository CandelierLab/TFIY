import * as fs from 'node:fs';
import * as vscode from 'vscode';

/** A panel can only read our own files, and the folders given. */
export const webviewOptions = (extension: vscode.Uri, folders: string[]): vscode.WebviewOptions => ({
  enableScripts: true,
  localResourceRoots: [vscode.Uri.joinPath(extension, 'dist'), ...folders.map((folder) => vscode.Uri.file(folder))],
});

/** Address of a file in a panel. It changes with the file, so that a new version is loaded again. */
export function fileUrl(webview: vscode.Webview, file: string): string {
  const time = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  return `${webview.asWebviewUri(vscode.Uri.file(file))}?${Math.round(time)}`;
}

/** A page with the script and the style of this name. */
export function webviewPage(webview: vscode.Webview, extension: vscode.Uri, name: string, body: string): string {
  const dist = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(extension, 'dist', file));
  const nonce = crypto.randomUUID();
  const policy = [
    "default-src 'none'",
    `img-src ${webview.cspSource} https: data:`,
    `media-src ${webview.cspSource} https:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource} data:`,
    `connect-src ${webview.cspSource}`,
    'frame-src https:',
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<link rel="stylesheet" href="${dist('engine.css')}">
<link rel="stylesheet" href="${dist('fonts.css')}">
<link rel="stylesheet" href="${dist(`${name}.css`)}">
</head>
${body}
<script nonce="${nonce}" src="${dist(`${name}.js`)}"></script>
</html>`;
}
