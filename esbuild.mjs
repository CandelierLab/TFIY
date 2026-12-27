import { mkdir, readFile, writeFile } from 'node:fs/promises';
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

// KaTeX and Inter are inside what we distribute, and KaTeX inside each .html: their licenses go with them.
const katex = await readFile('node_modules/katex/LICENSE', 'utf8');
const inter = await readFile('node_modules/@fontsource-variable/inter/LICENSE', 'utf8');
await mkdir('dist', { recursive: true });
await writeFile('dist/third-party-licenses.txt', `KaTeX\n\n${katex}\n\n${'-'.repeat(80)}\n\nInter\n\n${inter}`);
const notice = `/*!
Made with The Floor Is Yours (TFIY).

Font Inter: ${inter.split('\n')[0]}. SIL Open Font License 1.1, https://openfontlicense.org

KaTeX: ${katex.trim()}
*/`;

const shared = { bundle: true, minify: true, logLevel: 'info', outdir: 'dist' };
const builds = [
  // Inside VS Code.
  { ...shared, entryPoints: { extension: 'src/extension/main.ts' }, outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'] },
  // In the preview panel, and in the generated .html, where a script cannot be a module.
  { ...shared, entryPoints: { preview: 'src/preview/main.ts', present: 'src/engine/present.ts' }, format: 'iife', target: ['chrome115', 'firefox121', 'safari17'] },
  // The fonts are put inside the stylesheet: the .html has no other file than the media.
  {
    ...shared,
    entryPoints: { engine: 'src/engine/engine.css', preview: 'src/preview/preview.css' },
    banner: { css: notice },
    loader: { '.woff2': 'dataurl' },
    plugins: [oneFormat],
  },
];

if (process.argv.includes('--watch')) for (const options of builds) await (await esbuild.context(options)).watch();
else await Promise.all(builds.map((options) => esbuild.build(options)));
