import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';

import { createGlowTexture } from '../engine/canvas-texture';
import { seededRandom } from '../engine/math';
import { NOISE_GLSL, patchShader } from '../rendering/shader-patch';
import { box, mergeAll } from '../track/geometry';
import { instantiate, Placement } from '../track/placement';

/** Metros; coinciden con el mundo del servidor. */
export const TOWN = {
  streetHalfWidth: 12.5,
  farEnd: -70,
  segmentWidth: 5,
  generator: { x: 11.5, z: 7 },
} as const;

const wood = (color = '#7a5638') => new MeshStandardMaterial({ color, roughness: 0.95 });
const metal = (color: string) =>
  new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35 });

const at = (x: number, z: number, angle = 0, scale: Placement['scale'] = 1): Placement => ({
  position: new Vector3(x, 0, z),
  angle,
  scale,
});

function solid(geometry: BufferGeometry, material: Material, name = ''): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

/** Barrio en ruinas que baja hasta la barrera, y la base que hay detrás. */
export function buildTown(): Group {
  const town = new Group();
  town.name = 'town';
  const random = seededRandom(31);
  town.add(
    buildGround(),
    ...buildHouses(random),
    ...buildTrees(random),
    ...buildCars(),
    ...buildLamps(),
    ...buildDefences(),
    ...buildTower(),
    ...buildCamp(),
    ...buildMoon(),
  );
  return town;
}

function buildGround(): Mesh {
  const material = patchShader(new MeshStandardMaterial({ roughness: 0.93 }), {
    uniforms: {},
    vertex: {
      '#include <common>': '#include <common>\nvarying vec2 vGround;',
      '#include <begin_vertex>': '#include <begin_vertex>\nvGround = position.xz;',
    },
    fragment: {
      '#include <common>': `#include <common>\nvarying vec2 vGround;\n${NOISE_GLSL}`,
      '#include <color_fragment>': /* glsl */ `
        float side = abs(vGround.x);
        float rough = noise(vGround * 1.7) * 0.6 + noise(vGround * 6.0) * 0.4;
        vec3 street = mix(vec3(0.075, 0.082, 0.1), vec3(0.15, 0.155, 0.17), rough);
        float crack = smoothstep(0.035, 0.0, abs(noise(vGround * 0.55) - 0.5)) * 0.6;
        street *= 1.0 - crack;
        float dash = step(side, 0.16) * step(0.45, fract(vGround.y / 5.0)) * step(vGround.y, -2.0);
        street = mix(street, vec3(0.62, 0.58, 0.42), dash * (0.4 + 0.5 * rough));
        vec2 tile = fract(vGround / 1.4);
        float joint = step(0.05, tile.x) * step(0.05, tile.y);
        vec3 walk = vec3(0.24, 0.25, 0.28) * (0.65 + 0.45 * rough) * mix(0.6, 1.0, joint);
        vec3 grass = mix(vec3(0.05, 0.085, 0.05), vec3(0.11, 0.13, 0.06), noise(vGround * 0.4));
        grass *= 0.7 + 0.6 * noise(vGround * 9.0);
        vec3 floor = mix(vec3(0.2, 0.19, 0.18), vec3(0.3, 0.28, 0.25), rough);
        vec3 ground = mix(street, floor, smoothstep(0.4, 1.2, vGround.y));
        ground = mix(ground, walk, step(12.6, side));
        ground = mix(ground, grass, smoothstep(16.2, 16.8, side));
        diffuseColor.rgb = ground;`,
    },
    key: 'town-ground',
  });
  const ground = new Mesh(new PlaneGeometry(260, 260).rotateX(-Math.PI / 2), material);
  ground.receiveShadow = true;
  return ground;
}

function buildHouses(random: () => number): InstancedMesh[] {
  const places = [-1, 1].flatMap((side) =>
    [-66, -52, -38, -24, -10].map((z, i) =>
      at(
        side * (24 + random() * 3),
        z + random() * 3,
        side * (-Math.PI / 2) + (random() - 0.5) * 0.12,
        new Vector3(1, 0.9 + random() * 0.45 + (i % 2) * 0.25, 1),
      ),
    ),
  );
  const roof = new CylinderGeometry(0.02, 6.6, 3.4, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.86);
  const windows = (lit: boolean) =>
    mergeAll(
      [
        [-2.7, 1.9],
        [2.7, 1.9],
        [-2.7, 4.7],
        [0, 4.7],
        [2.7, 4.7],
      ]
        .filter((_, i) => (i % 3 === 1) === lit)
        .map(([x, y]) => box([1.3, 1.35, 0.12], [x, y, 4.02])),
    );
  return [
    instantiate(
      new BoxGeometry(9, 6.6, 8).translate(0, 3.3, 0),
      new MeshStandardMaterial({ color: '#4a5468', roughness: 1 }),
      places,
    ),
    instantiate(
      roof.translate(0, 8.2, 0),
      new MeshStandardMaterial({ color: '#39303c', roughness: 1, flatShading: true }),
      places,
    ),
    instantiate(windows(false), new MeshStandardMaterial({ color: '#0c1018' }), places),
    instantiate(
      windows(true),
      new MeshBasicMaterial({ color: new Color('#ffb45a').multiplyScalar(1.5) }),
      places,
    ),
    instantiate(
      mergeAll([box([1.5, 2.5, 0.14], [0, 1.25, 4.02]), box([2.6, 0.25, 1.3], [0, 0.12, 4.6])]),
      wood('#3a2a22'),
      places,
    ),
    // Tablones clavados sobre alguna ventana.
    instantiate(
      mergeAll([
        box([1.9, 0.24, 0.1], [0, 0, 0]).rotateZ(0.3).translate(-2.7, 1.9, 4.12),
        box([1.9, 0.24, 0.1], [0, 0, 0]).rotateZ(-0.22).translate(-2.7, 2.2, 4.14),
        box([1.9, 0.24, 0.1], [0, 0, 0]).rotateZ(0.12).translate(2.7, 4.7, 4.12),
      ]),
      wood('#6a4a30'),
      places,
    ),
  ];
}

function buildTrees(random: () => number): InstancedMesh[] {
  const places = Array.from({ length: 26 }, (_, i) =>
    at(
      (i % 2 ? 1 : -1) * (18.5 + random() * 3 + (i % 5 === 0 ? 14 : 0)),
      -72 + i * 3.1 + random() * 2,
      random() * 6,
      0.8 + random() * 0.6,
    ),
  );
  const branch = (angle: number, height: number, length: number) =>
    new CylinderGeometry(0.03, 0.09, length, 5)
      .translate(0, length / 2, 0)
      .rotateZ(0.9)
      .rotateY(angle)
      .translate(0, height, 0);
  const trees = instantiate(
    mergeAll([
      new CylinderGeometry(0.1, 0.26, 4.4, 6).translate(0, 2.2, 0),
      branch(0.4, 2.5, 2),
      branch(2.5, 3.1, 1.8),
      branch(4.4, 3.5, 1.6),
      branch(5.6, 2.2, 1.3),
    ]),
    wood('#2c2624'),
    places,
  );
  trees.castShadow = true;
  const bushes = instantiate(
    new IcosahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: '#26402e', roughness: 1, flatShading: true }),
    places.map(({ position }, i) =>
      at(position.x + 1.6, position.z + 1.4, i, 0.5 + (i % 4) * 0.15),
    ),
  );
  return [trees, bushes];
}

function buildCars(): InstancedMesh[] {
  const places = [
    at(-10.2, -13, 0.35),
    at(9.8, -22, 2.8),
    at(-9.4, -33, 1.9),
    at(10.4, -44, 0.2),
    at(-10.6, -55, 2.4),
  ];
  const body = instantiate(
    mergeAll([box([2, 0.62, 4.3], [0, 0.72, 0]), box([1.7, 0.62, 2.1], [0, 1.3, -0.2])]),
    new MeshStandardMaterial({ color: '#8a4a3c', roughness: 0.8, metalness: 0.2 }),
    places,
  );
  ['#7c3d34', '#3f5a6a', '#7a6a3c', '#4a4a52', '#5a3f5c'].forEach((color, i) =>
    body.setColorAt(i, new Color(color)),
  );
  (body.material as MeshStandardMaterial).color.set('#ffffff');
  body.castShadow = true;
  const wheel = (x: number, z: number) =>
    new CylinderGeometry(0.36, 0.36, 0.26, 10).rotateZ(Math.PI / 2).translate(x, 0.36, z);
  return [
    body,
    instantiate(
      mergeAll([wheel(1, 1.4), wheel(-1, 1.4), wheel(1, -1.4), wheel(-1, -1.4)]),
      new MeshStandardMaterial({ color: '#15151a', roughness: 1 }),
      places,
    ),
    instantiate(
      mergeAll([box([1.74, 0.4, 1.7], [0, 1.32, -0.2]), box([1.5, 0.4, 2.14], [0, 1.32, -0.2])]),
      new MeshStandardMaterial({ color: '#10161e', roughness: 0.25, metalness: 0.5 }),
      places,
    ),
  ];
}

function buildLamps(): InstancedMesh[] {
  const places = [-1, 1].flatMap((side) =>
    [-60, -42, -24, -6].map((z, i) =>
      at(side * 13.6, z + (side > 0 ? 9 : 0), side > 0 ? Math.PI : 0, i % 3 === 2 ? 0.97 : 1),
    ),
  );
  return [
    instantiate(
      mergeAll([
        new CylinderGeometry(0.07, 0.13, 6, 6).translate(0, 3, 0),
        box([1.9, 0.1, 0.1], [0.9, 5.95, 0]),
        box([0.8, 0.14, 0.34], [1.8, 5.9, 0]),
      ]),
      metal('#2a303a'),
      places,
    ),
    instantiate(
      box([0.7, 0.06, 0.28], [1.8, 5.8, 0]),
      new MeshBasicMaterial({ color: new Color('#ffd08a').multiplyScalar(2) }),
      places,
    ),
    instantiate(
      new CircleGeometry(4.2, 24).rotateX(-Math.PI / 2).translate(2.4, 0.03, 0),
      new MeshBasicMaterial({
        map: createGlowTexture(),
        color: '#ffb060',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
      places,
    ),
  ];
}

/** Sacos y púas fijos delante de la barrera. La barrera en sí la dibuja `Barricades`. */
function buildDefences(): InstancedMesh[] {
  const bags: Placement[] = [];
  for (let x = -12; x <= 12; x += 1.02) {
    bags.push(at(x, 1.35 + Math.sin(x * 3) * 0.05, 0, 1));
    if (Math.abs(x % 5) > 1) {
      bags.push({ ...at(x + 0.5, 1.37), position: new Vector3(x + 0.5, 0.3, 1.37) });
    }
  }
  const spikes = [-10, -5, 0, 5, 10].flatMap((x) => [at(x - 1.3, -2.5), at(x + 1.3, -2.7, 0.15)]);
  const stake = (angle: number, x: number) =>
    new ConeGeometry(0.09, 1.9, 6).rotateX(-angle).translate(x, 0.7, 0);
  const sandbags = instantiate(
    new IcosahedronGeometry(0.56, 1).scale(1, 0.36, 0.62).translate(0, 0.19, 0),
    new MeshStandardMaterial({ color: '#9a8560', roughness: 1 }),
    bags,
  );
  const stakes = instantiate(
    mergeAll([
      stake(0.85, -0.8),
      stake(0.85, 0),
      stake(0.85, 0.8),
      new CylinderGeometry(0.08, 0.08, 2.2, 6).rotateZ(Math.PI / 2).translate(0, 0.45, 0.2),
    ]),
    wood('#8a623c'),
    spikes,
  );
  sandbags.castShadow = stakes.castShadow = true;
  return [sandbags, stakes];
}

function buildTower(): Mesh[] {
  const leg = (x: number, z: number) => box([0.22, 6, 0.22], [x, 3, z]);
  const tower = solid(
    mergeAll([
      leg(-1.3, -1.3),
      leg(1.3, -1.3),
      leg(-1.3, 1.3),
      leg(1.3, 1.3),
      box([3.4, 0.2, 3.4], [0, 6, 0]),
      box([3.4, 0.9, 0.12], [0, 6.6, -1.65]),
      box([3.4, 0.9, 0.12], [0, 6.6, 1.65]),
      box([0.12, 0.9, 3.4], [-1.65, 6.6, 0]),
      box([0.12, 0.9, 3.4], [1.65, 6.6, 0]),
      box([0.16, 2.2, 0.16], [-1.5, 7.2, -1.5]),
      box([0.16, 2.2, 0.16], [1.5, 7.2, -1.5]),
      box([0.16, 2.2, 0.16], [-1.5, 7.2, 1.5]),
      box([0.16, 2.2, 0.16], [1.5, 7.2, 1.5]),
      box([3, 0.12, 0.12], [0, 2.6, 1.36]).rotateZ(0),
      box([0.12, 0.12, 3], [1.36, 3.4, 0]),
    ]),
    wood('#6e4c30'),
    'tower',
  );
  const roof = solid(
    new ConeGeometry(3, 1.3, 4).rotateY(Math.PI / 4).translate(0, 8.9, 0),
    wood('#4a3a34'),
  );
  const lamp = new Mesh(
    new CylinderGeometry(0.35, 0.28, 0.5, 10).rotateX(Math.PI / 2).translate(0, 7.1, -1.8),
    new MeshBasicMaterial({ color: new Color('#d8f0ff').multiplyScalar(2) }),
  );
  return [tower, roof, lamp].map((mesh) => {
    mesh.position.set(-13.4, 0, 3.4);
    return mesh;
  });
}

function buildCamp(): Mesh[] {
  const tent = solid(
    new CylinderGeometry(0.05, 3.1, 2.8, 4, 1).rotateY(Math.PI / 4).translate(0, 1.4, 0),
    new MeshStandardMaterial({ color: '#4f6048', roughness: 1, flatShading: true }),
  );
  tent.position.set(-10, 0, 10.5);
  const crates = solid(
    mergeAll([
      box([1.2, 1.2, 1.2], [0, 0.6, 0]),
      box([1.1, 1.1, 1.1], [1.25, 0.55, 0.2]),
      box([0.9, 0.9, 0.9], [0.5, 1.65, 0.1]).rotateY(0.1),
    ]),
    wood('#84603a'),
  );
  crates.position.set(-13.5, 0, 8.4);
  const barrels = solid(
    mergeAll(
      [
        [13.6, 3],
        [14.4, 3.9],
        [-7.4, 13],
      ].map(([x, z]) => new CylinderGeometry(0.42, 0.42, 1.15, 12).translate(x, 0.58, z)),
    ),
    metal('#7a3a2a'),
  );
  return [tent, crates, barrels];
}

function buildMoon(): Mesh[] {
  const moon = new Mesh(
    new CircleGeometry(78, 40),
    new MeshBasicMaterial({ color: '#dcebff', fog: false, toneMapped: false }),
  );
  moon.position.set(-150, 330, -1100);
  moon.name = 'moon';
  const halo = new Mesh(
    new PlaneGeometry(620, 620),
    new MeshBasicMaterial({
      map: createGlowTexture(),
      color: '#7fb0e0',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      fog: false,
      side: DoubleSide,
    }),
  );
  halo.position.copy(moon.position).setZ(-1105);
  return [halo, moon];
}
