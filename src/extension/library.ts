// What is done with presentations as a whole: create, duplicate, rename, move to the trash.
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { TalkItem } from '../commands/messages.ts';
import type { Themes } from '../core/themes.ts';
import { fill, type Words } from '../i18n.ts';
import { createTalk, duplicateTalk, freeName, listTalks, nameProblem, readTalk, renamed, type Talk } from './files.ts';

export class Library {
  talks: Talk[] = [];
  readonly #words: () => Words;

  readonly #themes: (folder: string) => Themes;

  constructor(words: () => Words, themes: (folder: string) => Themes) {
    this.#words = words;
    this.#themes = themes;
  }

  get root(): string {
    const folder = vscode.workspace.getConfiguration('tfiy').get<string>('folder', '').trim();
    return folder ? path.resolve(folder.replace(/^~(?=$|[\\/])/, process.env.HOME ?? process.env.USERPROFILE ?? '~')) : '';
  }

  /** Reads the folder again. */
  refresh(): void {
    this.talks = this.root ? listTalks(this.root) : [];
  }

  find(id: string): Talk | undefined {
    return this.talks.find((talk) => talk.file === id);
  }

  items(): TalkItem[] {
    const open = new Set(vscode.workspace.textDocuments.filter((one) => !one.isClosed).map((one) => one.uri.fsPath));
    return this.talks.map(({ file, name, slides }) => ({ id: file, name, slides, open: open.has(file) }));
  }

  /** The folder, as short as possible. */
  get place(): string {
    const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
    const { root } = this;
    return home && root.startsWith(home + path.sep) ? '~' + root.slice(home.length) : root;
  }

  async choose(near?: string): Promise<void> {
    const start = this.root || (near && path.dirname(near));
    const [folder] =
      (await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        title: this.#words().chooseFolder,
        openLabel: this.#words().choose,
        ...(start ? { defaultUri: vscode.Uri.file(start) } : {}),
      })) ?? [];
    if (folder) await vscode.workspace.getConfiguration('tfiy').update('folder', folder.fsPath, vscode.ConfigurationTarget.Global);
  }

  /** Opens the new presentation. */
  async create(name: string, like: string): Promise<void> {
    const problem = this.#problem(name.trim());
    if (problem) return void vscode.window.showWarningMessage(problem);
    const talk = this.find(like);
    await this.open(await createTalk(this.root, name.trim(), talk ? readTalk(talk, undefined, this.#themes(talk.folder)) : this.#defaults()));
  }

  /** The settings of new presentations. What goes without saying is not written. */
  #defaults(): [name: string, value: string][] {
    return ['theme', 'format'].flatMap((name): [string, string][] => {
      const chosen = vscode.workspace.getConfiguration('tfiy.newPresentations');
      const value = chosen.get<string>(name);
      return value && value !== chosen.inspect(name)?.defaultValue ? [[name, value]] : [];
    });
  }

  async open(file: string): Promise<void> {
    await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.One, preview: false });
  }

  async duplicate(talk: Talk): Promise<void> {
    const say = this.#words();
    const folder = path.basename(talk.folder);
    const name = await this.#ask(freeName(this.root, fill(say.copyName, folder)));
    if (!name) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: fill(say.copying, folder) }, () => duplicateTalk(talk, name));
  }

  async rename(talk: Talk): Promise<void> {
    const name = await this.#ask(path.basename(talk.folder));
    if (!name) return;
    const folder = path.join(path.dirname(talk.folder), name);
    // Through VS Code, so that the open files follow.
    const edit = new vscode.WorkspaceEdit();
    for (const [from, to] of renamed(talk, name)) edit.renameFile(vscode.Uri.file(path.join(talk.folder, from)), vscode.Uri.file(path.join(talk.folder, to)));
    edit.renameFile(vscode.Uri.file(talk.folder), vscode.Uri.file(folder));
    if (!(await vscode.workspace.applyEdit(edit))) throw new Error(name);
  }

  async trash(talk: Talk): Promise<void> {
    const say = this.#words();
    const answer = await vscode.window.showWarningMessage(fill(say.trash, path.basename(talk.folder)), { modal: true }, say.trashYes);
    if (answer !== say.trashYes) return;
    // Only the trash: if there is none, this fails and nothing is lost.
    await vscode.workspace.fs.delete(vscode.Uri.file(talk.folder), { recursive: true, useTrash: true });
    const inside = (tab: vscode.Tab) => tab.input instanceof vscode.TabInputText && tab.input.uri.fsPath.startsWith(talk.folder + path.sep) && !tab.isDirty;
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter(inside));
  }

  #problem(name: string): string | undefined {
    const problem = nameProblem(this.root, name);
    return problem && (problem === 'taken' ? this.#words().takenName : this.#words().badName);
  }

  async #ask(value: string): Promise<string | undefined> {
    const name = await vscode.window.showInputBox({
      title: this.#words().newName,
      value,
      validateInput: (text) => (text.trim() === value && nameProblem(this.root, value) === 'taken' ? undefined : this.#problem(text.trim())),
    });
    return name?.trim() === value && nameProblem(this.root, value) === 'taken' ? undefined : name?.trim();
  }
}
