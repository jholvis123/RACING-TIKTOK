import { BufferGeometry } from 'three';

import { createCurve, mix, range } from '../../engine/curves';
import { createGrid, dress, Point, Surface, SURFACES } from './surface';

const roofHeight = createCurve([
  [-1.78, 0.87],
  [-1.2, 1.045],
  [-0.7, 1.165],
  [-0.2, 1.205],
  [0.15, 1.175],
  [0.55, 1.01],
  [1.08, 0.75],
]);
const cabinWidth = createCurve([
  [-1.78, 0.44],
  [-1.1, 0.63],
  [-0.4, 0.735],
  [0.3, 0.745],
  [1.08, 0.66],
]);

const BELT_LINE = 0.74;
const ROOF_RATIO = 0.7;

/** Cristales, techo y montantes en una sola malla; `segments` es el detalle de cada tramo. */
export function createCabin(segments: number): BufferGeometry {
  const sections = [
    ...range(-1.78, -0.8, segments),
    ...range(-0.74, 0.12, segments),
    ...range(0.18, 1.08, segments),
    -0.46,
    -0.38,
  ].sort((a, b) => a - b);
  return dress(createGrid(sections.map(cabinSection)), cabinFinish, Math.PI / 5);
}

function cabinSection(z: number): Point[] {
  const width = cabinWidth(z);
  const height = roofHeight(z);
  const base = Math.min(BELT_LINE, height - 0.02);
  const roof = width * ROOF_RATIO;
  const half: Point[] = [
    [width, base, z],
    [mix(width, roof, 0.38), mix(base, height, 0.5), z],
    [mix(width, roof, 0.82), mix(base, height, 0.84), z],
    [roof * 0.93, height - 0.022, z],
    [roof * 0.62, height - 0.006, z],
    [0, height, z],
  ];
  const other = half.slice(0, -1).map(([x, y]): Point => [-x, y, z]);
  return [...half, ...other.reverse()];
}

function cabinFinish(x: number, y: number, z: number): Surface {
  const roof = cabinWidth(z) * ROOF_RATIO;
  const onTop = Math.abs(x) < roof * 0.95;
  const isPillar = Math.abs(x) >= roof * 0.86 && y > mix(BELT_LINE, roofHeight(z), 0.45);
  const isRoof = onTop && z > -0.8 && z < 0.15;
  const isButtress = !onTop && z < -0.8;
  if (isRoof || isButtress) return SURFACES.paint;
  if (!onTop && z > -0.47 && z < -0.37) return SURFACES.gloss;
  return isPillar ? SURFACES.paint : SURFACES.glass;
}
