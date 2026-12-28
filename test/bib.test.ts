import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorsOf, longName, parseBib, plainTex, shortName } from '../src/core/bib.ts';
import { parse } from '../src/core/parse.ts';
import { render } from '../src/core/render.ts';

const bib = parseBib(`
@string{prl = "Phys. Rev. Lett."}
@comment{ not this }
@article{park_2003,
	title = {Influence of {topology} on {E}scherichia},
	volume = {100},
	doi = {10.1073/pnas.1},
	journal = {Proc. Natl. Acad. Sci.},
	author = {Park, Sungsu and Wolanin, Peter M. and Yuzbashyan, Emil A. and Silberzan, Pascal},
	month = nov,
	year = {2003},
	pages = {13910--13915},
}
@Article{b, author = "Fran{\\c{c}}ois M{\\"u}ller and Bred{\\\`e}che, Nicolas", journal = prl # " B", year = 2010}
@book{c, author = {{CNRS and others}}, title = {A \\& B}, publisher = {X}, date = {1998-02}}
@misc{broken, title = {never closed
`);

test('reading a .bib file', () => {
  assert.deepEqual([...bib.keys()], ['park_2003', 'b', 'c', 'broken']);
  assert.equal(bib.get('park_2003')!.fields.month, 'nov');
  assert.equal(bib.get('b')!.fields.journal, 'Phys. Rev. Lett. B');
  assert.match(bib.get('park_2003')!.raw, /^@article\{park_2003,[\s\S]*\}$/);
  assert.deepEqual(authorsOf(bib.get('b')!), [{ first: 'François', last: 'Müller' }, { first: 'Nicolas', last: 'Bredèche' }]);
});

test('accents and signs of LaTeX', () => {
  assert.equal(plainTex("{\\'e}\\'{e}\\`a \\^{\\i} \\~n \\v{s} \\o{} \\ss 1--2 \\& \\emph{x} {CNRS}"), 'ééà î ñ š ø ß1–2 & x CNRS');
});

test('names of works', () => {
  assert.deepEqual([...bib.values()].slice(0, 3).map(shortName), ['Park et al., 2003', 'Müller & Bredèche, 2010', 'CNRS and others, 1998']);
  assert.equal(longName(bib.get('park_2003')!), '<a href="https://doi.org/10.1073/pnas.1" target="_blank" rel="noopener">S. Park <i>et al.</i>, <i>Proc. Natl. Acad. Sci.</i> <b>100</b>, 13910–13915 (2003)</a>');
  assert.equal(longName(bib.get('b')!), 'F. Müller &amp; N. Bredèche, <i>Phys. Rev. Lett. B</i> (2010)');
  assert.equal(longName(bib.get('c')!, true), 'CNRS and others, A &amp; B, <i>X</i> (1998)');
});

test('citing', () => {
  const deck = parse('## A\nAs in [@b; @park_2003], not [@no].\ncite: c, nope\n\nnote: x\n## Hidden {hide}\ncite: c\n## R {references}');
  const { slides, issues } = render(deck, () => ({ issue: 'file-missing' }), bib);
  assert.match(slides[0]!, /As in <span class="cite">\(Müller &amp; Bredèche, 2010; Park et al., 2003\)<\/span>, not/);
  assert.match(slides[0]!, /<\/div><footer><p data-line="2">CNRS and others, <i>X<\/i> \(1998\)<br><span class="wrong">nope<\/span><\/p><\/footer><i/);
  assert.deepEqual(issues.map((issue) => [issue.code, issue.line, issue.detail]), [['citation', 1, 'no'], ['citation', 2, 'nope']]);
  assert.equal(slides[2]!.match(/<li>/g)!.length, 3);
});

test('the first slide', () => {
  const deck = parse('title: T\nauthors: A. *B*, C\nevent: Here, today\nlogos: x.png, y.svg\n\n## Title {cover}\nsubtitle');
  const { slides } = render(deck, (name) => ({ url: name }));
  assert.match(slides[0]!, /class="slide kind-cover".*<div class="about"><p class="authors" data-line="1" data-setting="authors">A. <i>B<\/i>, C<\/p><p class="event" data-line="2" data-setting="event">Here, today<\/p><div class="signs"><div class="logos" data-line="3" data-setting="logos"><img src="x.png" alt=""><img src="y.svg" alt=""><\/div><\/div><\/div><\/section>/);
  assert.deepEqual(deck.issues, []);
});
