import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  RingGeometry,
  Shape,
  Vector2,
} from 'three';

import { range } from '../../engine/curves';
import { DECK_RATIO, deck, flank, halfWidth, rearSweep, sweep, TAIL_Z } from './body-shape';
import { box, createGrid, dress, Point, SIDES, strip, Surface, SURFACES } from './surface';

export const EXHAUSTS = [
  { x: 0.17, y: 0.475, z: -2.33 },
  { x: -0.17, y: 0.475, z: -2.33 },
] as const;

/** Zaga: labio, hueco negro de los pilotos, paragolpes y difusor. Es lo que más se ve. */
export function createRear(): BufferGeometry[] {
  return [...createBumper(14), ...createLightSignature(), ...createDiffuser(), ...createExhausts()];
}

/** Superficies grandes de la zaga; bastan para un coche lejano. */
export function createBumper(columns: number): BufferGeometry[] {
  const onDeck = (rise: number, z: number) => rearRow(columns, z, (x) => deck(x, TAIL_Z) + rise);
  const level = (y: number, z: number) => rearRow(columns, z, () => y, y);
  return [
    dress(
      createGrid([onDeck(0, TAIL_Z), onDeck(0.05, -2.3), onDeck(0.02, -2.31), level(0.885, -2.2)]),
      SURFACES.paint,
    ),
    dress(
      createGrid([level(0.885, -2.2), level(0.86, -2.14), level(0.66, -2.14), level(0.64, -2.2)]),
      SURFACES.gloss,
    ),
    dress(
      createGrid([
        level(0.64, -2.2),
        level(0.625, -2.265),
        level(0.565, -2.315),
        level(0.545, -2.295),
        level(0.43, -2.265),
        level(0.41, -2.24),
      ]),
      SURFACES.paint,
    ),
    dress(
      createGrid([level(0.41, -2.24), level(0.395, -2.17), level(0.31, -2.12)]),
      SURFACES.gloss,
    ),
  ];
}

function rearRow(
  columns: number,
  z: number,
  heightAt: (x: number) => number,
  flankHeight?: number,
): Point[] {
  const width =
    flankHeight === undefined ? halfWidth(TAIL_Z) * DECK_RATIO : flank(flankHeight, TAIL_Z);
  const edgeHeight = flankHeight ?? deck(width, TAIL_Z);
  const edge = (side: number): Point => [side * width, edgeHeight, sweep(width, TAIL_Z)];
  const inner = strip(-width * 0.995, width * 0.995, columns, (x) => [
    x,
    heightAt(x),
    z + rearSweep(x),
  ]);
  return [edge(-1), ...inner, edge(1)];
}

/** Franja que sigue la curva de la zaga. */
export function rearBand(
  x: readonly [number, number],
  y: readonly [number, number],
  z: readonly [number, number],
  finish: Surface,
  segments = 6,
): BufferGeometry {
  const row = (i: 0 | 1) => strip(x[0], x[1], segments, (px) => [px, y[i], z[i] + rearSweep(px)]);
  return dress(createGrid([row(0), row(1)]), finish);
}

/** Línea de luz continua y tres cuchillas inclinadas por lado. */
function createLightSignature(): BufferGeometry[] {
  const { tailLight, tailLightDim, matte, carbon } = SURFACES;
  const sides = SIDES.flatMap((side) => [
    rearBand([side * 0.42, side * 0.86], [0.675, 0.812], [-2.155, -2.155], tailLightDim),
    ...[0.47, 0.6, 0.73].map((x) => {
      const inner = -2.18 + rearSweep(x);
      const outer = -2.18 + rearSweep(x + 0.075);
      return dress(
        createGrid([
          [
            [side * x, 0.69, inner],
            [side * (x + 0.075), 0.69, outer],
          ],
          [
            [side * (x + 0.035), 0.8, inner],
            [side * (x + 0.11), 0.8, outer],
          ],
        ]),
        tailLight,
      );
    }),
    rearBand([side * 0.62, side * 0.84], [0.445, 0.53], [-2.275, -2.3], matte, 3),
    rearBand([side * 0.615, side * 0.845], [0.53, 0.542], [-2.304, -2.304], carbon, 3),
  ]);
  return [rearBand([-0.84, 0.84], [0.822, 0.85], [-2.185, -2.185], tailLight, 16), ...sides];
}

function createDiffuser(): BufferGeometry[] {
  const steps = range(-1, 1, 4);
  const ramp = createGrid([
    steps.map((k) => [k * 0.8, 0.44, -2.21 + 0.05 * k * k]),
    steps.map((k) => [k * 0.8, 0.15, -1.62]),
  ]);
  const finOutline = [
    [2.2, 0.42],
    [2.25, 0.27],
    [2.2, 0.215],
    [1.7, 0.13],
    [1.7, 0.2],
  ] as const;
  const fins = [-0.64, -0.42, -0.2, 0.2, 0.42, 0.64].map((x) =>
    createPlate(finOutline, 0.022, x, SURFACES.carbon),
  );
  const fogLight = box([0.13, 0.045, 0.03], [0, 0.29, -2.235], SURFACES.tailLight);
  return [dress(ramp, SURFACES.matte), ...fins, fogLight];
}

function createExhausts(): BufferGeometry[] {
  const pipes = EXHAUSTS.flatMap(({ x, y, z }) => [
    dress(
      new CylinderGeometry(0.096, 0.088, 0.16, 16, 1, true)
        .rotateX(-Math.PI / 2)
        .translate(x, y, z + 0.06),
      SURFACES.metal,
    ),
    dress(
      new RingGeometry(0.076, 0.097, 16).rotateY(Math.PI).translate(x, y, z - 0.02),
      SURFACES.exhaustRim,
    ),
    dress(new CircleGeometry(0.08, 16).rotateY(Math.PI).translate(x, y, z + 0.02), SURFACES.matte),
  ]);
  return [...pipes, box([0.56, 0.21, 0.03], [0, 0.475, -2.3], SURFACES.matte)];
}

/** Placa vertical paralela al coche. El contorno se da como `[-z, y]`. */
export function createPlate(
  outline: readonly (readonly [number, number])[],
  thickness: number,
  x: number,
  finish: Surface,
): BufferGeometry {
  const shape = new Shape(outline.map(([a, b]) => new Vector2(a, b)));
  return dress(
    new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(x - thickness / 2, 0, 0),
    finish,
  );
}
