/**
 * Renders an OPF document as an SVG drawing: every piece in every selected size, with internal
 * lines, references, grain lines, notches and points, annotations, seams, topstitches and
 * piece labels from the classification.
 */
import { BBox } from './lib/BBox.js';
import {
  centroid,
  flatten,
  notchTick,
  range,
  resolveContour,
  topstitchLine,
  vertex,
  type FlatContour,
  type Pt,
} from './geometry.js';
import type { Contour, OpfDocument, Piece, Seam, SizeSnapshot, Source, TextAnnotation } from './types.js';

export type LayerName =
  | 'internalLines'
  | 'internalCutouts'
  | 'sewLines'
  | 'stripeReferences'
  | 'plaidReferences'
  | 'gradeReferences'
  | 'grainLine'
  | 'mirrorLine'
  | 'notches'
  | 'turnPoints'
  | 'curvePoints'
  | 'drillHoles'
  | 'annotations'
  | 'seams'
  | 'topstitching'
  | 'labels';

/** Options for SVG generation. */
export interface SVGOptions {
  /** Sizes to render (default: all sizes of the document). */
  sizes?: string[];
  /**
   * Width and height of the drawing, e.g. "210mm". By default the drawing is at true scale:
   * one document unit (mm or inch) is one unit of the SVG's width and height.
   */
  width?: string;
  height?: string;
  /** Space around the pieces, in document units (default: 10 mm or 0.4 inch). */
  margin?: number;
  /** Indent the XML output, one element per line (default: true). */
  prettyPrint?: boolean;
  /** Mark groups as Inkscape layers (default: true). */
  inkscapeLayers?: boolean;
  /** Fill of the base size outline (default: "#ddd"; "none" for no fill). */
  baseSizeFill?: string;
  /** Turn individual layers on or off (default: all on). */
  layers?: Partial<Record<LayerName, boolean>>;
  /** Document title (default: the style name). */
  title?: string;
  /** Background colour of the drawing (default: none, transparent). */
  background?: string;
}

interface ResolvedOptions extends Required<Omit<SVGOptions, 'width' | 'height' | 'margin' | 'title' | 'background'>> {
  background?: string;
  width?: string;
  height?: string;
  margin: number;
  title: string;
}

const LINE_LAYERS: Array<{
  key: Exclude<LayerName, 'grainLine' | 'mirrorLine'> & keyof SizeSnapshot;
  stroke: string;
  dash?: string;
}> = [
  { key: 'internalLines', stroke: '#2f6fd1' },
  { key: 'internalCutouts', stroke: '#8a3fc4' },
  { key: 'sewLines', stroke: '#c4329a', dash: '4 2' },
  { key: 'stripeReferences', stroke: '#888', dash: '8 4' },
  { key: 'plaidReferences', stroke: '#888', dash: '2 2' },
  { key: 'gradeReferences', stroke: '#2f9d55' },
];

const POINT_LAYERS: Array<'turnPoints' | 'curvePoints' | 'drillHoles'> = ['turnPoints', 'curvePoints', 'drillHoles'];

const SEAM_COLOR = '#c4532a';
const TOPSTITCH_COLOR = '#1f7a8c';

// ------------------------------------------------------------------ helpers

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** A valid, unique XML id from free text. */
function idFactory(): (text: string) => string {
  const used = new Map<string, number>();
  return (text) => {
    let id = text.replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
    if (!/^[A-Za-z_]/.test(id)) id = `_${id}`;
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return n === 0 ? id : `${id}-${n + 1}`;
  };
}

/** Colour per size: the base size dark, the others along a warm-to-cool ramp. */
function sizeColors(sizes: string[], baseSize: string): (size: string) => string {
  const others = sizes.filter((s) => s !== baseSize);
  const index = new Map(others.map((s, i) => [s, i]));
  return (size) => {
    if (size === baseSize) return '#1a1f2b';
    const t = others.length > 1 ? (index.get(size) ?? 0) / (others.length - 1) : 0;
    return `hsl(${Math.round(20 + t * 200)} 65% 45%)`;
  };
}

/** XML writer with optional indentation. */
class Writer {
  private lines: string[] = [];
  private depth = 0;
  constructor(private pretty: boolean) {}
  open(tag: string): void {
    this.push(tag);
    this.depth++;
  }
  close(tag: string): void {
    this.depth--;
    this.push(tag);
  }
  push(line: string): void {
    this.lines.push(this.pretty ? '  '.repeat(this.depth) + line : line);
  }
  toString(): string {
    return this.lines.join(this.pretty ? '\n' : '') + (this.pretty ? '\n' : '');
  }
}

// ------------------------------------------------------------------ rendering

interface Ctx {
  doc: OpfDocument;
  opts: ResolvedOptions;
  bbox: BBox;
  unitScale: number; // document units per millimetre
  colorFor: (size: string) => string;
  nextId: (text: string) => string;
}

/** SVG coordinates: y flipped (SPEC.md §3.3). Extends the bounding box. */
function svgPoint(ctx: Ctx, [x, y]: Pt): string {
  ctx.bbox.addToBox(x, -y);
  return `${round(x)} ${round(-y)}`;
}

function polylineD(ctx: Ctx, pts: Pt[], close = false): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${svgPoint(ctx, p)}`).join(' ') + (close ? ' Z' : '');
}

function contourD(ctx: Ctx, contour: Contour, vertices: number[]): string {
  const at = (i: number): string => {
    const [x, y] = vertex(vertices, i);
    return `${round(x)} ${round(-y)}`;
  };
  let d = `M ${at(contour.start)}`;
  for (const segment of contour.segments) {
    if (segment.type === 'lines') for (const i of segment.to) d += ` L ${at(i)}`;
    else d += ` C ${at(segment.c1)} ${at(segment.c2)} ${at(segment.to)}`;
  }
  // The bounding box follows the curve itself, not its control points.
  for (const p of flatten(contour, vertices).pts) svgPoint(ctx, p);
  return contour.closed ? `${d} Z` : d;
}

function sourceAttrs(source: Source | undefined, confidence: number | undefined): string {
  return ` data-source="${source ?? 'authored'}"${confidence !== undefined ? ` data-confidence="${confidence}"` : ''}`;
}

function layerOpen(w: Writer, ctx: Ctx, label: string, layer: string): void {
  w.open(
    ctx.opts.inkscapeLayers
      ? `<g inkscape:label="${escapeXml(label)}" inkscape:groupmode="layer" data-layer="${layer}">`
      : `<g data-layer="${layer}">`,
  );
}

function annotationElement(ctx: Ctx, a: TextAnnotation, sizeClass: string): string | undefined {
  if (a.source !== undefined) return undefined; // generated from other data (SPEC.md §5.8)
  const [x, y] = a.position ? [a.position.x, a.position.y] : [0, 0];
  svgPoint(ctx, [x, y]);
  const rotate = a.rotation ? ` rotate(${round(-a.rotation)})` : '';
  const height = a.height ?? 5 * ctx.unitScale;
  return `<text class="${sizeClass}" transform="translate(${round(x)} ${round(-y)})${rotate}" font-family="sans-serif" font-size="${round(height)}">${escapeXml(a.text)}</text>`;
}

function labelLines(piece: Piece, withName = true): string[] {
  const lines = withName ? [piece.name] : [];
  const c = piece.classification;
  if (c) {
    let line = c.role ? `${c.group} / ${c.role}` : c.group;
    if (c.source === 'inferred')
      line += c.confidence !== undefined ? ` (inferred, ${Math.round(c.confidence * 100)} %)` : ' (inferred)';
    lines.push(line);
  }
  return lines;
}

function renderPiece(w: Writer, ctx: Ctx, piece: Piece, sizes: string[], seams: Seam[]): void {
  const { opts, doc } = ctx;
  const on = (layer: LayerName): boolean => opts.layers[layer] !== false;
  const baseSize = doc.style.baseSize;
  const ref = piece.id ?? piece.name;
  const present = sizes.filter((s) => piece.sizes[s]);
  if (present.length === 0) return;

  const c = piece.classification;
  const dataAttrs =
    ` data-piece="${escapeXml(ref)}"` +
    (piece.garment ? ` data-garment="${escapeXml(piece.garment)}"` : '') +
    (c
      ? ` data-group="${escapeXml(c.group)}"${c.role ? ` data-role="${escapeXml(c.role)}"` : ''}${sourceAttrs(c.source, c.confidence)}`
      : '');
  const groupId = ctx.nextId(`piece-${ref}`);
  w.open(
    opts.inkscapeLayers
      ? `<g id="${groupId}" inkscape:label="${escapeXml(piece.name)}" inkscape:groupmode="layer"${dataAttrs}>`
      : `<g id="${groupId}"${dataAttrs}>`,
  );
  w.push(`<title>${escapeXml(labelLines(piece).join(' — '))}</title>`);

  // Outlines: base size first, filled, so graded sizes draw on top.
  const ordered = [...present].sort((a, b) => Number(b === baseSize) - Number(a === baseSize));
  layerOpen(w, ctx, `${piece.name} outlines`, 'boundaries');
  for (const size of ordered) {
    const snap = piece.sizes[size];
    const fill = size === baseSize ? opts.baseSizeFill : 'none';
    const dash = size === baseSize ? '' : ' stroke-dasharray="6 3"';
    w.push(
      `<path id="${ctx.nextId(`${ref}-${size}`)}" class="outline size-${escapeXml(size)}" d="${contourD(ctx, snap.boundary, snap.vertices)}" fill="${fill}" stroke="${ctx.colorFor(size)}"${dash} vector-effect="non-scaling-stroke"/>`,
    );
  }
  w.close('</g>');

  const perSize = (
    layer: LayerName,
    label: string,
    draw: (snap: SizeSnapshot, size: string, cls: string) => string[],
  ): void => {
    if (!on(layer)) return;
    const out = present.flatMap((size) => draw(piece.sizes[size], size, `size-${escapeXml(size)}`));
    if (out.length === 0) return;
    layerOpen(w, ctx, `${piece.name} ${label}`, layer);
    out.forEach((line) => w.push(line));
    w.close('</g>');
  };

  for (const { key, stroke, dash } of LINE_LAYERS) {
    perSize(key, key, (snap, _size, cls) =>
      (snap[key] as Contour[]).map(
        (contour) =>
          `<path class="${key} ${cls}" d="${contourD(ctx, contour, snap.vertices)}" fill="none" stroke="${stroke}"${dash ? ` stroke-dasharray="${dash}"` : ''} vector-effect="non-scaling-stroke"/>`,
      ),
    );
  }

  for (const key of ['grainLine', 'mirrorLine'] as const) {
    perSize(key, key, (snap, _size, cls) => {
      const contour = snap[key];
      if (!contour) return [];
      const marker =
        key === 'grainLine'
          ? ' marker-start="url(#opf-arrow)" marker-end="url(#opf-arrow)"'
          : ' stroke-dasharray="10 3 2 3"';
      return [
        `<path class="${key} ${cls}" d="${contourD(ctx, contour, snap.vertices)}" fill="none" stroke="#1a1f2b"${marker} vector-effect="non-scaling-stroke"/>`,
      ];
    });
  }

  const tickDepth = 5 * ctx.unitScale;
  perSize('notches', 'notches', (snap, size, cls) => {
    const boundary = flatten(snap.boundary, snap.vertices);
    return snap.notches.flatMap((n) => {
      const tick = notchTick(boundary, n.vertex, tickDepth);
      if (!tick) return [];
      return [
        `<path class="notch notch-${n.type} ${cls}" d="${polylineD(ctx, tick)}" stroke="${ctx.colorFor(size)}" vector-effect="non-scaling-stroke"/>`,
      ];
    });
  });

  const radius = round(1 * ctx.unitScale);
  for (const key of POINT_LAYERS) {
    perSize(key, key, (snap, _size, cls) =>
      snap[key].map((i) => {
        const [x, y] = svgPoint(ctx, vertex(snap.vertices, i)).split(' ');
        const fill = key === 'drillHoles' ? 'none' : '#d23';
        return `<circle class="${key} ${cls}" cx="${x}" cy="${y}" r="${radius}" fill="${fill}" stroke="#d23" vector-effect="non-scaling-stroke"/>`;
      }),
    );
  }

  // Annotations of graded sizes repeat the base size's text, so only one size is written.
  const labelSize = present.includes(baseSize) ? baseSize : present[0];
  const annotated =
    on('annotations') &&
    piece.sizes[labelSize].annotations.some((a) => a.source === undefined && a.text.trim() === piece.name);
  perSize('annotations', 'annotations', (snap, size, cls) =>
    size !== labelSize
      ? []
      : snap.annotations.map((a) => annotationElement(ctx, a, cls)).filter((x): x is string => x !== undefined),
  );

  // Seams: the sides that lie on this piece. Inferred and derived seams are drawn dashed.
  perSize('seams', 'seams', (snap, _size, cls) =>
    seams.flatMap((seam) =>
      [seam.first, seam.second]
        .filter((side) => side.piece === ref)
        .flatMap((side) => {
          const contour = resolveContour(snap, side.contour);
          if (!contour) return [];
          const pts = range(flatten(contour, snap.vertices), side.start, side.end, side.reversed ?? false);
          const source = seam.source ?? 'authored';
          const dash = source === 'authored' ? '' : ' stroke-dasharray="3 3"';
          const title = seam.name ? `<title>${escapeXml(seam.name)}</title>` : '';
          return [
            `<path class="seam ${cls}" d="${polylineD(ctx, pts)}" fill="none" stroke="${SEAM_COLOR}" stroke-width="2.5"${dash}${sourceAttrs(seam.source, seam.confidence)} vector-effect="non-scaling-stroke">${title}</path>`,
          ];
        }),
    ),
  );

  perSize('topstitching', 'topstitching', (snap, _size, cls) =>
    (doc.topstitching ?? []).flatMap((ts) => {
      const target = ts.target;
      if (!target || target.piece !== ref || !target.contour) return [];
      const contour = resolveContour(snap, target.contour);
      if (!contour) return [];
      const flat: FlatContour = flatten(contour, snap.vertices);
      const pts = topstitchLine(flat, target.start ?? 0, target.end ?? 1, ts.offset ?? 0);
      const title = ts.name ? `<title>${escapeXml(ts.name)}</title>` : '';
      return [
        `<path class="topstitch ${cls}" d="${polylineD(ctx, pts)}" fill="none" stroke="${TOPSTITCH_COLOR}" stroke-dasharray="2 2" vector-effect="non-scaling-stroke">${title}</path>`,
      ];
    }),
  );

  if (on('labels')) {
    const snap = piece.sizes[labelSize];
    const outline = flatten(snap.boundary, snap.vertices);
    const [x, y] = centroid(outline.pts.slice(0, -1));
    const xs = outline.pts.map((p) => p[0]);
    const ys = outline.pts.map((p) => p[1]);
    // The piece name is already on the piece when an annotation shows it.
    const lines = labelLines(piece, !annotated);
    const italic = c?.source === 'inferred' ? ' font-style="italic"' : '';
    if (lines.length === 0) {
      w.close('</g>');
      return;
    }
    // As large as fits the piece's bounding box, between 4 and 15 mm.
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    const chars = Math.max(...lines.map((l) => l.length));
    const rows = lines.length + (annotated ? 1 : 0);
    const fit = Math.min((width * 0.8) / (chars * 0.6), (height * 0.8) / (rows * 1.3));
    const fontSize = round(Math.min(Math.max(fit, 4 * ctx.unitScale), 15 * ctx.unitScale));
    // A halo in the fill colour keeps lines that cross the label from running through the text.
    const halo = ctx.opts.baseSizeFill === 'none' ? '#fff' : ctx.opts.baseSizeFill;
    layerOpen(w, ctx, `${piece.name} label`, 'labels');
    w.open(
      `<text class="label" x="${round(x)}" y="${round(-y)}" font-family="sans-serif" font-size="${fontSize}" text-anchor="middle" fill="#1a1f2b" stroke="${halo}" stroke-width="${round(fontSize * 0.3)}" stroke-linejoin="round" paint-order="stroke">`,
    );
    // Below the annotated name, or centred when the label carries the name itself.
    const firstDy = annotated ? fontSize * 1.6 : -((lines.length - 1) * fontSize * 0.6);
    lines.forEach((line, i) => {
      const dy = round(i === 0 ? firstDy : fontSize * 1.2);
      const isName = !annotated && i === 0;
      const style = isName ? ' font-weight="600"' : `${italic} fill="#555"`;
      w.push(`<tspan x="${round(x)}" dy="${dy}"${style}>${escapeXml(line)}</tspan>`);
    });
    w.close('</text>');
    w.close('</g>');
  }

  w.close('</g>');
}

/** Generate an SVG document from an OPF document. */
export function generateSVG(doc: OpfDocument, options: SVGOptions = {}): string {
  const unitScale = doc.asset.unit === 'inch' ? 1 / 25.4 : 1;
  const opts: ResolvedOptions = {
    sizes: options.sizes ?? [],
    prettyPrint: options.prettyPrint ?? true,
    inkscapeLayers: options.inkscapeLayers ?? true,
    baseSizeFill: options.baseSizeFill ?? '#ddd',
    layers: options.layers ?? {},
    width: options.width,
    height: options.height,
    margin: options.margin ?? 10 * unitScale,
    title: options.title ?? doc.style.name,
    background: options.background,
  };
  const sizes = opts.sizes.length > 0 ? opts.sizes : doc.sizes;
  const ctx: Ctx = {
    doc,
    opts,
    bbox: new BBox(),
    unitScale,
    colorFor: sizeColors(sizes, doc.style.baseSize),
    nextId: idFactory(),
  };

  const body = new Writer(opts.prettyPrint);
  for (const piece of doc.pieces) renderPiece(body, ctx, piece, sizes, doc.sewing ?? []);

  const { bbox } = ctx;
  const empty = !Number.isFinite(bbox.width) || !Number.isFinite(bbox.height);
  const m = opts.margin;
  const [vx, vy, vw, vh] = empty
    ? [0, 0, 2 * m || 1, 2 * m || 1]
    : [bbox.min.x - m, bbox.min.y - m, bbox.width + 2 * m, bbox.height + 2 * m];
  const unit = doc.asset.unit === 'inch' ? 'in' : 'mm';
  const width = opts.width ?? `${round(vw)}${unit}`;
  const height = opts.height ?? `${round(vh)}${unit}`;

  const w = new Writer(opts.prettyPrint);
  w.push('<?xml version="1.0" encoding="UTF-8"?>');
  const inkscape = opts.inkscapeLayers ? ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"' : '';
  w.open(
    `<svg version="1.1" xmlns="http://www.w3.org/2000/svg"${inkscape} width="${width}" height="${height}" viewBox="${round(vx)} ${round(vy)} ${round(vw)} ${round(vh)}" data-opf-version="${escapeXml(doc.version)}">`,
  );
  w.push(`<title>${escapeXml(opts.title)}</title>`);
  const arrow = round(3 * unitScale);
  w.push(
    `<defs><marker id="opf-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="${arrow}" markerHeight="${arrow}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#1a1f2b"/></marker></defs>`,
  );
  if (opts.background) {
    w.push(
      `<rect x="${round(vx)}" y="${round(vy)}" width="${round(vw)}" height="${round(vh)}" fill="${escapeXml(opts.background)}"/>`,
    );
  }
  const svg = w.toString();
  const indent = opts.prettyPrint ? body.toString().replace(/^(?=.)/gm, '  ') : body.toString();
  return svg + indent + '</svg>' + (opts.prettyPrint ? '\n' : '');
}
