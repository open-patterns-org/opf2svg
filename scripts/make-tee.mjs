// Builds test/fixtures/tee.opf.json: a synthetic crew-neck T-shirt in sizes S, M and L with
// front, back, two sleeves and neckband, seams, notches, topstitches and classification. It is the
// README picture and a test fixture. Run `npm run build` first (it uses dist/geometry.js).
//
//   node scripts/make-tee.mjs
import { writeFileSync } from 'node:fs';
import { flatten } from '../dist/geometry.js';

const SIZES = { S: 0.95, M: 1, L: 1.05 }; // uniform grading, so seam ranges hold for every size
const BASE = 'M';

// A piece outline: named nodes in counter-clockwise order; `via` makes the edge to the next node a
// cubic Bézier with those two control points.
// The sleeve is symmetric; the left and right sleeve differ only in their classification.
function sleeve(name, at, side, confidence) {
  return {
    name,
    at,
    outline: [
      { id: 'hemL', p: [-160, 0] },
      { id: 'hemR', p: [160, 0] },
      {
        id: 'underarmR',
        p: [190, 85],
        via: [
          [140, 100],
          [105, 205],
        ],
      },
      {
        id: 'capTop',
        p: [0, 212],
        via: [
          [-105, 205],
          [-140, 100],
        ],
      },
      { id: 'underarmL', p: [-190, 85] },
    ],
    grain: [
      [0, 25],
      [0, 180],
    ],
    notches: ['capTop', 'underarmR', 'underarmL'],
    classification: {
      group: 'sleeve',
      role: 'sleeve',
      attributes: { side, region: 'arm', layer: 'shell', fabric: 'knit' },
      source: 'inferred',
      confidence,
    },
  };
}

const pieces = {
  front: {
    name: 'FRONT',
    at: [0, 0],
    outline: [
      { id: 'hemL', p: [-260, 0] },
      { id: 'hemR', p: [260, 0] },
      {
        id: 'underarmR',
        p: [255, 440],
        via: [
          [220, 452],
          [198, 560],
        ],
      },
      { id: 'shoulderR', p: [195, 640] },
      {
        id: 'neckR',
        p: [85, 668],
        via: [
          [78, 615],
          [42, 578],
        ],
      },
      {
        id: 'centerNeck',
        p: [0, 575],
        via: [
          [-42, 578],
          [-78, 615],
        ],
      },
      { id: 'neckL', p: [-85, 668] },
      {
        id: 'shoulderL',
        p: [-195, 640],
        via: [
          [-198, 560],
          [-220, 452],
        ],
      },
      { id: 'underarmL', p: [-255, 440] },
    ],
    grain: [
      [0, 60],
      [0, 520],
    ],
    notches: ['underarmR', 'underarmL', 'shoulderR', 'shoulderL'],
    classification: {
      group: 'body',
      role: 'panel',
      attributes: { position: 'front', region: 'torso', layer: 'shell', fabric: 'knit' },
      source: 'authored',
    },
  },
  back: {
    name: 'BACK',
    at: [600, 0],
    outline: [
      { id: 'hemL', p: [-260, 0] },
      { id: 'hemR', p: [260, 0] },
      {
        id: 'underarmR',
        p: [255, 440],
        via: [
          [226, 457],
          [205, 565],
        ],
      },
      { id: 'shoulderR', p: [195, 640] },
      {
        id: 'neckR',
        p: [85, 668],
        via: [
          [80, 655],
          [45, 648],
        ],
      },
      {
        id: 'centerNeck',
        p: [0, 648],
        via: [
          [-45, 648],
          [-80, 655],
        ],
      },
      { id: 'neckL', p: [-85, 668] },
      {
        id: 'shoulderL',
        p: [-195, 640],
        via: [
          [-205, 565],
          [-226, 457],
        ],
      },
      { id: 'underarmL', p: [-255, 440] },
    ],
    grain: [
      [0, 60],
      [0, 560],
    ],
    notches: ['underarmR', 'underarmL', 'shoulderR', 'shoulderL'],
    classification: {
      group: 'body',
      role: 'panel',
      attributes: { position: 'back', region: 'torso', layer: 'shell', fabric: 'knit' },
      source: 'authored',
    },
  },
  sleeveL: sleeve('LEFT SLEEVE', [0, -300], 'left', 0.94),
  sleeveR: sleeve('RIGHT SLEEVE', [600, -300], 'right', 0.91),
  neckband: {
    name: 'NECKBAND',
    at: [300, -400],
    outline: [
      { id: 'a', p: [-205, 0] },
      { id: 'b', p: [205, 0] },
      { id: 'c', p: [205, 45] },
      { id: 'd', p: [-205, 45] },
    ],
    grain: [
      [-160, 22],
      [160, 22],
    ],
    notches: [],
    classification: {
      group: 'band',
      role: 'neckband',
      attributes: { region: 'neck', layer: 'shell', fabric: 'rib' },
      source: 'authored',
    },
  },
};

function snapshot(def, scale) {
  const vertices = [];
  const index = {};
  const add = ([x, y]) => {
    vertices.push(Math.round((def.at[0] + x * scale) * 100) / 100, Math.round((def.at[1] + y * scale) * 100) / 100);
    return vertices.length / 2 - 1;
  };
  for (const node of def.outline) index[node.id] = add(node.p);
  const segments = [];
  def.outline.forEach((node, i) => {
    const next = def.outline[(i + 1) % def.outline.length];
    const to = index[next.id];
    if (node.via) {
      const [c1, c2] = node.via.map(add);
      segments.push({ type: 'cubic', c1, c2, to });
    } else if (segments.at(-1)?.type === 'lines') {
      segments.at(-1).to.push(to);
    } else {
      segments.push({ type: 'lines', to: [to] });
    }
  });
  const g = def.grain.map(add);
  return {
    snap: {
      vertices,
      boundary: { start: index[def.outline[0].id], closed: true, segments },
      internalLines: [],
      internalCutouts: [],
      sewLines: [],
      stripeReferences: [],
      plaidReferences: [],
      gradeReferences: [],
      grainLine: { start: g[0], closed: false, segments: [{ type: 'lines', to: [g[1]] }] },
      turnPoints: [],
      curvePoints: [],
      drillHoles: [],
      notches: def.notches.map((id) => ({ vertex: index[id], type: 'v-slit' })),
      annotations: [],
    },
    index,
  };
}

// Normalized arc-length position of each named node on the base size outline.
const params = {};
for (const [key, def] of Object.entries(pieces)) {
  const { snap, index } = snapshot(def, SIZES[BASE]);
  const flat = flatten(snap.boundary, snap.vertices);
  const total = flat.cum.at(-1);
  params[key] = Object.fromEntries(Object.entries(index).map(([id, v]) => [id, flat.cum[flat.at.get(v)] / total]));
  params[key].length = total;
}
const p = (piece, node) => Math.round(params[piece][node] * 1e4) / 1e4;
const end = (piece, node) => (node === pieces[piece].outline[0].id ? 1 : p(piece, node));
const side = (piece, from, to, reversed = false) => ({
  piece,
  contour: { property: 'boundary' },
  start: reversed ? end(piece, from) : p(piece, from),
  end: reversed ? p(piece, to) : end(piece, to),
  ...(reversed ? { reversed: true } : {}),
});

// The band's lower edge is shared between the front and back neckline in proportion to their lengths.
const neck = (piece) => (params[piece].neckL - params[piece].neckR) * params[piece].length;
const split = Math.round(((p('neckband', 'b') * neck('front')) / (neck('front') + neck('back'))) * 1e4) / 1e4;

// Seams. Front and back are drawn from the outside, so the front's right edge meets the back's left.
const sewing = [
  {
    name: 'Side seam, left',
    first: side('front', 'hemR', 'underarmR'),
    second: side('back', 'hemL', 'underarmL', true),
  },
  {
    name: 'Side seam, right',
    first: side('front', 'underarmL', 'hemL'),
    second: side('back', 'underarmR', 'hemR', true),
  },
  {
    name: 'Shoulder seam, left',
    first: side('front', 'shoulderR', 'neckR'),
    second: side('back', 'shoulderL', 'neckL', true),
  },
  {
    name: 'Shoulder seam, right',
    first: side('front', 'neckL', 'shoulderL'),
    second: side('back', 'neckR', 'shoulderR', true),
  },
  // The front's right-hand edges are the wearer's left; the back's left-hand edges are.
  {
    name: 'Left armhole, front',
    first: side('front', 'underarmR', 'shoulderR'),
    second: side('sleeveL', 'underarmR', 'capTop'),
  },
  {
    name: 'Left armhole, back',
    first: side('back', 'shoulderL', 'underarmL'),
    second: side('sleeveL', 'capTop', 'underarmL'),
  },
  {
    name: 'Right armhole, front',
    first: side('front', 'shoulderL', 'underarmL'),
    second: side('sleeveR', 'capTop', 'underarmL'),
  },
  {
    name: 'Right armhole, back',
    first: side('back', 'underarmR', 'shoulderR'),
    second: side('sleeveR', 'underarmR', 'capTop'),
  },
  {
    name: 'Left underarm seam',
    first: side('sleeveL', 'hemR', 'underarmR'),
    second: side('sleeveL', 'hemL', 'underarmL', true),
  },
  {
    name: 'Right underarm seam',
    first: side('sleeveR', 'hemR', 'underarmR'),
    second: side('sleeveR', 'hemL', 'underarmL', true),
  },
  {
    name: 'Neckband, front',
    first: side('front', 'neckR', 'neckL'),
    second: { piece: 'neckband', contour: { property: 'boundary' }, start: 0, end: split },
    source: 'inferred',
    confidence: 0.81,
  },
  {
    name: 'Neckband, back',
    first: side('back', 'neckR', 'neckL'),
    second: { piece: 'neckband', contour: { property: 'boundary' }, start: split, end: p('neckband', 'b') },
    source: 'inferred',
    confidence: 0.81,
  },
  { name: 'Neckband ends', first: side('neckband', 'b', 'c'), second: side('neckband', 'a', 'd', true) },
];

const hem = (piece, offset) => ({
  name: `${pieces[piece].name.charAt(0)}${pieces[piece].name.slice(1).toLowerCase()}, hem`,
  target: { piece, contour: { property: 'boundary' }, start: p(piece, 'hemL'), end: p(piece, 'hemR') },
  offset,
  style: 'twin',
});

const doc = {
  version: '0.5.0',
  asset: {
    authoringTool: 'opf2svg example generator',
    authoringToolVersion: '1',
    authoringVendor: 'Open Patterns',
    creationDate: '2026-12-22',
    creationTime: '12:00:00',
    unit: 'mm',
  },
  style: { name: 'Crew-neck T-shirt', baseSize: BASE },
  sizes: Object.keys(SIZES),
  taxonomy: '0.1.0',
  garments: [
    {
      id: 'tee',
      name: 'Crew-neck T-shirt',
      classification: {
        category: 'top',
        attributes: {
          gender: 'unisex',
          fit: 'regular',
          sleeveLength: 'short',
          sleeveConstruction: 'set-in',
          neckline: 'crew',
          opening: 'pullover',
        },
        source: 'authored',
      },
    },
  ],
  pieces: Object.entries(pieces).map(([id, def]) => ({
    id,
    name: def.name,
    garment: 'tee',
    classification: def.classification,
    sizes: Object.fromEntries(Object.entries(SIZES).map(([size, scale]) => [size, snapshot(def, scale).snap])),
  })),
  sewing,
  topstitching: [
    hem('front', 20),
    hem('back', 20),
    hem('sleeveL', 20),
    hem('sleeveR', 20),
    {
      name: 'Neckband edge',
      target: { piece: 'neckband', contour: { property: 'boundary' }, start: 0, end: p('neckband', 'b') },
      offset: 6,
      style: 'single',
    },
  ],
  topstitchStyles: [
    { id: 'single', name: 'Single needle' },
    { id: 'twin', name: 'Twin needle' },
  ],
};

writeFileSync(new URL('../test/fixtures/tee.opf.json', import.meta.url), JSON.stringify(doc, null, 2) + '\n');

// Seam lengths, to keep the two sides of each seam plausible.
const len = (s) => {
  const L = params[s.piece].length;
  const a = s.reversed ? s.end : s.start;
  const b = s.reversed ? s.start : s.end;
  return Math.round(((b >= a ? b - a : 1 - a + b) * L) / 1) || 0;
};
for (const s of sewing)
  console.log(`${s.name.padEnd(22)} ${String(len(s.first)).padStart(4)} mm ↔ ${String(len(s.second)).padStart(4)} mm`);
