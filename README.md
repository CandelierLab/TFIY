# The Floor Is Yours (TFIY)

Scientific presentations in VS Code: a text file, a live preview, and a single `.html` to project.

- Write slides in a plain text file, with equations in LaTeX.
- See the slide next to the text while you type.
- Copy the folder to a USB stick and open the `.html` anywhere: no installation, no internet.

TFIY is at an early stage: its syntax will change. [Demo.slides](examples/demo/Demo.slides) shows what works today.

## Try it

TFIY is not published yet. With [Node.js](https://nodejs.org) 24:

1. Run `npm install` in this folder.
2. Open the folder in VS Code and press F5. The demo opens in a new window.

## License

[Apache 2.0](LICENSE). If you distribute TFIY or a modified version, keep the [NOTICE](NOTICE) file.

Your presentations are yours. The generated `.html` contains the TFIY engine: you may share it as part of a presentation without any condition from the TFIY license.

If you use TFIY for a talk or a publication, please [cite it](CITATION.cff).

TFIY includes [KaTeX](https://katex.org) (MIT) and the [Inter](https://rsms.me/inter/) font (SIL Open Font License 1.1).
