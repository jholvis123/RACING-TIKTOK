import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  LatheGeometry,
  RingGeometry,
  Vector2,
} from 'three';

import { createGrid, dress, Point, Surface, SURFACES } from './surface';

export const WHEELS = [
  { x: 0.83, y: 0.345, z: 1.38, radius: 0.345, width: 0.27, front: true },
  { x: -0.83, y: 0.345, z: 1.38, radius: 0.345, width: 0.27, front: true },
  { x: 0.83, y: 0.37, z: -1.34, radius: 0.37, width: 0.34, front: false },
  { x: -0.83, y: 0.37, z: -1.34, radius: 0.37, width: 0.34, front: false },
] as const;

const TIRE_PROFILE = [
  [0.73, -0.44],
  [0.86, -0.5],
  [0.96, -0.47],
  [1, -0.38],
  [1, -0.1],
  [1, 0.1],
  [1, 0.38],
  [0.96, 0.47],
  [0.86, 0.5],
  [0.73, 0.44],
] as const;

const RIM_PROFILE = [
  [0.735, 0.445],
  [0.75, 0.475],
  [0.7, 0.47],
  [0.66, 0.36],
] as const;

/** Rueda de radio y ancho 1, con la cara exterior hacia +X. */
export function createWheel(): BufferGeometry[] {
  const tread = (x: number): Surface => (Math.abs(x) < 0.03 ? SURFACES.matte : SURFACES.rubber);
  const faceOut = (geometry: BufferGeometry, x: number) =>
    geometry.rotateY(Math.PI / 2).translate(x, 0, 0);
  return [
    dress(lathe(TIRE_PROFILE), tread, Math.PI / 4),
    dress(lathe(RIM_PROFILE), SURFACES.metal),
    dress(faceOut(new CircleGeometry(0.68, 18), 0.1), SURFACES.matte),
    dress(faceOut(new RingGeometry(0.28, 0.56, 18), 0.13), SURFACES.brakeDisc),
    ...Array.from({ length: 10 }, (_, i) => createSpoke(i)),
    dress(
      new CylinderGeometry(0.075, 0.1, 0.1, 6).rotateZ(-Math.PI / 2).translate(0.29, 0, 0),
      SURFACES.accent,
    ),
  ];
}

/** Cilindros fijos para coches lejanos. */
export function createStaticWheels(): BufferGeometry[] {
  return WHEELS.map(({ x, y, z, radius, width }) =>
    dress(
      new CylinderGeometry(radius, radius, width, 8).rotateZ(Math.PI / 2).translate(x, y, z),
      SURFACES.rubber,
    ),
  );
}

function lathe(profile: readonly (readonly [number, number])[]): BufferGeometry {
  return new LatheGeometry(
    profile.map(([radius, x]) => new Vector2(radius, x)),
    22,
  ).rotateZ(-Math.PI / 2);
}

/** Cinco radios dobles, cóncavos hacia el buje. */
function createSpoke(index: number): BufferGeometry {
  const direction = (Math.floor(index / 2) / 5) * Math.PI * 2;
  const sign = index % 2 ? 1 : -1;
  const outer = direction + sign * 0.17;
  const hub = direction + sign * 0.05;
  const point = (radius: number, angle: number, x: number, offset: number): Point => [
    x,
    radius * Math.cos(angle) - offset * Math.sin(angle),
    radius * Math.sin(angle) + offset * Math.cos(angle),
  ];
  return dress(
    createGrid([
      [point(0.12, hub, 0.2, -0.075), point(0.7, outer, 0.38, -0.06)],
      [point(0.12, hub, 0.27, -0.045), point(0.7, outer, 0.455, -0.035)],
      [point(0.12, hub, 0.27, 0.045), point(0.7, outer, 0.455, 0.035)],
      [point(0.12, hub, 0.2, 0.075), point(0.7, outer, 0.38, 0.06)],
    ]),
    SURFACES.metal,
  );
}
