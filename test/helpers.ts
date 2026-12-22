import { DOMParser, type Document } from '@xmldom/xmldom';
import type { Contour, OpfDocument, Piece, SizeSnapshot } from '../src/types.js';

/** A closed polygon through the given points, in the given order. */
export function polygon(points: Array<[number, number]>): Pick<SizeSnapshot, 'vertices' | 'boundary'> {
  return {
    vertices: points.flat(),
    boundary: { start: 0, closed: true, segments: [{ type: 'lines', to: points.slice(1).map((_, i) => i + 1) }] },
  };
}

export function snapshot(points: Array<[number, number]>, extra: Partial<SizeSnapshot> = {}): SizeSnapshot {
  return {
    ...polygon(points),
    internalLines: [],
    internalCutouts: [],
    sewLines: [],
    stripeReferences: [],
    plaidReferences: [],
    gradeReferences: [],
    turnPoints: [],
    curvePoints: [],
    drillHoles: [],
    notches: [],
    annotations: [],
    ...extra,
  };
}

export const SQUARE_CCW: Array<[number, number]> = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
export const SQUARE_CW: Array<[number, number]> = [...SQUARE_CCW].reverse();

export function document(pieces: Piece[], extra: Partial<OpfDocument> = {}): OpfDocument {
  return {
    version: '0.5.0',
    asset: {
      authoringTool: 'test',
      authoringToolVersion: '1',
      authoringVendor: 'test',
      creationDate: '2026-12-22',
      creationTime: '00:00:00',
      unit: 'mm',
    },
    style: { name: 'TEST', baseSize: 'M' },
    sizes: ['M'],
    pieces,
    ...extra,
  };
}

export function piece(name: string, points = SQUARE_CCW, extra: Partial<Piece> = {}): Piece {
  return { name, sizes: { M: snapshot(points) }, ...extra };
}

/** Parses the SVG and fails on any XML error. */
export function parseSvg(svg: string): Document {
  const errors: string[] = [];
  const doc = new DOMParser({
    onError: (level: string, message: string) => {
      if (level !== 'warning') errors.push(message);
    },
  }).parseFromString(svg, 'image/svg+xml');
  if (errors.length) throw new Error(`Invalid XML: ${errors.join('; ')}`);
  return doc;
}

/** The points of a path made of M/L commands, in SVG coordinates. */
export function pathPoints(d: string): Array<[number, number]> {
  return [...d.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

export function contour(start: number, to: number[], closed = false): Contour {
  return { start, closed, segments: [{ type: 'lines', to }] };
}
