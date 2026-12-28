import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { VEHICLE } from '../config/scene-config';
import { createLoft } from './loft';

/** Piezas del deportivo, agrupadas por material. El frente mira a +Z; unidades en metros. */
export interface SportsCarGeometry {
  readonly paint: BufferGeometry;
  readonly glass: BufferGeometry;
  readonly trim: BufferGeometry;
  readonly lights: BufferGeometry;
  readonly wheel: BufferGeometry;
  /** Todo menos la pintura en una sola malla, para coches lejanos. */
  readonly farDetails: BufferGeometry;
}

export const WHEEL_POSITIONS = [
  { x: 0.9, z: 1.42, front: true },
  { x: -0.9, z: 1.42, front: true },
  { x: 0.9, z: -1.38, front: false },
  { x: -0.9, z: -1.38, front: false },
] as const;

export const EXHAUST_POSITIONS = [
  { x: 0.36, y: 0.37, z: -2.32 },
  { x: -0.36, y: 0.37, z: -2.32 },
] as const;

export function createSportsCarGeometry(): SportsCarGeometry {
  const glass = tint(createCabin(), '#0a0d16');
  const trim = createTrim();
  const lights = createLights();
  const wheel = createWheel();
  const wheels = WHEEL_POSITIONS.map(({ x, z }) =>
    wheel.clone().translate(x, VEHICLE.wheelRadius, z),
  );
  const farDetails = merge([glass.clone(), trim.clone(), lights.clone(), ...wheels]);
  return { paint: createPaintedBody(), glass, trim, lights, wheel, farDetails };
}

function createPaintedBody(): BufferGeometry {
  const hull = createLoft([
    { z: -2.26, halfWidth: 0.86, bottom: 0.4, top: 0.82, taper: 0.92 },
    { z: -2.08, halfWidth: 0.96, bottom: 0.27, top: 0.93, taper: 0.86 },
    { z: -1.4, halfWidth: 1.0, bottom: 0.18, top: 0.94, taper: 0.82 },
    { z: -0.7, halfWidth: 0.94, bottom: 0.16, top: 0.87, taper: 0.84 },
    { z: 0.3, halfWidth: 0.92, bottom: 0.16, top: 0.81, taper: 0.84 },
    { z: 1.0, halfWidth: 0.96, bottom: 0.16, top: 0.78, taper: 0.82 },
    { z: 1.45, halfWidth: 0.98, bottom: 0.18, top: 0.74, taper: 0.8 },
    { z: 2.0, halfWidth: 0.91, bottom: 0.2, top: 0.58, taper: 0.8 },
    { z: 2.28, halfWidth: 0.74, bottom: 0.25, top: 0.45, taper: 0.82 },
  ]);
  const roof = createLoft([
    { z: -1.0, halfWidth: 0.5, bottom: 1.05, top: 1.12, taper: 0.9 },
    { z: -0.6, halfWidth: 0.58, bottom: 1.1, top: 1.21, taper: 0.88 },
    { z: -0.1, halfWidth: 0.59, bottom: 1.12, top: 1.235, taper: 0.88 },
    { z: 0.3, halfWidth: 0.55, bottom: 1.08, top: 1.17, taper: 0.88 },
  ]);
  const spoiler = box(1.84, 0.05, 0.36, 0, 1.2, -2.06);
  const endPlates = [-1, 1].map((side) => box(0.04, 0.22, 0.42, side * 0.92, 1.16, -2.06));
  const mirrors = [-1, 1].map((side) => box(0.2, 0.12, 0.14, side * 0.98, 0.95, 0.55));
  const merged = merge([hull, roof, spoiler, ...endPlates, ...mirrors]);
  merged.computeBoundingSphere();
  return merged;
}

function createCabin(): BufferGeometry {
  return createLoft([
    { z: -1.7, halfWidth: 0.6, bottom: 0.86, top: 0.93, taper: 0.9 },
    { z: -0.95, halfWidth: 0.74, bottom: 0.82, top: 1.13, taper: 0.74 },
    { z: -0.25, halfWidth: 0.78, bottom: 0.79, top: 1.2, taper: 0.74 },
    { z: 0.3, halfWidth: 0.77, bottom: 0.77, top: 1.14, taper: 0.74 },
    { z: 1.12, halfWidth: 0.68, bottom: 0.72, top: 0.79, taper: 0.9 },
  ]);
}

function createTrim(): BufferGeometry {
  const black = '#0c0d12';
  const metal = '#8b90a0';
  const arches = WHEEL_POSITIONS.map(({ x, z }) =>
    new CylinderGeometry(0.42, 0.42, 0.24, 20)
      .rotateZ(Math.PI / 2)
      .translate(Math.sign(x) * 0.895, 0.38, z),
  );
  const fins = [-0.45, -0.15, 0.15, 0.45].map((x) => box(0.03, 0.18, 0.34, x, 0.27, -2.2));
  const posts = [-0.55, 0.55].map((x) => box(0.05, 0.3, 0.16, x, 1.04, -2.02));
  const skirts = [-1, 1].map((side) => box(0.08, 0.1, 2.0, side * 0.95, 0.17, 0));
  const intakes = [-0.52, 0.52].map((x) => box(0.4, 0.12, 0.1, x, 0.31, 2.22));
  const pipes = EXHAUST_POSITIONS.map(({ x, y }) =>
    new CylinderGeometry(0.075, 0.075, 0.18, 12).rotateX(Math.PI / 2).translate(x, y, -2.26),
  );
  return merge([
    ...arches.map((part) => tint(part, black)),
    tint(box(1.5, 0.2, 0.3, 0, 0.29, -2.14), black),
    tint(box(1.7, 0.05, 0.3, 0, 0.19, 2.14), black),
    tint(box(1.56, 0.16, 0.03, 0, 0.71, -2.265), black),
    ...[...fins, ...posts, ...skirts, ...intakes].map((part) => tint(part, black)),
    ...pipes.map((part) => tint(part, metal)),
  ]);
}

function createLights(): BufferGeometry {
  const tail = [
    box(1.5, 0.05, 0.03, 0, 0.73, -2.285),
    ...[-0.6, 0.6].map((x) => box(0.3, 0.1, 0.03, x, 0.69, -2.285)),
  ];
  const head = [-1, 1].map((side) =>
    box(0.36, 0.06, 0.16, 0, 0, 0)
      .rotateY(side * 0.45)
      .translate(side * 0.6, 0.53, 2.12),
  );
  return merge([
    ...tail.map((part) => tint(part, '#ff1f3a')),
    ...head.map((part) => tint(part, '#f2f7ff')),
  ]);
}

function createWheel(): BufferGeometry {
  const radius = VEHICLE.wheelRadius;
  const lay = (part: BufferGeometry) => part.rotateZ(Math.PI / 2);
  const spokes = Array.from({ length: 5 }, (_, i) =>
    new BoxGeometry(0.3, 0.42, 0.055).rotateX((i / 5) * Math.PI),
  );
  return merge([
    tint(lay(new CylinderGeometry(radius, radius, 0.28, 24)), '#111216'),
    tint(lay(new CylinderGeometry(0.235, 0.235, 0.286, 20)), '#23252e'),
    tint(
      new TorusGeometry(0.235, 0.018, 6, 24).rotateY(Math.PI / 2).translate(0.14, 0, 0),
      '#c9cedb',
    ),
    tint(
      new TorusGeometry(0.235, 0.018, 6, 24).rotateY(Math.PI / 2).translate(-0.14, 0, 0),
      '#c9cedb',
    ),
    ...spokes.map((spoke) => tint(spoke, '#c9cedb')),
  ]);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry {
  return new BoxGeometry(w, h, d).translate(x, y, z);
}

function tint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const color = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const values = Array.from({ length: count }, () => [color.r, color.g, color.b]).flat();
  geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
  return geometry;
}

/** Fusiona y libera las piezas de origen. */
function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const plain = parts.map((part) => {
    const flat = part.index ? part.toNonIndexed() : part;
    flat.deleteAttribute('uv');
    return flat;
  });
  const merged = mergeGeometries(plain);
  if (!merged) {
    throw new Error('Las piezas del vehículo tienen atributos incompatibles.');
  }
  return merged;
}
