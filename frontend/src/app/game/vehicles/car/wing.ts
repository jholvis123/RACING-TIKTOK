import { BufferGeometry } from 'three';

import { createPlate } from './rear';
import { createGrid, dress, Point, SIDES, strip, SURFACES } from './surface';

const HEIGHT = 1.27;
const Z = -2.13;
const HALF_SPAN = 0.93;

const PROFILE = [
  [0.17, 0],
  [0.08, 0.026],
  [-0.04, 0.034],
  [-0.17, 0.052],
  [-0.175, 0.04],
  [-0.04, -0.002],
  [0.08, -0.018],
  [0.17, 0],
] as const;

/** Alerón con labio del color de acento, placas laterales y soportes de cuello de cisne. */
export function createWing(segments: number): BufferGeometry[] {
  const row = ([dz, dy]: readonly [number, number]): Point[] =>
    strip(-HALF_SPAN, HALF_SPAN, segments, (x) => {
      const k = Math.abs(x) / HALF_SPAN;
      const y = HEIGHT + dy - 0.05 * k ** 3 + 0.012 * Math.cos(k * Math.PI);
      return [x, y, Z + dz + 0.07 * k * k];
    });
  return [
    dress(createGrid(PROFILE.map(row)), SURFACES.carbon, Math.PI / 4),
    dress(createGrid([row([-0.182, 0.056]), row([-0.184, 0.03])]), SURFACES.accent),
    ...SIDES.flatMap((side) => [
      createPlate(END_PLATE, 0.022, side * 0.94, SURFACES.paint),
      createPlate(SUPPORT, 0.026, side * 0.46, SURFACES.gloss),
    ]),
  ];
}

const END_PLATE = [
  [1.86, 1.27],
  [2.0, 1.33],
  [2.29, 1.35],
  [2.31, 1.14],
  [2.2, 1.1],
  [1.98, 1.14],
] as const;

const SUPPORT = [
  [1.75, 0.86],
  [1.98, 0.86],
  [2.03, 1.1],
  [2.05, 1.24],
  [2.19, 1.3],
  [2.17, 1.35],
  [2.02, 1.34],
  [1.93, 1.26],
  [1.88, 1.08],
] as const;
