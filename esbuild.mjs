import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import esbuild from 'esbuild';

/** KaTeX lists each font in three formats: all browsers read the first one. */
const oneFormat = {
  name: 'one-format',
  setup(build) {
    build.onLoad({ filter: /katex\.min\.css$/ }, async ({ path }) => ({
      contents: (await readFile(path, 'utf8')).replace(/,url\([^)]*\.(?:woff|ttf)\) format\("[^"]*"\)/g, ''),
      loader: 'css',
    }));
  },
};

/** Where each font of src/core/fonts.ts comes from. */
const packages = { sans: 'inter', arial: 'arimo', rounded: 'nunito', condensed: 'roboto-condensed', serif: 'stix-two-text', slab: 'roboto-slab', mono: 'jetbrains-mono', poster: 'league-gothic', script: 'caveat' };
const others = Object.keys(packages).filter((name) => name !== 'sans');
const folderOf = (name) => path.resolve(name === 'poster' ? 'node_modules/@fontsource' : 'node_modules/@fontsource-variable', packages[name]);
const licenseOf = (name) => readFile(path.join(folderOf(name), 'LICENSE'), 'utf8');

/** `font:mono` is the stylesheet of this font, for the Latin and Greek alphabets. `font:all`: all but the default one. */
const fonts = {
  name: 'fonts',
  setup(build) {
    build.onResolve({ filter: /^font:/ }, ({ path: name }) => ({ path: name.slice(5), namespace: 'font' }));
    build.onLoad({ filter: /.*/, namespace: 'font' }, async ({ path: name }) => {
      if (name === 'all') return { contents: others.map((one) => `@import 'font:${one}';`).join('\n'), loader: 'css' };
      const sheets = await Promise.all(['wght.css', 'wght-italic.css', '400.css'].map((file) => readFile(path.join(folderOf(name), file), 'utf8').catch(() => '')));
      const rules = sheets.join('\n').match(/@font-face \{[^}]*\}/g).filter((rule) => /-(?:latin|latin-ext|greek)-(?:wght|400)/.test(rule));
      const [owner] = (await licenseOf(name)).split('\n');
      const license = owner.startsWith('Copyright') ? `${owner}. SIL Open Font License 1.1, https://openfontlicense.org` : 'Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0';
      return { contents: `/*! Font ${/font-family: '(.*?)(?: Variable)?'/.exec(rules[0])[1]}: ${license} */\n${rules.join('\n')}`, loader: 'css', resolveDir: folderOf(name) };
    });
  },
};

// KaTeX and the fonts are inside what we distribute, and those used inside each .html: their licenses go with them.
const katex = await readFile('node_modules/katex/LICENSE', 'utf8');
await mkdir('dist', { recursive: true });
const reveal = await readFile('licenses/reveal.js.txt', 'utf8');
const licenses = [['KaTeX', katex], ['Themes Light and Dark, adapted from Solarized and League of reveal.js', reveal], ...(await Promise.all(Object.keys(packages).map(async (name) => [`Font ${packages[name]}`, await licenseOf(name)])))];
await writeFile('dist/third-party-licenses.txt', licenses.map((one) => one.join('\n\n')).join(`\n\n${'-'.repeat(80)}\n\n`));
const notice = `/*!
Made with The Floor Is Yours (TFIY).

KaTeX: ${katex.trim()}

Themes Light and Dark, adapted from Solarized and League of reveal.js: ${reveal.trim()}
*/`;

const shared = { bundle: true, minify: true, logLevel: 'info', outdir: 'dist' };
const builds = [
  // Inside VS Code.
  { ...shared, entryPoints: { extension: 'src/extension/start.ts' }, outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'] },
  // In the two panels, and in the generated .html, where a script cannot be a module.
  { ...shared, entryPoints: { preview: 'src/preview/main.ts', commands: 'src/commands/main.ts', present: 'src/engine/present.ts' }, format: 'iife', target: ['chrome115', 'firefox121', 'safari17'] },
  // The fonts are put inside the stylesheet: the .html has no other file than the media.
  {
    ...shared,
    entryPoints: { engine: 'src/engine/engine.css', preview: 'src/preview/preview.css', commands: 'src/commands/commands.css', present: 'src/engine/present.css' },
    banner: { css: notice },
    loader: { '.woff2': 'dataurl' },
    plugins: [oneFormat, fonts],
  },
  // One stylesheet for each font, to put those used in the .html.
  { ...shared, entryPoints: Object.fromEntries(others.map((name) => [`font-${name}`, `font:${name}`])), loader: { '.woff2': 'dataurl' }, plugins: [fonts] },
  // All of them, for the panels.
  { ...shared, entryPoints: { fonts: 'font:all' }, loader: { '.woff2': 'file' }, assetNames: 'fonts/[name]', plugins: [fonts] },
];

if (process.argv.includes('--watch')) for (const options of builds) await (await esbuild.context(options)).watch();
else await Promise.all(builds.map((options) => esbuild.build(options)));
