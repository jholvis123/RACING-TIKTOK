import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
} from 'three';

import { range } from '../engine/curves';
import { mergeAll } from './geometry';
import { isGrandstand } from './grandstands';
import { besideTrack, instantiate, Placement } from './placement';
import { TrackPath } from './track-path';

const SPACING = 12;
/** Distancia mínima a cualquier tramo de pista, para no invadir curvas cercanas. */
const CLEARANCE = 14.8;
const PALM_RATIO = 0.62;
const FRONDS = 11;
const TRUNK_HEIGHT = 7;
const TRUNK_LEAN = 0.012;

export function buildVegetation(path: TrackPath, random: () => number): InstancedMesh[] {
  const palms: Placement[] = [];
  const bushes: Placement[] = [];
  for (let start = 0; start < path.length; start += SPACING) {
    for (const side of [-1, 1]) {
      const distance = start + random() * 8;
      const { position } = besideTrack(path, distance, side * (15.5 + random() * 6));
      const isPalm = random() < PALM_RATIO;
      const scale = 0.85 + random() * 0.6;
      const angle = random() * Math.PI * 2;
      const isFree =
        !isGrandstand(path, distance, side) &&
        path.distanceToCenterLine(position.x, position.z) >= CLEARANCE;
      if (isFree) {
        (isPalm ? palms : bushes).push({ position: position.setY(-0.2), scale, angle });
      }
    }
  }
  const palmTrees = instantiate(
    createPalm(),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }),
    palms,
  );
  palmTrees.castShadow = true;
  return [
    palmTrees,
    instantiate(
      mergeAll([
        new IcosahedronGeometry(1.5, 1).translate(0, 0.9, 0),
        new IcosahedronGeometry(1.1, 1).translate(1.3, 0.6, 0.4),
      ]),
      new MeshStandardMaterial({ color: '#35602f', roughness: 1, flatShading: true }),
      bushes,
    ),
  ];
}

function createPalm(): BufferGeometry {
  const trunk = new CylinderGeometry(0.13, 0.24, TRUNK_HEIGHT, 6, 4)
    .toNonIndexed()
    .translate(0, TRUNK_HEIGHT / 2, 0);
  const position = trunk.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    position.setX(i, position.getX(i) + TRUNK_LEAN * position.getY(i) ** 2);
  }
  const fronds = Array.from({ length: FRONDS }, (_, i) =>
    paint(createFrond(i), i % 2 ? '#2f5a34' : '#3f7340'),
  );
  return mergeAll([paint(trunk, '#5a4334'), ...fronds]);
}

/** Hoja arqueada con nervio central, formada por dos tiras. */
function createFrond(index: number): BufferGeometry {
  const angle = (index / FRONDS) * Math.PI * 2 + (index % 2) * 0.2;
  const droop = index % 2 ? 1.25 : 0.75;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const crownX = TRUNK_LEAN * TRUNK_HEIGHT ** 2;
  const rows = range(0, 1, 5).map((t) => {
    const reach = 3.3 * t;
    const y = TRUNK_HEIGHT + 1.1 * Math.sin(t * 2) - droop * 2.4 * t * t;
    const width = 0.42 * Math.sin(Math.PI * (0.12 + 0.85 * t));
    const point = (side: number, drop: number) => [
      crownX + cos * reach - sin * width * side,
      y - drop,
      sin * reach + cos * width * side,
    ];
    return [point(-1, 0.22), point(0, 0), point(1, 0.22)];
  });
  const positions = rows.slice(1).flatMap((row, r) =>
    [0, 1].flatMap((c) => {
      const previous = rows[r];
      return [previous[c], previous[c + 1], row[c], previous[c + 1], row[c + 1], row[c]].flat();
    }),
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function paint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const { r, g, b } = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const colors = Array.from({ length: count }, () => [r, g, b]).flat();
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}
