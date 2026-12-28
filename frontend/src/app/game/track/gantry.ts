import {
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';

import { TRACK, TRAFFIC } from '../config/scene-config';
import { createNeonMaterial } from '../rendering/neon-material';
import { TrafficLayout } from '../state/traffic-layout';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { box, mergeAll } from './geometry';
import { applyPlacement, besideTrack } from './placement';
import { TrackPath } from './track-path';
import { createCheckerTexture, createGantryTexture } from './track-textures';

const POST_OFFSET = 12.9;
const BANNER_WIDTH = 20.6;
const GRID_ROWS = 4;
const SIDES = [-1, 1] as const;

/** Pórtico, línea y parrilla. En un circuito cerrado, la salida y la meta coinciden. */
export function buildGantry(path: TrackPath, uniforms: ThemeUniforms): Group {
  const group = new Group();
  group.name = 'start-finish';
  applyPlacement(group, besideTrack(path, 0));
  const structure = new Mesh(
    mergeAll(structureParts()),
    new MeshStandardMaterial({ color: '#191c28', roughness: 0.35, metalness: 0.7 }),
  );
  structure.castShadow = true;
  const neon = new Mesh(
    mergeAll([
      box([BANNER_WIDTH, 0.1, 0.08], [0, 9.2, -0.62]),
      box([BANNER_WIDTH, 0.1, 0.08], [0, 6.42, -0.62]),
      ...SIDES.map((side) => box([0.14, 8.6, 0.06], [side * POST_OFFSET, 4.6, -0.6])),
    ]),
    createNeonMaterial(uniforms.uNeonLeft, uniforms.uNeonIntensity),
  );
  group.add(structure, neon, ...buildBanners(), ...buildGroundMarks());
  return group;
}

function structureParts(): BufferGeometry[] {
  const posts = SIDES.flatMap((side) => [
    box([1.1, 9.4, 1.1], [side * POST_OFFSET, 4.7, 0]),
    box([2, 0.5, 2], [side * POST_OFFSET, 0.25, 0]),
  ]);
  const beams = [9.3, 6.35].flatMap((y) =>
    [-0.45, 0.45].map((z) => box([27, 0.28, 0.28], [0, y, z])),
  );
  return [...posts, ...beams, box([BANNER_WIDTH, 2.7, 0.5], [0, 7.8, 0])];
}

function buildBanners(): Mesh[] {
  const geometry = new PlaneGeometry(BANNER_WIDTH - 0.2, 2.55);
  const material = new MeshBasicMaterial({ map: createGantryTexture('META'), color: '#e6e6e6' });
  return SIDES.map((side) => {
    const banner = new Mesh(geometry, material);
    banner.position.set(0, 7.8, side * 0.61);
    banner.rotation.y = side < 0 ? Math.PI : 0;
    return banner;
  });
}

function buildGroundMarks(): Mesh[] {
  const paint = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const flat = (width: number, length: number, x: number, z: number) =>
    new PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(x, 0.012, z);
  const boxes = Array.from({ length: GRID_ROWS * TRACK.laneCount }, (_, i) => {
    const x = TrafficLayout.lateralOffset(i % TRACK.laneCount);
    const z = 2.7 - (1 + Math.floor(i / TRACK.laneCount)) * TRAFFIC.carGap;
    return [
      flat(2.3, 0.14, x, z),
      ...SIDES.map((side) => flat(0.14, 1.2, x + side * 1.08, z - 0.6)),
    ];
  }).flat();
  const marks = [
    new Mesh(
      flat(15, 2.4, 0, 0),
      new MeshStandardMaterial({ map: createCheckerTexture(), roughness: 0.5, ...paint }),
    ),
    new Mesh(
      mergeAll(boxes),
      new MeshStandardMaterial({ color: '#dfe1e8', roughness: 0.6, ...paint }),
    ),
  ];
  marks.forEach((mark) => {
    mark.receiveShadow = true;
    mark.renderOrder = 1;
  });
  return marks;
}
