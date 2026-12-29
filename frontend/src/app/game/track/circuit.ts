import { Vector3 } from 'three';

import { TrackPath } from './track-path';
import { ThemeName } from '../theme/theme';

/** Puntos (x, z) en metros. El primero es la línea de salida, a media recta principal. */
const NIGHT_POINTS: readonly (readonly [number, number])[] = [
  [170, 20],
  [170, 110],
  [150, 180],
  [90, 210],
  [30, 180],
  [0, 115],
  [-45, 70],
  [-105, 90],
  [-165, 85],
  [-205, 35],
  [-190, -30],
  [-130, -60],
  [-75, -90],
  [-50, -150],
  [0, -205],
  [75, -220],
  [140, -185],
  [168, -120],
  [170, -50],
];

export type CircuitId = 'ciudad' | 'desierto' | 'montana' | 'nocturno' | 'autopista';

export interface CircuitDefinition {
  readonly id: CircuitId;
  readonly name: string;
  readonly theme: ThemeName;
  readonly points: readonly (readonly [number, number])[];
}

/** Ondas que deforman un óvalo: [lóbulos, metros, giro]. Nunca se cruza consigo mismo. */
type Wave = readonly [number, number, number];

function loop(
  width: number,
  height: number,
  waves: readonly Wave[],
): readonly (readonly [number, number])[] {
  const count = 22;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const bulge = waves.reduce(
      (sum, [n, size, turn]) => sum + size * Math.cos(n * angle + turn),
      0,
    );
    return [Math.cos(angle) * (width + bulge), Math.sin(angle) * (height + bulge)] as const;
  });
}

/** En el orden en que se corren. */
export const CIRCUITS: readonly CircuitDefinition[] = [
  {
    id: 'ciudad',
    name: 'Ciudad Futurista',
    theme: 'neon',
    points: loop(205, 165, [
      [3, 26, 0.4],
      [5, 7, 1],
    ]),
  },
  {
    id: 'desierto',
    name: 'Desierto',
    theme: 'desierto',
    points: loop(235, 150, [
      [2, 24, 1.1],
      [4, 17, 0.2],
    ]),
  },
  {
    id: 'montana',
    name: 'Las Montañas',
    theme: 'montana',
    points: loop(190, 180, [
      [4, 25, 0.9],
      [3, 15, 2],
    ]),
  },
  { id: 'nocturno', name: 'Circuito Nocturno', theme: 'noche', points: NIGHT_POINTS },
  {
    id: 'autopista',
    name: 'Autopista del Futuro',
    theme: 'atardecer',
    points: loop(255, 175, [
      [2, 18, 0.3],
      [3, 11, 1.4],
    ]),
  },
];

export function findCircuit(id: string | null | undefined): CircuitDefinition {
  return CIRCUITS.find((c) => c.id === id) ?? CIRCUITS[3];
}

export function createCircuit(id?: string | null): TrackPath {
  return new TrackPath(findCircuit(id).points.map(([x, z]) => new Vector3(x, 0, z)));
}
