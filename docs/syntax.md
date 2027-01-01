# Syntax of a `.slides` file

A presentation is a folder with one `.slides` file. Figures and videos go in its `media` folder, references in a `.bib` file next to it.

```tfiy
title: Collective motion
theme: white

# Model

## Velocity rule {transition=fade}

Probability to move
$$ p = \frac{n}{n + \eta} $$

- $n$ : local density
- $\eta$ : *kinetic parameter* {+}

||| 60%

![](velocity_rule.svg) {w=90}

note: Explain the axes first.
```

In VS Code, type `/` at the start of a line to insert something, and `{` after an object to see what can be written there.

## Settings, at the top of the file

| Setting | Values |
| --- | --- |
| `title:` | text |
| `event:` | text, shown on the cover |
| `author:`, `affiliation:`, `authors:`, `hosts:`, `logos:` | who made it, and with whom: see [The cover](#the-cover) |
| `theme:` | `white`, `black`, `light`, `dark`, or one of yours |
| `format:` | `16:9`, `4:3` |
| `transition:` | `none`, `fade`, `slide`, `morph` |
| `numbers:` | `on`, `off`, or `x/N`: with the number of slides. `{at=90,93 size=L font=mono color=red}` |
| `progress:` | `on`: a thin bar at the bottom of the slides. `{color=red thick=6}` |

### The cover

These settings show on the slide with `{cover}`:

```tfiy
title: Solving mazes together
event: Some conference, Lyon, 2027

author: Camille Durand {CPL speaker}
author: Noé Martin {CPL IML}
affiliation: CPL = Collective Physics Laboratory, Paris
affiliation: IML = Institute of Marine Life, Brest
authors: photos
logos: fund.svg, partner.svg

## Solving mazes together {cover}
```

One `author:` line each, in order, with the short names of their affiliations. They are numbered by themselves, as in an article. `speaker` puts one forward, in the color of the theme.

| Setting | Values |
| --- | --- |
| `authors:` | `names`, `photos`, `speaker` (in large, the others next to it), or `off`. With `affiliations=short`, the short names instead of the numbers; with `affiliations=off`, nothing. With `square`, photos with corners: `{affiliations=short square}` |
| `hosts:` | `off`: without the logos of the affiliations |
| `logos:` | the other ones: files separated by commas. With `together`, all the logos are in one row, instead of the affiliations on the left and the others on the right: `{together}` |

- A photo is found by the name of the author, anywhere in `media`: `media/authors/Camille Durand.jpg`. Without one, there are initials.
- The logo of an affiliation is found by its short name: `media/logos/CPL.svg`.
- Without any `author:` line, `authors: **A. One**, B. Two` is only a text.
- `authors:`, `event:`, `hosts:` and `logos:` can be placed by hand: `{at=5,60 w=40 size=L}`, and `font=`, `color=` for the first two.

## Structure

| Write | To get |
| --- | --- |
| `# Title` | a section |
| `## Title` | a slide |
| `### Title` | a heading in the slide |
| blank line | a new group: lines without a blank line in between stay together |
| new line | a new line on the slide |
| `\|\|\|` | what follows goes to the right |
| `---` | what follows goes below |
| `note: …` | speaker notes, up to the next blank line |
| `% …` | a comment, on its own line |
| `<!-- … -->` | a comment on several lines, to put slides aside |

### Containers

A slide is one container, that can be split in several. `|||` and `---`, alone on their line, separate the parts. Shorter signs split a part again: first `|||`, then `---`, then `||`, then `--`. Here, text on the left, and two figures one above the other on the right:

```tfiy
## Two species

Same rules, two outcomes

|||

![](ants.svg)

---

![](fish.svg)
```

The parts have the same size. To choose, write the size of what follows, as a fraction or in %: `||| 1/3`, `--- 40%`. With `fit`, it is only as large as its content: `--- fit`. The others share the rest.

Between braces, a sign says how the part that follows places its content. The first part of a container needs no sign, unless there is something to say about it: `||| first`, or `--- first` when they are one above the other. For the whole slide, it is written with the title:

```tfiy
## Two species {middle spacing=40}

--- first fit {center}

Same rules, two outcomes

---

![](ants.svg)

|| {bottom margin=30}

Ants follow each other
```

| Between the braces | Content of the container |
| --- | --- |
| `top`, `middle`, `bottom` | from top to bottom |
| `spread`, `even` | the same, with the room left shared: between the things it holds, or also above and below |
| `left`, `center`, `right` | from left to right |
| `spacing=40` | room between the things it holds, or between its parts, in pixels of a slide 720 high |
| `margin=30`, `margin=60,20` | room around: on each side, or on the sides, then above and below |

Without them, the parts do as the container they are in, and the slide as its theme, except for `spacing` and `margin`, that are only for the container itself. On a slide, `margin` replaces the one of the theme, and the title stays where it is.

### Recurring elements

They belong to a theme: a logo, the name of the conference, a line under the titles, behind all its slides. The slide `## {recurring}`, usually the first one, holds those of the theme of the presentation. It is not projected itself.

```tfiy
## {recurring}

![](logo.svg) {at=88,3 w=9 name=Logo}

Cargèse 2026 {at=5,93 size=0.6}
```

On a slide, `without=Logo` hides one of them, `without="Logo,Cargèse 2026"` several, and `without` alone hides them all. The name is the one given by `name=`, or what the element shows.

Another theme used by some slides has its own: `## {recurring theme=dark}` holds them.

## Objects

| Write | To get |
| --- | --- |
| `- text`, `1. text` | lists. Indent for a sublist, with Tab or with spaces, as many times as needed. Also in the speaker notes |
| `$$ … $$` | an equation in LaTeX, on one or several lines |
| `![](figure.svg)` | a picture, found by its name in `media`. Several can share a line |
| `![](film.mp4)` | a video. MP4 (H.264) plays everywhere |
| `\| a \| b \|` | a row of a table. `\|---\|--:\|` under the first row makes it a header, and aligns |
| `___` | a horizontal line, as wide as its container |
| `\|` | a vertical line, as high as the room left in its container. Usually placed by hand: `\| {at=50,20 h=60}` |
| `cite: key1, key2` | references at the bottom of the slide |
| HTML | HTML. Equations in it are drawn |

Under an SVG, each line that starts with `@` is one [click](#animations). It names layers or objects of the figure, as in Inkscape:

```tfiy
## Model

![](scheme.svg)
@ show Arrows
@ show Labels, Legend, hide Grid
```

## In a text

| Write | To get |
| --- | --- |
| `**bold**`, `*italic*`, `` `code` `` | **bold**, *italic*, `code` |
| `x^2^`, `x~i~` | superscript, subscript |
| `$\eta$` | an equation |
| `[text](https://…)` | a link |
| `[text]{crimson}`, `[text]{#c03}` | a color |
| `[text]{+}`, `[text]{+2:crimson}` | words that appear, or change, on a [click](#animations) |
| `[@key]`, `[@key1; @key2]` | a citation: (Burgers, 1948) |
| `\\` | a new line, in a list or a table |
| `\*`, `\$`, `\{` … | the sign itself |

## Attributes

They go between braces at the end of a line, separated by spaces: `![](figure.svg) {w=60 +fade}`. Alone on a line, they apply to the whole group.

| On | Attribute | Effect |
| --- | --- | --- |
| any object | `+`, `+fade`, `+zoom`, `+pale`, `+dim`, `+hide` | appears, turns pale or disappears on click: see [Animations](#animations) |
| | `w=45` | width, in % |
| | `at=50,15` | placed by hand: left and top, in % of the slide. `w` is then in % of the slide |
| | `z=1`, `z=-1` | over the others, under them: see [Overlaps](#overlaps) |
| | `group=A` | moves and appears with those of the same name: see [Groups](#groups) |
| a text | `size=L` | `XS`, `S`, `M`, `L`, `XL`, or a number: `size=1.4` |
| | `font=mono` | `sans` (Inter), `arial`, `rounded`, `condensed`, `serif`, `slab`, `mono`, `script` (handwriting), `poster` |
| a text or a line | `color=teal`, `color=#c03` | instead of the color of the theme |
| a line | `thick=4` | in pixels of a slide 720 high. 2 by default |
| | `h=60` | for a vertical line, instead of `w`: its height in % |
| a video | `loop`, `muted` | |
| | `paused` | waits for a click on its first image. `+3:play` says which one |
| | `from=12.5`, `to=1:05` | part to play |
| | `speed=2` | |
| a section or a slide | `theme=dark` | its own theme: `# Results {theme=dark}` |
| a slide | `bg=black`, `bg=photo.jpg`, `bg="a film.mp4"` | background: a color, a picture or a video |
| | `cover` | title page, with the authors, the event and the logos |
| | `section` | title of the section, in large |
| | `references` | lists all the works cited |
| | `transition=morph` | how it replaces the slide before. `morph` moves what both slides share |
| | `without`, `without=Logo` | recurring elements not shown here |
| | `recurring` | holds what is behind the slides of its theme |
| | `notitle` | the title stays in the structure, but is not shown |
| | `hide` | not projected |

### Animations

A `+` between braces is something that happens on a click: at the end of a line for an object, an item of a list or a row of a table, alone on a line for a whole list, and after `[words]` for a part of a text. The lines of a text come together, unless each one has its own `+`.

| Write | To get, on a click |
| --- | --- |
| `+` | appears |
| `+fade`, `+zoom` | appears progressively, or growing |
| `+pale` | is there from the start, but pale until the click |
| `+dim` | turns pale. After it, `+` makes it as it was |
| `+hide` | disappears |
| `+crimson`, `+#c03` | turns to this color. `+normal`: back to its own |

Without a number, each one has a click of its own, in the order of the text. As soon as something else is needed, the number of the click comes after the `+`, then the effect after a colon:

| Write | When |
| --- | --- |
| `+2`, `+2:fade`, `+2:crimson` | on click 2, with everything that has this number |
| `+2.1`, `+2.1:fade` | by itself, right after click 2. Then `+2.2`, and so on |
| `{+1 +3:gray}` | appears on click 1, turns gray on click 3 |
| `@2 show Labels`, `@2.1 show Labels` | the same for the layers of a figure |
| `+3:play` | a video starts on click 3 |

```tfiy
## Two regimes

- slow at first {+1 +2:gray}
- then it [saturates]{+3:crimson} {+2}

|||

![](velocity_rule.svg)
@1 show Curve
@2.1 show Half
```

In VS Code, there is no need to write these numbers: the list of clicks, under the preview, shows what happens on each one. Drag something to another click, between two clicks, or on "then" to have it by itself right after.

### Groups

Objects with the same `group=` move together in the preview, and appear together. What makes them appear, turn pale or disappear is written once, on one of them. A color is only for the object where it is written.

```tfiy
## Setup

![](cell.svg) {at=5,30 w=40 group=A +fade}

The cell {at=18,80 group=A}
```

### Overlaps

An object placed by hand is over the text and the pictures of the containers, and the last one written is over the others. `z=` changes that: the highest level is on top, and an object without it is at 0. Here, the figure goes under the title and the text:

```tfiy
## Results

![](background.jpg) {at=0,0 w=100 z=-1}

Text on the picture
```

What is on every slide stays behind, whatever the levels.

## Themes

Four themes come with TFIY: `white`, `black`, `light` and `dark`. The themes you make are in the folder of the presentation, one `.theme` file each, so that it looks the same on another computer. A theme says how the titles look (cover and sections), and the other slides:

```
# Title slides
background: #12294b
title-font: slab

# Normal slides
text-size: 28
bullets: dash
```

What is not written is as in `white`. The names are `background`, `text`, `title`, `accent` (colors), `edges` (`same`, `darker`: the background around the middle), `title-font`, `title-size`, `title-weight`, `title-case` (`normal`, `capitals`), `title-shadow` (`none`, `raised`), `title-align`, `text-font`, `text-size`, `text-align`, `line-height`, `bullets` (`disc`, `dash`, `square`, `arrow`, `none`), `vertical` (`top`, `middle`, `bottom`), `margin` and `spacing` (in pixels of a slide 720 high).

## Keys on the slide

In VS Code, Escape goes from the text to the slide in the preview, and Enter back to the text. On the slide, each key acts, and the bar under it shows those that can be used:

| Key | Effect |
| --- | --- |
| `T`, `I`, `E`, `L` | add a text, an image, an equation, a line (`Shift+L`: a vertical one) |
| `S` | split the container |
| `N` | new slide |
| left, right | slide before, slide after |
| up, down | the animations of the slide, one click before or after. After the last one, the start again. To select or change something that is not there yet shows it |
| `Tab`, `Shift+Tab` | choose the next object, or the one before, in the order of the text |
| `Ctrl`+arrows | move the object, by 1 %. With `Shift` too, by 0.1 % |
| `+`, `-` | larger, smaller |
| `C` | color, then a digit |
| `F`, `B` | forward, backward: past the next object that overlaps this one. `Alt`+click selects what is under the selected object |
| `A` | automatic place and width |
| `G`, `Shift+G` | group the selected objects, ungroup them. To select several: `Shift`+click, or draw a frame around them. A double-click selects one object of a group |
| `Delete` | delete the object |
| `Ctrl+Z`, `Ctrl+S` | undo, save |

## The `.html`

Each time the `.slides` file is saved in VS Code, an `.html` with the same name is written next to it. To give the talk, copy the folder and open this file in a browser. Keys: arrows to move, `S` speaker view, `O` all slides, `B` black screen, `F` full screen, `Ctrl+P` PDF, `?` for the others.

An address that ends with `#4` opens slide 4, and `#4.2` opens it after two clicks.

## For AI tools

- Edit the `.slides` file, never the `.html`.
- Problems are listed with their line in the Problems panel of VS Code. While the preview is open, slides whose content does not fit are listed too.
- To put things side by side, split the slide with `|||`. Use `at=` only for what no container can do.
- Write little text per slide. The text keeps its size and the pictures give way, so a slide that does not fit needs less text, not smaller text.
- To see a slide, save the file in VS Code, then take a picture of the `.html`, here slide 4 after all its clicks:

  ```sh
  firefox --headless --no-remote --profile "$(mktemp -d)" --window-size=1280,720 \
    --screenshot slide.png "file:///path/to/Talk.html#4.99"
  ```
