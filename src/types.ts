/**
 * Types for Open Pattern Format (OPF) documents, version 0.5.0.
 *
 * They follow the normative JSON Schema at https://open-patterns.org/schema/opf-0.5.0.json
 * (SPEC.md §10). Version 0.4.0 documents are a subset and use the same types.
 */

/** The OPF versions this package reads. */
export const SUPPORTED_VERSIONS = ['0.4.0', '0.5.0'] as const;

export type Unit = 'mm' | 'inch';

export interface Asset {
  authoringTool: string;
  authoringToolVersion: string;
  authoringVendor: string;
  creationDate: string;
  creationTime: string;
  unit: Unit;
}

export interface Style {
  name: string;
  baseSize: string;
}

/** A straight run through one or more vertices, or one cubic Bézier segment (SPEC.md §6). */
export type ContourSegment = { type: 'lines'; to: number[] } | { type: 'cubic'; c1: number; c2: number; to: number };

export interface Contour {
  start: number;
  closed: boolean;
  segments: ContourSegment[];
}

export type NotchType = 'v-slit' | 't' | 'castle' | 'check' | 'u';

export interface Notch {
  vertex: number;
  type: NotchType;
}

export interface Position {
  x: number;
  y: number;
}

export interface TextAnnotation {
  text: string;
  position?: Position;
  height?: number;
  rotation?: number;
  source?: string;
}

export interface QualityValidation {
  boundary?: Contour[];
  internalLines?: Contour[];
  internalCutouts?: Contour[];
  sewLines?: Contour[];
}

/** The geometry of one piece in one size (SPEC.md §5.2). */
export interface SizeSnapshot {
  /** Flat vertex pool: [x0, y0, x1, y1, …], y up. */
  vertices: number[];
  boundary: Contour;
  internalLines: Contour[];
  internalCutouts: Contour[];
  sewLines: Contour[];
  stripeReferences: Contour[];
  plaidReferences: Contour[];
  gradeReferences: Contour[];
  grainLine?: Contour;
  mirrorLine?: Contour;
  turnPoints: number[];
  curvePoints: number[];
  drillHoles: number[];
  notches: Notch[];
  annotations: TextAnnotation[];
  qualityValidation?: QualityValidation;
}

/** Where a classification or seam comes from (SPEC.md §9.5). */
export type Source = 'authored' | 'derived' | 'inferred';

export interface PieceClassification {
  group: string;
  role?: string;
  attributes?: Record<string, string>;
  source: Source;
  confidence?: number;
}

export interface GarmentClassification {
  category?: string;
  attributes?: Record<string, string>;
  source: Source;
  confidence?: number;
}

export interface Garment {
  id: string;
  name?: string;
  classification?: GarmentClassification;
}

export interface Piece {
  id?: string;
  name: string;
  sizes: Record<string, SizeSnapshot>;
  garment?: string;
  classification?: PieceClassification;
}

export type ContourProperty = 'boundary' | 'sewLines' | 'internalLines' | 'internalCutouts';

export interface ContourRef {
  property: ContourProperty;
  /** Required for every property except `boundary`. */
  index?: number;
}

export interface SeamSide {
  /** A piece `id`, or a piece `name` for pieces without `id`. */
  piece: string;
  contour: ContourRef;
  start: number;
  end: number;
  reversed?: boolean;
}

export interface Seam {
  name?: string;
  first: SeamSide;
  second: SeamSide;
  fold?: { angle?: number; strength?: number };
  turned?: boolean;
  source?: Source;
  confidence?: number;
}

export interface TopstitchTarget {
  piece: string;
  contour?: ContourRef;
  start?: number;
  end?: number;
}

export interface Topstitch {
  name?: string;
  target?: TopstitchTarget;
  /** Distance from the target contour; positive is towards the inside (SPEC.md §8.1). */
  offset?: number;
  extendStart?: boolean;
  extendEnd?: boolean;
  corner?: Record<string, unknown>;
  placement?: string;
  style?: string;
}

export interface TopstitchStyle {
  id: string;
  name?: string;
  modelType?: number;
}

/** An OPF document (SPEC.md §4). */
export interface OpfDocument {
  version: string;
  asset: Asset;
  style: Style;
  sizes: string[];
  taxonomy?: string;
  garments?: Garment[];
  pieces: Piece[];
  sewing?: Seam[];
  topstitching?: Topstitch[];
  topstitchStyles?: TopstitchStyle[];
}
