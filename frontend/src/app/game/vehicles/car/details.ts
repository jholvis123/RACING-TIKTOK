import { BufferGeometry, SphereGeometry } from 'three';

import { mix, range } from '../../engine/curves';
import { deck, halfWidth, NOSE_Z, sweep } from './body-shape';
import { flankPatch } from './body-shell';
import { box, createGrid, dress, SIDES, strip, SURFACES } from './surface';

/** Rejillas, bajos, tomas de aire, retrovisores, faros y morro. */
export function createDetails(): BufferGeometry[] {
  return [
    ...createEngineLouvres(),
    ...createUnderbody(),
    ...SIDES.flatMap(createSideDetails),
    ...createNose(),
  ];
}

function createEngineLouvres(): BufferGeometry[] {
  return range(0, 4, 4).map((i) => {
    const z = -1.5 - i * 0.115;
    const y = deck(0, z) + 0.035 - i * 0.002;
    return box([0.74 - i * 0.035, 0.012, 0.075], [0, y, z], SURFACES.gloss, -0.3);
  });
}

function createUnderbody(): BufferGeometry[] {
  return [
    box([1.1, 0.14, 4], [0, 0.21, 0.05], SURFACES.matte),
    box([1.62, 0.16, 1.78], [0, 0.2, 0.03], SURFACES.matte),
  ];
}

function createSideDetails(side: number): BufferGeometry[] {
  const intake = flankPatch(side, range(-0.86, -0.42, 4), (column, t) =>
    mix(0.36 + 0.03 * column, 0.72 - 0.035 * column, t),
  );
  const mirror = new SphereGeometry(0.1, 8, 6)
    .scale(1.15, 0.62, 0.75)
    .translate(side * 0.98, 0.95, 0.5);
  return [
    dress(createGrid(intake), SURFACES.matte),
    dress(mirror, SURFACES.paint),
    box([0.2, 0.025, 0.06], [side * 0.85, 0.89, 0.52], SURFACES.gloss),
    box([0.13, 0.03, 1.86], [side * 0.88, 0.14, 0.02], SURFACES.carbon),
    box([0.06, 0.2, 0.09], [side * 0.86, 0.36, -1.17], SURFACES.accent), // Pinza de freno.
    box([0.42, 0.15, 0.06], [side * 0.42, 0.3, 2.2], SURFACES.matte),
    createHeadlight(side, [0.5, 0.64, 0.76], 0.012, 0.02, 'glass'),
    createHeadlight(side, [0.68, 0.76], 0.018, 0, 'headlight'),
  ];
}

function createHeadlight(
  side: number,
  ratios: readonly number[],
  rise: number,
  drift: number,
  finish: 'glass' | 'headlight',
): BufferGeometry {
  const rows = ratios.map((ratio) =>
    range(1.78, 2.08, 4).map((z, i): [number, number, number] => {
      const x = side * (ratio * halfWidth(z) + drift * i);
      return [x, deck(x, z) + rise, sweep(x, z)];
    }),
  );
  return dress(createGrid(rows), SURFACES[finish]);
}

function createNose(): BufferGeometry[] {
  const grille = createGrid(
    [0.2, 0.31, 0.43].map((y) =>
      strip(-0.7, 0.7, 10, (x) => [x, y, sweep(x, NOSE_Z) + (y < 0.4 ? 0.01 : 0)]),
    ),
  );
  const scoop = createGrid(
    (
      [
        [-0.78, 1.16, 0.1],
        [-0.3, 1.25, 0.13],
        [-0.12, 1.2, 0.15],
      ] as const
    ).map(([z, y, width]) => [
      [-width - 0.02, y - 0.05, z],
      [-width, y, z],
      [width, y, z],
      [width + 0.02, y - 0.05, z],
    ]),
  );
  return [
    dress(grille, SURFACES.gloss),
    dress(scoop, SURFACES.gloss),
    box([1.6, 0.025, 0.34], [0, 0.15, 2.12], SURFACES.carbon),
  ];
}
