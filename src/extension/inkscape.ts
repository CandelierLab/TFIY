// Drawings: an empty one of the size of the slides, and the program to draw in it.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';

/** Nothing on a transparent page. In Inkscape, the page has the color of the theme. One pixel is one pixel of the slide. */
const blank = ([width, height]: [number, number], paper: string): string => `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" version="1.1"
  xmlns="http://www.w3.org/2000/svg"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
  xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd">
  <sodipodi:namedview id="view" pagecolor="${paper}" inkscape:pageopacity="0" inkscape:pagecheckerboard="0" inkscape:document-units="px" />
</svg>
`;

/** Creates an empty drawing in the media folder of a presentation. Returns its name. */
export async function createDrawing(folder: string, stem: string, size: [number, number], paper: string): Promise<string> {
  const media = path.join(folder, 'media');
  await fs.promises.mkdir(media, { recursive: true });
  for (let k = 1; ; k++) {
    const name = `${stem}${k > 1 ? `-${k}` : ''}.svg`;
    try {
      await fs.promises.writeFile(path.join(media, name), blank(size, paper), { flag: 'wx' });
      return name;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/** Starts a program that goes on by itself. Returns false if it cannot be found. */
const start = (program: string, ...rest: string[]) =>
  new Promise<boolean>((resolve) => {
    const child = spawn(program, rest, { detached: true, stdio: 'ignore' });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      // On macOS, it is only a messenger: it says whether there is such a program.
      if (program !== 'open') resolve(true);
    });
    child.once('exit', (code) => resolve(code === 0));
  });

/** Opens a drawing in Inkscape, or with the usual program of the computer. */
export async function openDrawing(file: string): Promise<void> {
  const programs = process.platform === 'win32' ? ['inkscape', ...['ProgramFiles', 'LOCALAPPDATA'].map((name) => path.join(process.env[name] ?? '', name === 'LOCALAPPDATA' ? 'Programs' : '', 'Inkscape', 'bin', 'inkscape.exe'))] : ['inkscape'];
  for (const program of programs) if (await start(program, file)) return;
  if (process.platform === 'darwin' && (await start('open', '-a', 'Inkscape', file))) return;
  await vscode.env.openExternal(vscode.Uri.file(file));
}
