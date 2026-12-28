import { createCurve, mix, smoothstep } from '../../engine/curves';

/** Curvas maestras de la carrocería. El frente mira a +Z; unidades en metros. */
export const TAIL_Z = -2.18;
export const NOSE_Z = 2.26;

export const WHEEL_ARCHES = [
  { z: 1.38, y: 0.345, radius: 0.415 },
  { z: -1.34, y: 0.37, radius: 0.445 },
] as const;

/** Fracción del ancho en la que el costado se convierte en cubierta. */
export const DECK_RATIO = 0.87;

export const halfWidth = createCurve([
  [-2.18, 0.93],
  [-1.75, 0.985],
  [-1.34, 1.015],
  [-0.75, 0.95],
  [0, 0.9],
  [0.75, 0.93],
  [1.38, 0.975],
  [1.9, 0.91],
  [2.26, 0.74],
]);

export const shoulder = createCurve([
  [-2.18, 0.89],
  [-1.75, 0.95],
  [-1.34, 0.965],
  [-0.75, 0.86],
  [0, 0.77],
  [0.75, 0.79],
  [1.38, 0.835],
  [1.9, 0.66],
  [2.26, 0.46],
]);

const centerHeight = createCurve([
  [-2.18, 0.93],
  [-1.34, 0.86],
  [0, 0.78],
  [0.9, 0.76],
  [1.38, 0.7],
  [1.9, 0.56],
  [2.26, 0.43],
]);

function sill(z: number): number {
  if (z < WHEEL_ARCHES[1].z) return 0.36;
  return z > WHEEL_ARCHES[0].z ? 0.2 : 0.17;
}

/** Borde inferior del costado, con el hueco de las ruedas recortado. */
export function lowerEdge(z: number): number {
  const arch = WHEEL_ARCHES.find((a) => Math.abs(z - a.z) <= a.radius + 1e-6);
  if (!arch) return sill(z);
  const rise = Math.sqrt(Math.max(0, arch.radius ** 2 - (z - arch.z) ** 2));
  return Math.max(sill(z), arch.y + rise);
}

/** Media anchura a la altura `y`: remetida abajo y máxima en la línea de cintura. */
export function flank(y: number, z: number): number {
  const v = (y - 0.17) / (shoulder(z) - 0.17);
  const waist =
    0.055 *
    smoothstep(-1.05, -0.45, z) *
    (1 - smoothstep(0.5, 1, z)) *
    Math.exp(-(((v - 0.42) / 0.2) ** 2));
  const taper = v < 0.66 ? 0.09 * (1 - v / 0.66) ** 2 : 0.13 * ((v - 0.66) / 0.34) ** 2.2;
  return halfWidth(z) * (1 - taper) - waist;
}

/** Altura del capó y la cubierta: aletas elevadas y centro hundido. */
export function deck(x: number, z: number): number {
  const u = 1 - Math.abs(x) / (halfWidth(z) * DECK_RATIO);
  const crown = Math.sin(Math.PI * Math.min(1, Math.max(0, u) * 2.2));
  return mix(shoulder(z), centerHeight(z), smoothstep(0.02, 0.55, u)) + 0.016 * crown;
}

/** Curvatura en planta de la zaga. */
export function rearSweep(x: number): number {
  return 0.17 * (Math.abs(x) / 0.95) ** 2.4;
}

/** Desplaza `z` para curvar en planta la zaga y el morro. */
export function sweep(x: number, z: number): number {
  const k = (Math.abs(x) / 0.95) ** 2.4;
  return z + 0.17 * k * smoothstep(-1.7, TAIL_Z, z) - 0.42 * k * smoothstep(1.75, NOSE_Z, z);
}
