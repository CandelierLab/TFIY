# The Floor Is Yours (TFIY)

Scientific presentations in VS Code: a text file, a live preview, and a single `.html` to project.

- Write slides in a plain text file, with equations in LaTeX.
- See the slide next to the text while you type.
- Split, insert, move, resize and animate with the mouse or with one key: every action writes a few readable characters in the text.
- Start from one of four themes, or make your own, with a logo, the name of the conference or a background drawn in Inkscape behind every slide.
- Split a slide in containers, each with its size, its alignment and its spacing.
- List the authors once, with their affiliations: the title page numbers them as in an article, and finds their photos and the logos by their names.
- Make anything appear, change color or disappear on a click: objects, items of a list, a few words, the layers of an SVG figure. Several at once, or one right after the other.
- Play videos, cite the works of a `.bib` file.
- Reuse slides from your other presentations: their figures, videos and references come along.
- Copy the folder to a USB stick and open the `.html` in a browser: no installation, no internet. It has a speaker view, with notes and time.

TFIY is at an early stage: its syntax will change. [The syntax](docs/syntax.md) fits on one page, and [Demo.slides](examples/demo/Demo.slides) shows what works today.

## Try it

TFIY is not published yet. With [Node.js](https://nodejs.org) 24, run `npm install` then `npm run build` in this folder. Then either:

- press F5: the demo opens in a new window;
- or use it in the current window: open the command palette (Ctrl+Shift+P), choose **Developer: Install Extension from Location…**, and select this folder. While `npm run watch` runs, each change to the source is loaded by itself.

Click the TFIY icon on the left to get the commands.

In the text, the keys write; on the slide, they act. Press Escape to go from the text to the slide, then for example `T` to add a text, `S` to split, `Tab` to choose another object, `Ctrl` and the arrows to move it, left and right to change slides, up and down to go through the animations. The bar under the slide shows the keys. Enter goes back to the text.

## License

[Apache 2.0](LICENSE). If you distribute TFIY or a modified version, keep the [NOTICE](NOTICE) file.

Your presentations are yours. The generated `.html` contains the TFIY engine: you may share it as part of a presentation without any condition from the TFIY license.

If you use TFIY for a talk or a publication, please [cite it](CITATION.cff).

TFIY includes [KaTeX](https://katex.org) (MIT) and these fonts: Inter, Arimo, Nunito, Roboto Condensed, STIX Two Text, JetBrains Mono, Caveat and League Gothic (SIL Open Font License 1.1), and Roboto Slab (Apache 2.0). Its themes Light and Dark are adapted from Solarized and League, two themes of [reveal.js](https://revealjs.com) (MIT). All these licenses go with the extension, and with each `.html` that uses them.
