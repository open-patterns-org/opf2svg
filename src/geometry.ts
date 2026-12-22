/**
 * Geometry on OPF contours, in document coordinates (y up, SPEC.md §3.3):
 * flattening, normalized arc-length ranges (SPEC.md §7.3), orientation and offsets (SPEC.md §8.1).
 */
import type { Contour, ContourRef, SizeSnapshot } from './types.js';

export type Pt = [number, number];

/** Points per cubic segment when a contour is flattened. */
const CUBIC_SAMPLES = 16;

export interface FlatContour {
  /** Polyline; for a closed contour the last point repeats the first. */
  pts: Pt[];
  /** Cumulative arc length at each point. */
  cum: number[];
  closed: boolean;
  /** Position in `pts` of each pool vertex the contour passes through. */
  at: Map<number, number>;
}

export function vertex(vertices: number[], index: number): Pt {
  return [vertices[2 * index], vertices[2 * index + 1]];
}

export function flatten(contour: Contour, vertices: number[]): FlatContour {
  const pts: Pt[] = [vertex(vertices, contour.start)];
  const at = new Map<number, number>([[contour.start, 0]]);
  for (const segment of contour.segments) {
    if (segment.type === 'lines') {
      for (const index of segment.to) {
        if (!at.has(index)) at.set(index, pts.length);
        pts.push(vertex(vertices, index));
      }
    } else {
      const p0 = pts[pts.length - 1];
      const [c1, c2, p3] = [segment.c1, segment.c2, segment.to].map((i) => vertex(vertices, i));
      for (let k = 1; k <= CUBIC_SAMPLES; k++) {
        const t = k / CUBIC_SAMPLES;
        const u = 1 - t;
        const b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        pts.push([
          b[0] * p0[0] + b[1] * c1[0] + b[2] * c2[0] + b[3] * p3[0],
          b[0] * p0[1] + b[1] * c1[1] + b[2] * c2[1] + b[3] * p3[1],
        ]);
      }
      if (!at.has(segment.to)) at.set(segment.to, pts.length - 1);
    }
  }
  if (contour.closed) pts.push([...pts[0]]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, closed: contour.closed, at };
}

export function length(flat: FlatContour): number {
  return flat.cum[flat.cum.length - 1];
}

/** Point at arc length `s`, clamped to the contour. */
function pointAtLength(flat: FlatContour, s: number): Pt {
  const { pts, cum } = flat;
  const target = Math.min(Math.max(s, 0), length(flat));
  let lo = 0;
  let hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo];
  const t = span > 0 ? (target - cum[lo]) / span : 0;
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
}

/** Polyline over arc lengths [from, to], from <= to. */
function slice(flat: FlatContour, from: number, to: number): Pt[] {
  const result: Pt[] = [pointAtLength(flat, from)];
  for (let i = 0; i < flat.cum.length; i++) {
    if (flat.cum[i] > from && flat.cum[i] < to) result.push(flat.pts[i]);
  }
  result.push(pointAtLength(flat, to));
  return result;
}

/**
 * Polyline of a normalized range (SPEC.md §7.3). Without `reversed` the range runs from
 * `start` to `end` in contour direction, wrapping through 0 on a closed contour when
 * end < start; with `reversed` it runs against the contour direction.
 */
export function range(flat: FlatContour, start: number, end: number, reversed = false): Pt[] {
  const pts = rangeWithRepeats(flat, start, end, reversed);
  // Joining two slices repeats the point at the seam of the contour.
  return pts.filter((p, i) => i === 0 || i === pts.length - 1 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

function rangeWithRepeats(flat: FlatContour, start: number, end: number, reversed: boolean): Pt[] {
  const total = length(flat);
  const s = start * total;
  const e = end * total;
  if (!reversed) {
    if (e >= s || !flat.closed) return slice(flat, Math.min(s, e), Math.max(s, e));
    return [...slice(flat, s, total), ...slice(flat, 0, e).slice(1)];
  }
  if (s >= e || !flat.closed) return slice(flat, Math.min(s, e), Math.max(s, e)).reverse();
  return [...slice(flat, 0, s).reverse(), ...slice(flat, e, total).reverse().slice(1)];
}

/** Twice the signed area: positive for a counter-clockwise polygon (y up). */
export function signedArea2(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}

export function isCounterClockwise(flat: FlatContour): boolean {
  return signedArea2(flat.pts) > 0;
}

/**
 * Offset a polyline by `distance` to the left of its direction (y up); negative offsets go right.
 * Offset edges meet in mitred corners; very sharp corners are cut off (bevelled). A polyline whose
 * last point repeats the first is offset as a closed loop.
 */
export function offsetLeft(pts: Pt[], distance: number): Pt[] {
  // Drop repeated points, which have no direction.
  const p = pts.filter((q, i) => i === 0 || q[0] !== pts[i - 1][0] || q[1] !== pts[i - 1][1]);
  if (distance === 0 || p.length < 2) return pts;
  const loop = p.length > 3 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
  const normals = p.slice(1).map((q, i) => {
    const dx = q[0] - p[i][0];
    const dy = q[1] - p[i][1];
    const len = Math.hypot(dx, dy);
    return [-dy / len, dx / len] as Pt;
  });
  const shift = (q: Pt, n: Pt): Pt => [q[0] + n[0] * distance, q[1] + n[1] * distance];
  /** Corner at p[i] between the edges with normals a (incoming) and b (outgoing). */
  const corner = (q: Pt, a: Pt, b: Pt): Pt[] => {
    const cos = a[0] * b[0] + a[1] * b[1];
    if (cos > 1 - 1e-9) return [shift(q, a)];
    const m: Pt = [a[0] + b[0], a[1] + b[1]];
    const scale = 1 / (1 + cos); // mitre length factor: |m| * scale = 1 / cos(θ/2)
    if (cos < -0.875) return [shift(q, a), shift(q, b)]; // sharper than about 150°: bevel
    return [[q[0] + m[0] * distance * scale, q[1] + m[1] * distance * scale]];
  };
  const out: Pt[] = [];
  const last = normals.length - 1;
  out.push(...(loop ? corner(p[0], normals[last], normals[0]) : [shift(p[0], normals[0])]));
  for (let i = 1; i < p.length - 1; i++) out.push(...corner(p[i], normals[i - 1], normals[i]));
  out.push(loop ? out[0] : shift(p[p.length - 1], normals[last]));
  return out;
}

/**
 * Topstitch line for a range of a contour (SPEC.md §8.1): a positive offset lies inside the
 * area a closed contour encloses, or left of an open contour's direction, whichever way the
 * contour runs.
 */
export function topstitchLine(flat: FlatContour, start: number, end: number, offset: number): Pt[] {
  const pts = trimSlivers(range(flat, start, end), length(flat) * SLIVER);
  const sign = flat.closed && !isCounterClockwise(flat) ? -1 : 1;
  return offsetLeft(pts, sign * offset);
}

/**
 * Range ends are rounded in practice, so a range meant to end at a corner can run a hair past it.
 * Offset, that sliver turns the corner and draws a full-width leg, so end segments shorter than
 * this fraction of the contour are dropped.
 */
const SLIVER = 1e-3;

function trimSlivers(pts: Pt[], tolerance: number): Pt[] {
  const seg = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  let p = pts;
  if (p.length > 2 && seg(p[0], p[1]) < tolerance) p = p.slice(1);
  if (p.length > 2 && seg(p[p.length - 2], p[p.length - 1]) < tolerance) p = p.slice(0, -1);
  return p;
}

export function resolveContour(snapshot: SizeSnapshot, ref: ContourRef): Contour | undefined {
  if (ref.property === 'boundary') return snapshot.boundary;
  return snapshot[ref.property]?.[ref.index ?? -1];
}

/**
 * A short line from a boundary vertex into the piece, perpendicular to the outline.
 * Returns undefined if the vertex is not on the boundary.
 */
export function notchTick(boundary: FlatContour, vertexIndex: number, depth: number): [Pt, Pt] | undefined {
  const i = boundary.at.get(vertexIndex);
  if (i === undefined || boundary.pts.length < 3) return undefined;
  const n = boundary.pts.length - (boundary.closed ? 1 : 0);
  const p = boundary.pts[i];
  const prev = boundary.pts[boundary.closed ? (i - 1 + n) % n : Math.max(i - 1, 0)];
  const next = boundary.pts[boundary.closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
  // Perpendicular to the chord through the neighbours, towards the inside.
  const dx = next[0] - prev[0];
  const dy = next[1] - prev[1];
  const len = Math.hypot(dx, dy) || 1;
  const sign = isCounterClockwise(boundary) ? 1 : -1;
  return [p, [p[0] - (dy / len) * depth * sign, p[1] + (dx / len) * depth * sign]];
}

/** Area-weighted centroid of a closed polyline, falling back to the vertex mean. */
export function centroid(pts: Pt[]): Pt {
  const a2 = signedArea2(pts);
  if (Math.abs(a2) < 1e-9) {
    const sum = pts.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
    return [sum[0] / pts.length, sum[1] / pts.length];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
    const cross = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * cross;
    cy += (p[1] + q[1]) * cross;
  }
  return [cx / (3 * a2), cy / (3 * a2)];
}
