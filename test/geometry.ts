import { describe, expect, it } from 'vitest';
import { centroid, flatten, isCounterClockwise, notchTick, range, topstitchLine } from '../src/geometry.js';
import { contour, polygon, SQUARE_CCW, SQUARE_CW } from './helpers.js';

const square = (pts: Array<[number, number]>) => {
  const { vertices, boundary } = polygon(pts);
  return flatten(boundary, vertices);
};

describe('flatten', () => {
  it('closes a closed contour and measures its length', () => {
    const flat = square(SQUARE_CCW);
    expect(flat.pts).toHaveLength(5);
    expect(flat.cum.at(-1)).toBe(400);
  });

  it('samples cubic segments', () => {
    const vertices = [0, 0, 0, 100, 100, 100, 100, 0];
    const flat = flatten({ start: 0, closed: false, segments: [{ type: 'cubic', c1: 1, c2: 2, to: 3 }] }, vertices);
    expect(flat.pts.length).toBeGreaterThan(10);
    expect(flat.pts.at(-1)).toEqual([100, 0]);
    // The curve bulges towards its control points but stays below them.
    const top = Math.max(...flat.pts.map((p) => p[1]));
    expect(top).toBeGreaterThan(50);
    expect(top).toBeLessThan(100);
  });
});

describe('orientation', () => {
  it('detects counter-clockwise and clockwise boundaries', () => {
    expect(isCounterClockwise(square(SQUARE_CCW))).toBe(true);
    expect(isCounterClockwise(square(SQUARE_CW))).toBe(false);
  });
});

describe('range (SPEC.md §7.3)', () => {
  const flat = square(SQUARE_CCW);

  it('runs from start to end in contour direction', () => {
    expect(range(flat, 0, 0.25)).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });

  it('wraps through 0 on a closed contour when end < start', () => {
    const pts = range(flat, 0.75, 0.25);
    expect(pts[0]).toEqual([0, 100]);
    expect(pts.at(-1)).toEqual([100, 0]);
    expect(pts).toContainEqual([0, 0]);
  });

  it('runs against the contour direction when reversed', () => {
    expect(range(flat, 0.25, 0, true)).toEqual([
      [100, 0],
      [0, 0],
    ]);
  });

  it('wraps through 0 when reversed and start < end (the back seam of the spec example)', () => {
    const pts = range(flat, 0, 0.75, true);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts.at(-1)).toEqual([0, 100]);
    expect(pts).toHaveLength(2);
  });

  it('interpolates inside a segment', () => {
    expect(range(flat, 0.125, 0.125)).toEqual([
      [50, 0],
      [50, 0],
    ]);
  });
});

describe('topstitchLine (SPEC.md §8.1)', () => {
  // The bottom edge of the square, offset by 10: inside means y = 10 whichever way the boundary runs.
  it('puts a positive offset inside a counter-clockwise boundary', () => {
    const pts = topstitchLine(square(SQUARE_CCW), 0, 0.25, 10);
    pts.forEach((p) => expect(p[1]).toBeCloseTo(10));
  });

  it('puts a positive offset inside a clockwise boundary', () => {
    // SQUARE_CW runs (0,100) → (100,100) → (100,0) → (0,0): the bottom edge is 0.5–0.75.
    const pts = topstitchLine(square(SQUARE_CW), 0.5, 0.75, 10);
    pts.forEach((p) => expect(p[1]).toBeCloseTo(10));
  });

  it('puts a negative offset outside', () => {
    const pts = topstitchLine(square(SQUARE_CCW), 0, 0.25, -10);
    pts.forEach((p) => expect(p[1]).toBeCloseTo(-10));
  });

  it('ignores a range that runs a hair past the corner (rounded ends)', () => {
    // 0.25001 ends 0.04 into the right edge; offset, that would draw a 10-unit leg up the side.
    const pts = topstitchLine(square(SQUARE_CCW), 0.99999, 0.25001, 10);
    pts.forEach((p) => expect(p[1]).toBeCloseTo(10));
    expect(pts).toHaveLength(2);
  });

  it('puts a positive offset left of an open contour', () => {
    const flat = flatten(contour(0, [1]), [0, 0, 100, 0]);
    topstitchLine(flat, 0, 1, 10).forEach((p) => expect(p[1]).toBeCloseTo(10));
  });
});

describe('notchTick', () => {
  it('points into the piece for both directions', () => {
    const cases: Array<[Array<[number, number]>, number]> = [
      [
        [
          [0, 0],
          [50, 0],
          [100, 0],
          [100, 100],
          [0, 100],
        ],
        1,
      ],
      [
        [
          [0, 100],
          [100, 100],
          [100, 0],
          [50, 0],
          [0, 0],
        ],
        3,
      ],
    ];
    for (const [pts, index] of cases) {
      const tick = notchTick(square(pts), index, 5);
      expect(tick?.[0]).toEqual([50, 0]);
      expect(tick?.[1][1]).toBeCloseTo(5);
    }
  });

  it('ignores vertices that are not on the boundary', () => {
    expect(notchTick(square(SQUARE_CCW), 99, 5)).toBeUndefined();
  });
});

describe('centroid', () => {
  it('finds the centre of a square in either direction', () => {
    expect(centroid(SQUARE_CCW)).toEqual([50, 50]);
    expect(centroid(SQUARE_CW)).toEqual([50, 50]);
  });
});
