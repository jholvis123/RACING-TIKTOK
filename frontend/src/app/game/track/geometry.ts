import { BoxGeometry, BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function box(
  size: readonly [number, number, number],
  center: readonly [number, number, number],
): BoxGeometry {
  return new BoxGeometry(...size).translate(...center);
}

/** Une las piezas en una malla y libera las originales. */
export function mergeAll(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}
