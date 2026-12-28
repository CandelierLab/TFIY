// The entry point.
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { run as start } from './main.ts';

/** Whether VS Code has started this build, and not the one before it. */
let isFirst = false;

export function run(context: vscode.ExtensionContext): ReturnType<typeof start> {
  if (!isFirst) void askToReload(context);
  return start(context);
}

export function activate(context: vscode.ExtensionContext): void {
  isFirst = true;
  if (fs.existsSync(path.join(context.extensionPath, 'src'))) startAgain(context);
  else run(context);
}

/** While TFIY is developed, each new build takes over at once. VS Code would have to restart every extension. */
function startAgain(context: vscode.ExtensionContext): void {
  const load = createRequire(__filename);
  let parts: vscode.Disposable[] = [];
  let commands: ReturnType<typeof run> | undefined;
  const begin = (from: typeof run) => {
    parts = [];
    const next = from(Object.create(context, { subscriptions: { value: parts } }) as vscode.ExtensionContext);
    // VS Code gives this panel only once.
    if (commands?.view) next.resolveWebviewView(commands.view);
    commands = next;
  };
  const stop = () => parts.reverse().forEach((part) => part.dispose());

  begin(run);
  context.subscriptions.push({ dispose: stop });
  let timer: NodeJS.Timeout | undefined;
  const reload = () => {
    stop();
    delete load.cache[__filename];
    begin((load(__filename) as { run: typeof run }).run);
    vscode.window.setStatusBarMessage('TFIY: new build', 3000);
  };
  try {
    const watcher = fs.watch(__dirname, () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 400);
    });
    context.subscriptions.push({ dispose: () => watcher.close() });
  } catch {
    // Linux limits how many can be watched, all programs together. Everything else works.
  }
}

/** The keys are in package.json, that VS Code only reads when a window opens, and first from its own copy: it then asks for a second time. */
async function askToReload(context: vscode.ExtensionContext): Promise<void> {
  const { contributes } = JSON.parse(fs.readFileSync(path.join(context.extensionPath, 'package.json'), 'utf8'));
  if (JSON.stringify(context.extension.packageJSON.contributes.keybindings) === JSON.stringify(contributes.keybindings)) return;
  const reload = 'Reload';
  const answer = await vscode.window.showInformationMessage('TFIY: the keys have changed. Reload the window, then once more when VS Code asks for it.', reload);
  if (answer) void vscode.commands.executeCommand('workbench.action.reloadWindow');
}
