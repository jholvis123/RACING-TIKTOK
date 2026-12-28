import { DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';

import { modulo } from '../engine/math';
import { createNeonMaterial } from '../rendering/neon-material';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { box, mergeAll } from './geometry';
import { applyPlacement, facingTrack } from './placement';
import { TrackPath } from './track-path';
import { createCrowdTexture } from './track-textures';

const LENGTH = 62;
const OFFSET = 16;
const STANDS = [
  { distance: 38, side: 1 },
  { distance: 38, side: -1 },
  { distance: -46, side: 1 },
] as const;

/** Indica si una grada ocupa ese lateral, para no plantar nada encima. */
export function isGrandstand(path: TrackPath, distance: number, side: number): boolean {
  return STANDS.some((stand) => {
    const ahead = modulo(distance - stand.distance, path.length);
    const gap = Math.min(ahead, path.length - ahead);
    return stand.side === side && gap < LENGTH / 2 + 5;
  });
}

export function buildGrandstands(path: TrackPath, uniforms: ThemeUniforms): Group[] {
  const texture = createCrowdTexture();
  texture.repeat.set(4, 1);
  const crowd = new MeshStandardMaterial({ map: texture, roughness: 1, side: DoubleSide });
  const metal = new MeshStandardMaterial({ color: '#2a2f45', roughness: 0.5, metalness: 0.4 });
  const neon = createNeonMaterial(uniforms.uNeonLeft, uniforms.uNeonIntensity);
  const seats = new PlaneGeometry(LENGTH, 15).rotateX(-Math.PI / 2 + 0.62).translate(0, 6, -6);
  const structure = mergeAll([
    box([LENGTH, 0.3, 11], [0, 13.6, -7]),
    box([LENGTH, 2.2, 0.3], [0, 1, 0.3]),
    ...[-30.8, -10, 10, 30.8].map((x) => box([0.4, 13.6, 0.4], [x, 6.8, -11.5])),
    ...[-31, 31].map((x) => box([0.3, 11, 12], [x, 5, -6.5])),
  ]);
  const light = box([LENGTH, 0.16, 0.16], [0, 13.4, -1.5]);
  return STANDS.map(({ distance, side }) => {
    const stand = new Group();
    applyPlacement(stand, facingTrack(path, distance, side * OFFSET));
    stand.add(new Mesh(seats, crowd), new Mesh(structure, metal), new Mesh(light, neon));
    return stand;
  });
}
