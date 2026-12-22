import { readFileSync } from 'node:fs';
import type { Element } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';
import { generateSVG } from '../src/index.js';
import type { OpfDocument } from '../src/types.js';
import { contour, document, parseSvg, pathPoints, piece, snapshot, SQUARE_CCW, SQUARE_CW } from './helpers.js';

const minimal = JSON.parse(
  readFileSync(new URL('./fixtures/minimal.opf.json', import.meta.url), 'utf8'),
) as OpfDocument;

const all = (svg: string, selector: string): Element[] =>
  Array.from(parseSvg(svg).getElementsByTagName('*') as unknown as Iterable<Element>).filter((e) =>
    e.getAttribute('class')?.split(' ').includes(selector),
  );

describe('document structure', () => {
  it('produces well-formed SVG, pretty and compact', () => {
    for (const prettyPrint of [true, false]) {
      const svg = generateSVG(minimal, { prettyPrint });
      const root = parseSvg(svg).documentElement!;
      expect(root.tagName).toBe('svg');
      expect(root.getAttribute('data-opf-version')).toBe('0.5.0');
    }
  });

  it('is at true scale by default, with a margin', () => {
    const root = parseSvg(generateSVG(minimal)).documentElement!;
    // Pieces span x 0…945 and y 0…630 (size M); 10 mm margin on each side.
    expect(root.getAttribute('viewBox')).toBe('-10 -640 965 650');
    expect(root.getAttribute('width')).toBe('965mm');
    expect(root.getAttribute('height')).toBe('650mm');
  });

  it('uses inches for inch documents', () => {
    const doc = document([piece('A')], { asset: { ...document([]).asset, unit: 'inch' } });
    expect(parseSvg(generateSVG(doc)).documentElement!.getAttribute('width')).toMatch(/in$/);
  });

  it('keeps a requested page size', () => {
    const root = parseSvg(generateSVG(minimal, { width: '210mm', height: '297mm' })).documentElement!;
    expect(root.getAttribute('width')).toBe('210mm');
  });

  it('renders an empty document as a valid SVG', () => {
    const root = parseSvg(generateSVG(document([]))).documentElement!;
    expect(root.getAttribute('viewBox')).not.toMatch(/Infinity|NaN/);
  });

  it('writes Inkscape layers only when asked', () => {
    expect(generateSVG(minimal)).toContain('inkscape:groupmode="layer"');
    expect(generateSVG(minimal, { inkscapeLayers: false })).not.toContain('inkscape:');
  });
});

describe('pieces and sizes', () => {
  it('draws one outline per piece and size, base size filled first', () => {
    const outlines = all(generateSVG(minimal), 'outline');
    expect(outlines).toHaveLength(4);
    expect(outlines[0].getAttribute('class')).toContain('size-S');
    expect(outlines[0].getAttribute('fill')).toBe('#ddd');
    expect(outlines[1].getAttribute('fill')).toBe('none');
  });

  it('renders only the requested sizes', () => {
    expect(all(generateSVG(minimal, { sizes: ['M'] }), 'outline')).toHaveLength(2);
  });

  it('makes valid, unique ids from any piece name', () => {
    const doc = document([piece('Front "left" & <1>'), piece('Front "left" & <1>'), piece('42 back')]);
    const svg = generateSVG(doc);
    const ids = Array.from(parseSvg(svg).getElementsByTagName('*') as unknown as Iterable<Element>)
      .map((e) => e.getAttribute('id'))
      .filter((id): id is string => !!id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^[A-Za-z_][A-Za-z0-9_.-]*$/));
  });

  it('flips y: document y up becomes SVG y down', () => {
    const outline = all(generateSVG(document([piece('A')])), 'outline')[0];
    expect(pathPoints(outline.getAttribute('d')!)).toContainEqual([100, -100]);
  });

  it('draws cubic segments as SVG curves', () => {
    const snap = snapshot(SQUARE_CCW);
    snap.boundary = {
      start: 0,
      closed: true,
      segments: [
        { type: 'lines', to: [1] },
        { type: 'cubic', c1: 2, c2: 3, to: 0 },
      ],
    };
    const d = all(generateSVG(document([{ name: 'A', sizes: { M: snap } }])), 'outline')[0].getAttribute('d')!;
    expect(d).toMatch(/C 100 -100 0 -100 0 0/);
  });

  it('can turn layers off', () => {
    const svg = generateSVG(minimal, { layers: { seams: false, labels: false, notches: false } });
    expect(all(svg, 'seam')).toHaveLength(0);
    expect(all(svg, 'label')).toHaveLength(0);
    expect(all(svg, 'notch')).toHaveLength(0);
    expect(all(svg, 'topstitch').length).toBeGreaterThan(0);
  });

  it('writes each annotation once, from the base size', () => {
    const texts = Array.from(
      parseSvg(generateSVG(minimal)).getElementsByTagName('text') as unknown as Iterable<Element>,
    ).filter((t) => t.textContent === 'FRONT');
    expect(texts).toHaveLength(1);
  });
});

describe('construction (SPEC.md §7, §8)', () => {
  it('draws both sides of a seam on their pieces, in every size', () => {
    const seams = all(generateSVG(minimal), 'seam');
    expect(seams).toHaveLength(4); // 2 sides × 2 sizes
  });

  it('draws authored seams solid and inferred seams dashed (SPEC.md §7.6)', () => {
    const authored = all(generateSVG(minimal), 'seam')[0];
    expect(authored.getAttribute('data-source')).toBe('authored');
    expect(authored.hasAttribute('stroke-dasharray')).toBe(false);

    const doc = structuredClone(minimal);
    doc.sewing![0].source = 'inferred';
    doc.sewing![0].confidence = 0.7;
    const inferred = all(generateSVG(doc), 'seam')[0];
    expect(inferred.getAttribute('data-source')).toBe('inferred');
    expect(inferred.getAttribute('data-confidence')).toBe('0.7');
    expect(inferred.hasAttribute('stroke-dasharray')).toBe(true);
  });

  it('puts a positive topstitch offset inside the piece for both boundary directions', () => {
    for (const pts of [SQUARE_CCW, SQUARE_CW]) {
      const doc = document([piece('A', pts)], {
        // The whole boundary, stitched 10 mm inside: every point lies within 10…90.
        topstitching: [{ target: { piece: 'A', contour: { property: 'boundary' }, start: 0, end: 1 }, offset: 10 }],
      });
      const d = all(generateSVG(doc), 'topstitch')[0].getAttribute('d')!;
      for (const [x, y] of pathPoints(d)) {
        expect(x).toBeGreaterThanOrEqual(9.99);
        expect(x).toBeLessThanOrEqual(90.01);
        expect(-y).toBeGreaterThanOrEqual(9.99);
        expect(-y).toBeLessThanOrEqual(90.01);
      }
    }
  });

  it('skips seams and topstitches whose references do not resolve', () => {
    const doc = document([piece('A')], {
      sewing: [
        {
          first: { piece: 'A', contour: { property: 'internalLines', index: 3 }, start: 0, end: 1 },
          second: { piece: 'missing', contour: { property: 'boundary' }, start: 0, end: 1 },
        },
      ],
      topstitching: [{ target: { piece: 'A' } }],
    });
    const svg = generateSVG(doc);
    expect(all(svg, 'seam')).toHaveLength(0);
    expect(all(svg, 'topstitch')).toHaveLength(0);
  });

  it('draws notches as ticks into the piece', () => {
    const snap = snapshot(
      [
        [0, 0],
        [50, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      { notches: [{ vertex: 1, type: 'v-slit' }] },
    );
    const tick = all(generateSVG(document([{ name: 'A', sizes: { M: snap } }])), 'notch')[0];
    expect(pathPoints(tick.getAttribute('d')!)).toEqual([
      [50, 0],
      [50, -5],
    ]);
  });

  it('draws open internal lines', () => {
    const snap = snapshot(SQUARE_CCW, { internalLines: [contour(0, [2])] });
    expect(all(generateSVG(document([{ name: 'A', sizes: { M: snap } }])), 'internalLines')).toHaveLength(1);
  });
});

describe('classification (SPEC.md §9)', () => {
  it('writes group, role, garment and source as data attributes', () => {
    const group = parseSvg(generateSVG(minimal)).getElementById('piece-front')!;
    expect(group.getAttribute('data-group')).toBe('body');
    expect(group.getAttribute('data-role')).toBe('panel');
    expect(group.getAttribute('data-garment')).toBe('top');
    expect(group.getAttribute('data-source')).toBe('authored');
  });

  it('marks an inferred classification as such in the label', () => {
    const labels = all(generateSVG(minimal), 'label').map((l) => l.textContent);
    expect(labels.some((t) => t?.includes('body / panel (inferred, 90 %)'))).toBe(true);
    expect(labels.some((t) => t?.includes('body / panel') && !t.includes('inferred'))).toBe(true);
  });

  it('shows values it does not know as they are', () => {
    const doc = document(
      [piece('A', SQUARE_CCW, { classification: { group: 'x-acme', role: 'x-widget', source: 'authored' } })],
      {
        taxonomy: '9.9.9',
      },
    );
    expect(all(generateSVG(doc), 'label')[0].textContent).toContain('x-acme / x-widget');
  });

  it('renders 0.4.0 documents', () => {
    const doc = document([piece('A')], { version: '0.4.0' });
    expect(all(generateSVG(doc), 'outline')).toHaveLength(1);
  });
});

describe('background', () => {
  it('is transparent unless a colour is given', () => {
    expect(generateSVG(minimal)).not.toContain('<rect');
    expect(generateSVG(minimal, { background: 'white' })).toContain('fill="white"');
  });
});

describe('a whole garment (tee.opf.json)', () => {
  const tee = JSON.parse(readFileSync(new URL('./fixtures/tee.opf.json', import.meta.url), 'utf8')) as OpfDocument;
  const svg = generateSVG(tee);

  it('draws both sides of every seam in every size', () => {
    expect(all(svg, 'seam')).toHaveLength(tee.sewing!.length * 2 * tee.sizes.length);
  });

  it('draws inferred seams dashed and authored seams solid', () => {
    const seams = all(svg, 'seam');
    const dashed = seams.filter((s) => s.getAttribute('stroke-dasharray'));
    expect(dashed.every((s) => s.getAttribute('data-source') === 'inferred')).toBe(true);
    expect(dashed).toHaveLength(2 * 2 * tee.sizes.length);
  });

  it('sizes the label of a long, narrow piece to fit it, not to its narrow side', () => {
    const label = all(svg, 'label').find((l) => l.textContent?.includes('NECKBAND'))!;
    const size = Number(label.getAttribute('font-size'));
    expect(size).toBeGreaterThan(8);
    expect(size).toBeLessThanOrEqual(15);
  });
});
