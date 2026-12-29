import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { mergeAll } from '../track/geometry';

type Triple = readonly [number, number, number];

/** Medidas en metros de un personaje de 1,75: cabeza grande y piernas cortas. */
export const BODY = {
  hip: 0.52,
  hipSpread: 0.16,
  shoulder: 1.06,
  shoulderSpread: 0.41,
  neck: 1.12,
  height: 1.78,
} as const;

function block(size: Triple, center: Triple, radius = 0.07): BufferGeometry {
  return new RoundedBoxGeometry(...size, 2, Math.min(radius, ...size.map((s) => s / 2.05)))
    .toNonIndexed()
    .translate(...center);
}

/** Pinta una pieza; al dibujar, su color se multiplica por el de cada personaje. */
function paint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const { r, g, b } = new Color(hex);
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors.set([r, g, b], i);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

const white = (...parts: BufferGeometry[]) => mergeAll(parts.map((part) => paint(part, '#ffffff')));
const painted = (...parts: (readonly [BufferGeometry, string])[]) =>
  mergeAll(parts.map(([part, color]) => paint(part, color)));

const cylinder = (top: number, bottom: number, height: number, center: Triple, sides = 10) =>
  new CylinderGeometry(top, bottom, height, sides).translate(...center);

/**
 * Piezas de un personaje. Las que se mueven tienen su origen en la articulación; las de la cabeza,
 * en el cuello.
 */
export const CHARACTER_PARTS = {
  torso: () => white(block([0.6, 0.6, 0.36], [0, 0.83, 0], 0.1)),
  belt: () => painted([block([0.62, 0.1, 0.38], [0, 0.58, 0], 0.03), '#3a2c22']),
  leg: () => white(block([0.25, 0.46, 0.28], [0, -0.21, 0])),
  shoe: () => painted([block([0.27, 0.13, 0.38], [0, -0.45, 0.04], 0.05), '#e8e8ec']),
  arm: () => white(block([0.2, 0.36, 0.22], [0, -0.16, 0])),
  hand: () => white(block([0.18, 0.17, 0.19], [0, -0.4, 0], 0.07)),
  head: () => white(block([0.68, 0.6, 0.6], [0, 0.34, 0], 0.16)),
  eyes: () =>
    painted(
      [block([0.09, 0.15, 0.03], [-0.15, 0.33, 0.3], 0.02), '#17131a'],
      [block([0.09, 0.15, 0.03], [0.15, 0.33, 0.3], 0.02), '#17131a'],
      [block([0.035, 0.05, 0.02], [-0.13, 0.37, 0.317], 0.01), '#ffffff'],
      [block([0.035, 0.05, 0.02], [0.17, 0.37, 0.317], 0.01), '#ffffff'],
      [block([0.13, 0.03, 0.02], [0, 0.17, 0.305], 0.01), '#8a3a3a'],
    ),
  glowingEyes: () =>
    white(
      block([0.13, 0.09, 0.05], [-0.15, 0.34, 0.3], 0.02),
      block([0.13, 0.09, 0.05], [0.15, 0.34, 0.3], 0.02),
    ),
  jaw: () => painted([block([0.4, 0.09, 0.05], [0, 0.13, 0.295], 0.02), '#2a1414']),
  shortHair: () =>
    white(
      block([0.74, 0.24, 0.66], [0, 0.6, -0.02], 0.1),
      block([0.74, 0.34, 0.2], [0, 0.4, -0.25], 0.08),
      block([0.3, 0.12, 0.1], [-0.17, 0.52, 0.3], 0.04),
    ),
  ponytail: () =>
    white(
      block([0.74, 0.22, 0.66], [0, 0.61, -0.02], 0.1),
      block([0.74, 0.42, 0.2], [0, 0.37, -0.25], 0.08),
      block([0.24, 0.5, 0.22], [0, 0.3, -0.45], 0.1),
      block([0.5, 0.12, 0.1], [0.08, 0.53, 0.3], 0.04),
    ),
  spikes: () =>
    white(
      block([0.72, 0.16, 0.64], [0, 0.6, 0], 0.07),
      ...[-0.24, 0, 0.24].flatMap((x) =>
        [-0.18, 0.08].map((z) =>
          new ConeGeometry(0.13, 0.3, 5).rotateX(z * 1.4).translate(x, 0.76, z),
        ),
      ),
    ),
  cap: () =>
    white(
      new SphereGeometry(0.38, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.75, 0.92)
        .translate(0, 0.55, 0),
      block([0.5, 0.05, 0.3], [0, 0.57, 0.4], 0.02),
    ),
  helmet: () =>
    white(
      new SphereGeometry(0.43, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.82, 1)
        .translate(0, 0.48, 0),
      cylinder(0.45, 0.47, 0.08, [0, 0.48, 0], 12),
    ),
  cross: () =>
    painted(
      [block([0.44, 0.44, 0.24], [0, 0.86, -0.3], 0.07), '#e0303a'],
      [block([0.26, 0.08, 0.02], [0, 0.86, -0.425], 0.01), '#ffffff'],
      [block([0.08, 0.26, 0.02], [0, 0.86, -0.425], 0.01), '#ffffff'],
    ),
  backpack: () =>
    white(
      block([0.46, 0.46, 0.24], [0, 0.85, -0.3], 0.08),
      block([0.34, 0.2, 0.1], [0, 0.76, -0.45], 0.05),
    ),
  glove: () => white(block([0.27, 0.26, 0.29], [0, -0.42, 0.02], 0.11)),
  pistol: () =>
    painted(
      [block([0.08, 0.11, 0.34], [0, -0.4, 0.2], 0.02), '#4a4f5a'],
      [block([0.07, 0.18, 0.09], [0, -0.48, 0.08], 0.02), '#2a2d34'],
    ),
  shotgun: () =>
    painted(
      [block([0.09, 0.12, 0.44], [0, -0.4, 0.1], 0.02), '#7a4a28'],
      [block([0.05, 0.06, 0.6], [-0.035, -0.37, 0.6], 0.02), '#3a3e48'],
      [block([0.05, 0.06, 0.6], [0.035, -0.37, 0.6], 0.02), '#3a3e48'],
    ),
  cannon: () =>
    painted(
      [cylinder(0.13, 0.13, 0.95, [0, 0, 0], 10).rotateX(1.57).translate(0, -0.36, 0.4), '#4f7a4a'],
      [cylinder(0.17, 0.14, 0.2, [0, 0, 0], 10).rotateX(1.57).translate(0, -0.36, 0.92), '#ffb42e'],
      [block([0.07, 0.2, 0.1], [0, -0.52, 0.2], 0.02), '#22252c'],
    ),
  rifle: () =>
    painted(
      [block([0.08, 0.13, 0.5], [0, -0.4, 0.12], 0.02), '#3c4048'],
      [block([0.05, 0.05, 0.42], [0, -0.37, 0.55], 0.01), '#22252c'],
      [block([0.07, 0.2, 0.09], [0, -0.52, 0.16], 0.02), '#22252c'],
      [block([0.07, 0.11, 0.24], [0, -0.42, -0.2], 0.02), '#7a5232'],
    ),
  crown: () =>
    painted(
      [cylinder(0.3, 0.28, 0.14, [0, 0.8, 0], 10), '#ffc62a'],
      ...[0, 1, 2, 3, 4].map((i) => {
        const angle = (i / 5) * Math.PI * 2;
        return [
          new ConeGeometry(0.08, 0.2, 5).translate(
            Math.sin(angle) * 0.25,
            0.94,
            Math.cos(angle) * 0.25,
          ),
          '#ffe27a',
        ] as const;
      }),
    ),
} as const;

export type PartName = keyof typeof CHARACTER_PARTS;
