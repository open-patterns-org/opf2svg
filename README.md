# opf2svg

**See a garment pattern.** opf2svg draws [Open Pattern Format (OPF)](https://open-patterns.org/) documents as SVG at true scale: every piece in every size, how the pieces are sewn together, and what each piece is.

[![npm](https://img.shields.io/npm/v/@open-patterns/opf2svg?color=c4532a)](https://www.npmjs.com/package/@open-patterns/opf2svg)
[![CI](https://github.com/open-patterns-org/opf2svg/actions/workflows/ci.yml/badge.svg)](https://github.com/open-patterns-org/opf2svg/actions/workflows/ci.yml)
[![OPF 0.5.0](https://img.shields.io/badge/OPF-0.5.0-1f7a8c)](https://open-patterns.org/spec/)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-555)](LICENSE)

![A crew-neck T-shirt in size M: front, back, two sleeves and a neckband. Seams in orange along the sewn edges, the neckline seams dashed because they were inferred, twin-needle hems in teal, and each piece labelled with its name and classification](docs/tee.svg)

```bash
npx @open-patterns/opf2svg tee.opf.json --base -o tee.svg
```

That command draws the picture above from [`test/fixtures/tee.opf.json`](test/fixtures/tee.opf.json), a synthetic T-shirt in three sizes.

## What you see

| On the drawing | What it is | OPF |
| --- | --- | --- |
| Grey fill, black outline | The piece in the base size | §4.3, §5.4 |
| Dashed outlines in colour | The other sizes, one colour per size | §4.4 |
| Orange edge | A seam, drawn on both pieces it joins | §7 |
| Dashed orange edge | A seam that a tool derived or inferred, not one a person stated | §7.6 |
| Teal dotted line | A topstitch at its offset; positive offsets are inside the piece, whichever way the outline runs | §8.1 |
| Short ticks into the edge | Notches | §5.7 |
| Line through the piece | The grain line | §5.5 |
| **NAME** and *group / role* | The piece and its classification; in italics, with the confidence, when it was inferred | §9 |

Internal lines, cutouts, sew lines, stripe, plaid and grade references, mirror lines, turn and curve points, drill holes and text annotations are drawn too, each on its own layer.

The same T-shirt in all three sizes, without seams, topstitches and notches:

![The T-shirt in sizes S, M and L: the base size M filled, S and L as dashed outlines inside and around it](docs/tee-sizes.svg)

```bash
npx @open-patterns/opf2svg tee.opf.json --hide seams,topstitching,notches -o tee-sizes.svg
```

## Command line

```bash
npx @open-patterns/opf2svg pattern.opf.json -o pattern.svg
```

Or install it with `npm install -g @open-patterns/opf2svg` and run `opf2svg`. Without `-o`, the SVG goes to standard output.

| Option | |
| --- | --- |
| `-o, --output <file>` | Write to a file instead of standard output |
| `-s, --size <size>` | Render only this size; repeat for several, e.g. `-s S -s L` |
| `-b, --base` | Render only the base size |
| `--hide <layers>` | Leave out layers, e.g. `--hide labels,turnPoints,curvePoints` |
| `--background <colour>` | Fill the drawing, e.g. `white`; transparent by default |
| `--compact` | Do not indent the output |

The drawing is at true scale: a millimetre in the pattern is a millimetre on the page, or an inch for inch documents, so it prints and plots at size. In Inkscape, every piece and every kind of line is a layer you can hide, lock or export.

## Library

```bash
npm install @open-patterns/opf2svg
```

```ts
import { generateSVG, type OpfDocument } from '@open-patterns/opf2svg';

const doc: OpfDocument = JSON.parse(text);
const svg = generateSVG(doc, { sizes: ['M'], layers: { turnPoints: false, curvePoints: false } });
```

`generateSVG` returns a string and uses nothing from Node, so it runs in the browser as well.

| Option | Default | |
| --- | --- | --- |
| `sizes` | all | Sizes to render |
| `width`, `height` | true scale | Drawing size, e.g. `"210mm"` |
| `margin` | 10 mm | Space around the pieces, in document units |
| `layers` | all on | Layers to turn off, by name (below) |
| `inkscapeLayers` | `true` | Mark groups as Inkscape layers |
| `baseSizeFill` | `#ddd` | Fill of the base size |
| `background` | none | Background colour |
| `title` | style name | Title of the drawing |
| `prettyPrint` | `true` | One element per line |

**Layers:** `internalLines`, `internalCutouts`, `sewLines`, `stripeReferences`, `plaidReferences`, `gradeReferences`, `grainLine`, `mirrorLine`, `notches`, `turnPoints`, `curvePoints`, `drillHoles`, `annotations`, `seams`, `topstitching`, `labels`.

### Styling and scripting

Each piece is a group that carries its id and classification as data attributes, and each line carries its kind and size as classes. You can style the drawing with CSS or wire it up in a viewer:

```html
<g data-piece="sleeveL" data-garment="tee" data-group="sleeve" data-role="sleeve" data-source="inferred" …>
  <path class="seam size-M" data-source="authored" …><title>Left armhole, front</title></path>
```

```css
.size-S, .size-L { display: none; }                 /* show one size */
[data-group="sleeve"] .outline { fill: #fde7dc; }    /* colour by classification */
.seam[data-source="inferred"] { stroke: #d4a017; }   /* flag what a tool guessed */
```

Seams and topstitches carry their name as a `<title>`, which browsers show as a tooltip.

## Checking a document first

opf2svg draws what it can and skips references that do not resolve, so a broken document still renders. To find out what is wrong with one, validate it with [`@open-patterns/opf`](https://www.npmjs.com/package/@open-patterns/opf), which checks the schema and the rules of the specification:

```ts
import { validate } from '@open-patterns/opf/validate';

const { valid, errors, warnings } = validate(doc);
```

The OPF types that opf2svg exports (`OpfDocument`, `Piece`, `Seam`, …) come from the same package. Labels show classification values as they are written, so new [taxonomy](https://open-patterns.org/taxonomy/) versions and `x-` extensions display without changes.

## Versions

opf2svg reads OPF 0.5.0 and 0.4.0 documents. Its major and minor version follow the OPF version it renders: 0.5.x renders OPF 0.5. The patch number belongs to the package.

## Development

```bash
npm install
npm test          # builds, validates the fixtures with @open-patterns/opf, then runs the tests
npm run docs      # regenerates the T-shirt fixture and the pictures in docs/
```

The test fixtures are synthetic or come from the OPF specification. [`scripts/make-tee.mjs`](scripts/make-tee.mjs) builds the T-shirt and computes every seam position from its geometry.

## License

[Apache 2.0](LICENSE). Copyright PixaScale GmbH.

opf2svg is part of [Open Patterns](https://open-patterns.org/), with the [specification](https://github.com/open-patterns-org/open-pattern-format), [`@open-patterns/opf`](https://www.npmjs.com/package/@open-patterns/opf), [opf-cli](https://github.com/open-patterns-org/opf-cli), [dxf2opf](https://github.com/open-patterns-org/dxf2opf), [opf2dxf](https://github.com/open-patterns-org/opf2dxf) and [opf-react](https://github.com/open-patterns-org/opf-react).
