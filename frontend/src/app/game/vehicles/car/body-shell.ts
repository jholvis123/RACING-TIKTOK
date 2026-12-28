import { BufferGeometry, CircleGeometry, Float32BufferAttribute, Vector3 } from 'three';

import { range } from '../../engine/curves';
import {
  DECK_RATIO,
  deck,
  flank,
  halfWidth,
  lowerEdge,
  NOSE_Z,
  shoulder,
  sweep,
  TAIL_Z,
  WHEEL_ARCHES,
} from './body-shape';
import { createGrid, dress, Point, SIDES, SURFACES } from './surface';

export interface ShellDetail {
  /** Cortes a lo largo de cola, puertas y morro. */
  readonly sections: readonly [number, number, number];
  readonly archSegments: number;
  /** Divisiones del costado y de la cubierta en cada mitad. */
  readonly rows: number;
}

export const FULL_SHELL: ShellDetail = { sections: [3, 9, 6], archSegments: 10, rows: 7 };
export const FAR_SHELL: ShellDetail = { sections: [1, 2, 2], archSegments: 4, rows: 2 };

const EPSILON = 0.004;

export function createBodyShell(detail: ShellDetail): BufferGeometry {
  const { rows } = detail;
  const normals: number[] = [];
  const grid = createGrid(
    sectionPositions(detail).map((z) => {
      const profile = halfProfile(z, rows);
      const profileNormals = halfNormals(z, rows);
      normals.push(...mirror(profileNormals).flat());
      return mirror(profile);
    }),
  );
  // Normales derivadas de las curvas, no de los triángulos: el reflejo fluye sin facetas.
  grid.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  orientFaces(grid);
  return dress(grid, SURFACES.paint, null);
}

/** Aleta, labio y forro del paso de rueda: el hueco es real. */
export function createWheelArches(segments = 16): BufferGeometry[] {
  return WHEEL_ARCHES.flatMap((arch) =>
    SIDES.flatMap((side) => {
      const inner = arch.z > 0 ? 0.66 : 0.6;
      const ring = (radius: number, offset: number, fixedX?: number): Point[] =>
        range(-0.06, 1.06, segments).map((t) => {
          const y = arch.y + radius * Math.sin(t * Math.PI);
          const z = arch.z + radius * Math.cos(t * Math.PI);
          const x = fixedX ?? flank(Math.max(y, 0.2), z) + offset;
          return [side * x, y, sweep(halfWidth(z), z)];
        });
      const { radius } = arch;
      return [
        dress(
          createGrid([
            ring(radius + 0.045, 0.002),
            ring(radius + 0.03, 0.028),
            ring(radius - 0.004, 0.03),
          ]),
          SURFACES.carbon,
        ),
        dress(
          createGrid([ring(radius - 0.004, 0.03), ring(radius - 0.004, 0, inner)]),
          SURFACES.matte,
        ),
        dress(
          new CircleGeometry(radius, 14)
            .rotateY(Math.PI / 2)
            .translate(side * (inner + 0.01), arch.y, arch.z),
          SURFACES.matte,
        ),
      ];
    }),
  );
}

function sectionPositions({ sections, archSegments }: ShellDetail): number[] {
  const arches = WHEEL_ARCHES.flatMap(({ z, radius }) => [
    ...range(0, 1, archSegments).map((t) => z + radius * Math.cos(t * Math.PI)),
    z - radius - 0.006,
    z + radius + 0.006,
  ]);
  return [
    ...range(TAIL_Z, -1.8, sections[0]),
    ...range(-0.88, 0.95, sections[1]),
    ...range(1.81, NOSE_Z, sections[2]),
    ...arches,
  ].sort((a, b) => a - b);
}

/** Media sección, del bajo de la puerta al eje central. */
function halfProfile(z: number, rows: number): Point[] {
  const flankPoints = range(lowerEdge(z), shoulder(z), rows).map((y) => flankPoint(y, z));
  const deckPoints = range(halfWidth(z) * DECK_RATIO, 0, rows)
    .slice(1)
    .map((x) => deckPoint(x, z));
  return [...flankPoints, ...deckPoints];
}

function halfNormals(z: number, rows: number): Point[] {
  const top = shoulder(z);
  const edge = halfWidth(z) * DECK_RATIO;
  const side = range(lowerEdge(z), top, rows).map((y) => flankNormal(Math.min(y, top - 0.012), z));
  const upper = range(edge, 0, rows)
    .slice(1)
    .map((x) => deckNormal(Math.max(0.006, x), z));
  const [, centerY, centerZ] = upper[rows - 1];
  upper[rows - 1] = [0, centerY, centerZ];
  const seam = deckNormal(edge - 0.012, z);
  side[rows] = normalize(side[rows].map((c, i) => c + seam[i]));
  return [...side, ...upper];
}

const flankPoint = (y: number, z: number): Point => {
  const x = flank(y, z);
  return [x, y, sweep(x, z)];
};
const deckPoint = (x: number, z: number): Point => [x, deck(x, z), sweep(x, z)];

function flankNormal(y: number, z: number): Point {
  return crossDifference(
    flankPoint(y + EPSILON, z),
    flankPoint(y - EPSILON, z),
    flankPoint(y, z + EPSILON),
    flankPoint(y, z - EPSILON),
  );
}

function deckNormal(x: number, z: number): Point {
  return crossDifference(
    deckPoint(x, z + EPSILON),
    deckPoint(x, z - EPSILON),
    deckPoint(x + EPSILON, z),
    deckPoint(x - EPSILON, z),
  );
}

function crossDifference(a1: Point, a0: Point, b1: Point, b0: Point): Point {
  const a = new Vector3(...a1).sub(new Vector3(...a0));
  const b = new Vector3(...b1).sub(new Vector3(...b0));
  return a.cross(b).normalize().toArray();
}

function normalize(vector: readonly number[]): Point {
  return new Vector3()
    .fromArray(vector as number[])
    .normalize()
    .toArray();
}

function mirror(half: readonly Point[]): Point[] {
  const other = half.slice(0, -1).map(([x, y, z]): Point => [-x, y, z]);
  return [...half, ...other.reverse()];
}

/** El giro de cada cara debe coincidir con su normal, o la pintura se ilumina al revés. */
function orientFaces(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.index!;
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    const [ia, ib, ic] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib).sub(a);
    c.fromBufferAttribute(position, ic).sub(a);
    if (b.cross(c).dot(n.fromBufferAttribute(normal, ia)) < 0) {
      index.setX(i + 1, ic);
      index.setX(i + 2, ib);
    }
  }
}

export function flankPatch(
  side: number,
  zs: readonly number[],
  heightAt: (column: number, t: number) => number,
): Point[][] {
  return range(0, 1, 3).map((t) =>
    zs.map((z, column) => {
      const y = heightAt(column, t);
      return [side * (flank(y, z) + 0.006), y, z];
    }),
  );
}
