import { Vector3 } from 'three';

import { TrackPath } from './track-path';

/** Puntos (x, z) en metros. El primero es la línea de salida, a media recta principal. */
const CONTROL_POINTS: readonly (readonly [number, number])[] = [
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

export function createCircuit(): TrackPath {
  return new TrackPath(CONTROL_POINTS.map(([x, z]) => new Vector3(x, 0, z)));
}
