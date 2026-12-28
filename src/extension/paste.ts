// Pasting and dropping in the text: slides bring their media, and files become pictures.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { change, insertPictures } from '../core/edit.ts';
import { linesOf, parse } from '../core/parse.ts';
import { suggest } from '../core/suggest.ts';
import type { Words } from '../i18n.ts';
import { bring, bringFiles, isMedia } from './files.ts';
import { MediaFolder } from './media.ts';

/** A text, and the folder of the presentation that it comes from. */
export interface Copied {
  text: string;
  folder: string;
}

const origin = 'application/vnd.tfiy.folder';
const selector = { language: 'tfiy', scheme: 'file' };
const text = vscode.DocumentDropOrPasteEditKind.Text.append('tfiy');
const media = vscode.DocumentDropOrPasteEditKind.Empty.append('tfiy', 'media');
const even = (text: string) => text.replace(/\r\n?/g, '\n');

/** `fromLibrary` recognizes a text copied with our own button. */
export function pasteMedia(fromLibrary: (text: string) => Copied | undefined, words: () => Words): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.languages.registerDocumentPasteEditProvider(
      selector,
      {
        prepareDocumentPaste(document, _ranges, data) {
          data.set(origin, new vscode.DataTransferItem(path.dirname(document.uri.fsPath)));
        },
        async provideDocumentPasteEdits(document, ranges, data) {
          const pasted = even((await data.get('text/plain')?.asString()) ?? '');
          const here = new MediaFolder(path.dirname(document.uri.fsPath));
          const names = await bringFiles(await filesIn(data), here);
          if (!names.length && !pasted) names.push(...(await savePictures(data, here)));
          if (names.length) {
            const { insert, more } = place(document, ranges[0]!.start, names);
            const edit = new vscode.DocumentPasteEdit(insert, words().pastePictures, media);
            if (more) edit.additionalEdit = more;
            return [edit];
          }
          const folder = fromLibrary(pasted)?.folder ?? (await data.get(origin)?.asString());
          if (!pasted || !folder) return undefined;
          const lines = pasted.split('\n');
          const { lines: ready, copied } = await bring(lines, new MediaFolder(folder), here);
          // Nothing to bring: the paste of VS Code is right.
          if (!copied && ready === lines) return undefined;
          return [new vscode.DocumentPasteEdit(ready.join('\n'), words().pasteMedia, text)];
        },
      },
      { providedPasteEditKinds: [text, media], copyMimeTypes: [origin], pasteMimeTypes: [origin, 'text/plain', 'text/uri-list', 'image/*'] },
    ),
    vscode.languages.registerDocumentDropEditProvider(
      selector,
      {
        async provideDocumentDropEdits(document, position, data) {
          const names = await bringFiles(await filesIn(data), new MediaFolder(path.dirname(document.uri.fsPath)));
          if (!names.length) return undefined;
          const { insert, more } = place(document, position, names);
          const edit = new vscode.DocumentDropEdit(insert, words().pastePictures, media);
          if (more) edit.additionalEdit = more;
          return edit;
        },
      },
      { providedDropEditKinds: [media], dropMimeTypes: ['text/uri-list'] },
    ),
  );
}

/** The pictures and the videos among what is pasted or dropped. */
async function filesIn(data: vscode.DataTransfer): Promise<string[]> {
  const list = (await data.get('text/uri-list')?.asString()) ?? '';
  return list
    .split(/\r?\n/)
    .filter((one) => /^file:/i.test(one))
    .map((one) => vscode.Uri.parse(one).fsPath)
    .filter(isMedia);
}

/** A picture without a file, such as a screenshot: it gets one. */
async function savePictures(data: vscode.DataTransfer, to: MediaFolder): Promise<string[]> {
  for (const [type, item] of data) {
    const end = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' }[type];
    const file = end && item.asFile();
    if (!file) continue;
    const folder = path.join(to.folder, 'media');
    await fs.promises.mkdir(folder, { recursive: true });
    let name = `image.${end}`;
    for (let k = 2; to.locate(name) || fs.existsSync(path.join(folder, name)); k++) name = `image-${k}.${end}`;
    await fs.promises.writeFile(path.join(folder, name), await file.data(), { flag: 'wx' });
    return [name];
  }
  return [];
}

/** Where these files go in the text. */
function place(document: vscode.TextDocument, { line, character }: vscode.Position, names: string[]): { insert: string; more?: vscode.WorkspaceEdit } {
  const lines = linesOf(document.getText());
  // Between the parentheses of `![]()`: only the name.
  if (suggest(lines, line, character)?.kind === 'media') return { insert: names[0]! };
  const { start, end, text } = change(lines, insertPictures(lines, parse(lines.join('\n')), line, character, names).lines)!;
  if (start[0] === line && start[1] === character && end[0] === line && end[1] === character) return { insert: text };
  const more = new vscode.WorkspaceEdit();
  more.replace(document.uri, new vscode.Range(...start, ...end), text);
  return { insert: '', more };
}
