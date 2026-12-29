import { DirectionalLight, Vector3 } from 'three';

import { Theme } from '../theme/theme';

const DISTANCE = 90;

/** Sol o luna con sombras en un cuadrado de `range` metros a cada lado de su objetivo. */
export function createSunLight(theme: Theme, range: number, mapSize: number): DirectionalLight {
  const sun = new DirectionalLight(theme.sunColor, theme.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mapSize);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const { camera } = sun.shadow;
  camera.left = camera.bottom = -range;
  camera.right = camera.top = range;
  camera.near = 1;
  camera.far = 190;
  return sun;
}

/** Avanza a saltos de varios téxeles para que los bordes de las sombras no tiemblen. */
export function aimSunLight(sun: DirectionalLight, direction: Vector3, x: number, z: number): void {
  const { camera, mapSize } = sun.shadow;
  const step = ((camera.right * 2) / mapSize.x) * 8;
  sun.target.position.set(Math.round(x / step) * step, 0, Math.round(z / step) * step);
  sun.position.copy(sun.target.position).addScaledVector(direction, DISTANCE);
}
