# opf2svg

Render [Open Pattern Format (OPF)](https://open-patterns.org/) documents as SVG.

![The OPF worked example: front and back in sizes S and M, side seam, hem topstitch and piece labels](docs/example.svg)

opf2svg draws every piece of a garment pattern in every size, at true scale:

- **Outlines** of all sizes: the base size filled, graded sizes dashed, in a colour per size.
- **Internal lines**, cutouts, sew lines, stripe, plaid and grade references, grain and mirror lines.
- **Notches** as ticks into the piece, turn points, curve points and drill holes.
- **Seams** (OPF §7) on both pieces they join, for every size. Seams that a person or tool stated are solid; derived or inferred seams are dashed (§7.6).
- **Topstitches** (§8) at their offset, inside the piece for positive offsets, whichever way the outline runs (§8.1).
- **Labels** with the piece name and its classification (§9), e.g. *sleeve / sleeve*, marked when inferred.
- **Data attributes** on every piece (`data-piece`, `data-group`, `data-role`, `data-garment`, `data-source`) and seam, for styling and scripting.

It reads OPF 0.5.0 and 0.4.0 documents. The output is plain SVG 1.1 with optional Inkscape layers, one per piece and per kind of line.

## Command line

```bash
npm install && npm run build
node dist/cli.js pattern.opf.json -o pattern.svg
```

Once the package is published, `npx @open-patterns/opf2svg pattern.opf.json -o pattern.svg` will do the same.

| Option | |
| --- | --- |
| `-o, --output <file>` | Write to a file instead of standard output |
| `-s, --size <size>` | Render only this size; repeat for several |
| `-b, --base` | Render only the base size |
| `--hide <layers>` | Leave out layers, e.g. `--hide labels,turnPoints,curvePoints` |
| `--background <colour>` | Fill the drawing, e.g. `white`; transparent by default |
| `--compact` | Do not indent the output |

## Library

```ts
import { generateSVG, type OpfDocument } from '@open-patterns/opf2svg';

const doc: OpfDocument = JSON.parse(text);
const svg = generateSVG(doc, { sizes: ['M'], layers: { labels: false } });
```

| Option | Default | |
| --- | --- | --- |
| `sizes` | all | Sizes to render |
| `width`, `height` | true scale | Drawing size, e.g. `"210mm"`; by default one document unit is one millimetre or inch |
| `margin` | 10 mm | Space around the pieces, in document units |
| `layers` | all on | Turn layers off: `internalLines`, `internalCutouts`, `sewLines`, `stripeReferences`, `plaidReferences`, `gradeReferences`, `grainLine`, `mirrorLine`, `notches`, `turnPoints`, `curvePoints`, `drillHoles`, `annotations`, `seams`, `topstitching`, `labels` |
| `inkscapeLayers` | `true` | Mark groups as Inkscape layers |
| `baseSizeFill` | `#ddd` | Fill of the base size outline |
| `prettyPrint` | `true` | One element per line |
| `title` | style name | Title of the drawing |
| `background` | none | Background colour |

The package also re-exports the OPF types it uses (`OpfDocument`, `Piece`, `Seam`, …) from [`@open-patterns/opf`](https://www.npmjs.com/package/@open-patterns/opf).

Labels show classification values as they are written; opf2svg does not interpret the [OPF Garment Taxonomy](https://open-patterns.org/taxonomy/), so new taxonomy versions and `x-` extensions display without changes.

opf2svg does not validate documents; references that do not resolve are skipped. To check a document first, use `validate` from [`@open-patterns/opf/validate`](https://www.npmjs.com/package/@open-patterns/opf).

## Versions

The major and minor version follow the OPF version opf2svg renders: 0.5.x renders OPF 0.5.0 and reads 0.4.0 documents. The patch number belongs to the package.

## Development

```bash
npm install
npm test          # validates the fixtures with @open-patterns/opf, then runs the tests
npm run build
```

Test fixtures are synthetic or come from the OPF specification.

## License

[Apache 2.0](LICENSE). Copyright Kristian Sons, PixaScale GmbH.
