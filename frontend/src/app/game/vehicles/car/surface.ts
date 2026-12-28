import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

import { range } from '../../engine/curves';

/**
 * Acabado de una pieza. Viaja en los vértices, así todo el coche es una sola malla
 * con un solo material.
 */
export interface Surface {
  readonly color: string;
  /** De dónde sale el color: fijo, pintura del jugador o color de acento. */
  readonly source: 'fixed' | 'paint' | 'accent';
  readonly roughness: number;
  readonly metalness: number;
  readonly glow: number;
}

const surface = (
  color: string,
  roughness: number,
  metalness = 0,
  glow = 0,
  source: Surface['source'] = 'fixed',
): Surface => ({ color, source, roughness, metalness, glow });

export const SURFACES = {
  paint: surface('#ffffff', 0.3, 0.35, 0, 'paint'),
  accent: surface('#ffffff', 0.3, 0.2, 0, 'accent'),
  glass: surface('#05070c', 0.04),
  gloss: surface('#0b0c10', 0.42, 0.2),
  matte: surface('#040405', 0.95),
  carbon: surface('#15171c', 0.3, 0.45),
  metal: surface('#a9adb8', 0.24, 1),
  exhaustRim: surface('#d9dce6', 0.45, 0.55),
  tailLight: surface('#ff0034', 0.25, 0, 1),
  tailLightDim: surface('#4a0209', 0.12, 0, 0.35),
  headlight: surface('#dfeaff', 0.2, 0, 1.6),
  rubber: surface('#101114', 0.82),
  brakeDisc: surface('#4c4f58', 0.35, 0.9),
} as const;

export type SurfacePicker = (x: number, y: number, z: number) => Surface;

export const SIDES = [-1, 1] as const;
export type Point = readonly [number, number, number];

const SOURCE_CODE = { fixed: 0, paint: 1, accent: 2 } as const;
const DEFAULT_CREASE = Math.PI / 5.5;

/** Malla rectangular a partir de filas con el mismo número de puntos. */
export function createGrid(rows: readonly (readonly Point[])[]): BufferGeometry {
  const columns = rows[0].length;
  const indices: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c;
      const b = a + columns;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(rows.flat(2), 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Asigna el acabado por triángulo. Con `crease` nulo conserva las normales que ya tenga. */
export function dress(
  source: BufferGeometry,
  pick: Surface | SurfacePicker,
  crease: number | null = DEFAULT_CREASE,
): BufferGeometry {
  source.deleteAttribute('uv');
  const geometry = crease === null ? source.toNonIndexed() : toCreasedNormals(source, crease);
  const position = geometry.getAttribute('position');
  const tints = new Float32Array(position.count * 3);
  const finishes = new Float32Array(position.count * 4);
  const color = new Color();
  const centroid = (get: (i: number) => number, i: number) =>
    (get(i) + get(i + 1) + get(i + 2)) / 3;
  for (let i = 0; i < position.count; i += 3) {
    const chosen =
      typeof pick === 'function'
        ? pick(
            centroid((k) => position.getX(k), i),
            centroid((k) => position.getY(k), i),
            centroid((k) => position.getZ(k), i),
          )
        : pick;
    color.set(chosen.color);
    for (let k = i; k < i + 3; k++) {
      color.toArray(tints, k * 3);
      finishes.set(
        [SOURCE_CODE[chosen.source], chosen.roughness, chosen.metalness, chosen.glow],
        k * 4,
      );
    }
  }
  geometry.setAttribute('aTint', new BufferAttribute(tints, 3));
  geometry.setAttribute('aFinish', new BufferAttribute(finishes, 4));
  return geometry;
}

export function box(size: Point, center: Point, finish: Surface, pitch = 0): BufferGeometry {
  return dress(new BoxGeometry(...size).rotateX(pitch).translate(...center), finish);
}

export function strip(
  from: number,
  to: number,
  segments: number,
  point: (x: number) => Point,
): Point[] {
  return range(from, to, segments).map(point);
}
