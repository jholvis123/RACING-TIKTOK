import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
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
import map from './town-map.json';

/** El mismo mapa que usa el servidor: lo que se ve es lo que estorba. */
type Spot = readonly number[];
const RADIUS = map.radius;

/** Calles entre manzanas, y la mitad de su ancho. */
const STREETS = [-27.5, 0, 27.5];
const STREET_HALF = 5;

const wood = (color = '#7a5638') => new MeshStandardMaterial({ color, roughness: 0.95 });
const metal = (color: string) =>
  new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35 });

const at = (x: number, z: number, angle = 0, scale: Placement['scale'] = 1): Placement => ({
  position: new Vector3(x, 0, z),
  angle,
  scale,
});

/** Pueblo en ruinas de tres calles por tres, abierto por los cuatro costados. */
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
    ...buildFence(),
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
        float rough = noise(vGround * 1.7) * 0.6 + noise(vGround * 6.0) * 0.4;
        // Distancia al eje de la calle más cercana, en cada sentido.
        vec2 axis = abs(vGround - clamp(floor(vGround / 27.5 + 0.5), -1.0, 1.0) * 27.5);
        float side = min(axis.x, axis.y);
        vec3 street = mix(vec3(0.085, 0.092, 0.112), vec3(0.16, 0.165, 0.182), rough);
        float crack = smoothstep(0.035, 0.0, abs(noise(vGround * 0.55) - 0.5)) * 0.6;
        street *= 1.0 - crack;
        float along = axis.x < axis.y ? vGround.y : vGround.x;
        float crossing = step(max(axis.x, axis.y), 7.0);
        float dash = step(side, 0.15) * step(0.45, fract(along / 4.6)) * (1.0 - crossing);
        street = mix(street, vec3(0.62, 0.58, 0.42), dash * (0.4 + 0.5 * rough));
        // Paso de cebra a la entrada de cada cruce.
        float across = axis.x < axis.y ? vGround.x : vGround.y;
        float far = max(axis.x, axis.y);
        float zebra = step(5.3, far) * step(far, 6.8) * step(0.5, fract(across / 1.3));
        street = mix(street, vec3(0.5, 0.5, 0.48), zebra * (0.35 + 0.4 * rough));
        vec2 tile = fract(vGround / 1.4);
        float joint = step(0.05, tile.x) * step(0.05, tile.y);
        vec3 walk = vec3(0.25, 0.26, 0.29) * (0.65 + 0.45 * rough) * mix(0.6, 1.0, joint);
        vec3 grass = mix(vec3(0.055, 0.1, 0.055), vec3(0.12, 0.15, 0.07), noise(vGround * 0.4));
        grass *= 0.7 + 0.6 * noise(vGround * 9.0);
        vec3 ground = mix(street, walk, step(5.0, side));
        ground = mix(ground, grass, smoothstep(7.0, 7.3, side));
        // Fuera del pueblo, solo campo.
        ground = mix(ground, grass * 0.8, smoothstep(57.0, 60.0, length(vGround)));
        diffuseColor.rgb = ground;`,
    },
    key: 'town-ground',
  });
  const ground = new Mesh(new PlaneGeometry(260, 260).rotateX(-Math.PI / 2), material);
  ground.receiveShadow = true;
  return ground;
}

function buildHouses(random: () => number): InstancedMesh[] {
  const places = map.houses.map(([x, z, angle]: Spot) =>
    at(x, z, angle, new Vector3(1, 0.92 + random() * 0.2, 1)),
  );
  // Bajas a propósito: la cámara mira por encima y nadie queda tapado.
  const roof = new CylinderGeometry(0.02, 6.1, 2.3, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.9);
  const windows = (side: number) => box([1.5, 1.3, 0.12], [side * 2.6, 2.1, 3.77]);
  const walls = instantiate(
    new BoxGeometry(8.4, 3.9, 7.5).translate(0, 1.95, 0),
    new MeshStandardMaterial({ roughness: 1 }),
    places,
  );
  const roofs = instantiate(
    roof.translate(0, 5.05, 0),
    new MeshStandardMaterial({ roughness: 1, flatShading: true }),
    places,
  );
  places.forEach((_, i) => {
    walls.setColorAt(i, new Color(WALLS[i % WALLS.length]));
    roofs.setColorAt(i, new Color(ROOFS[i % ROOFS.length]));
  });
  return [
    walls,
    roofs,
    instantiate(windows(-1), new MeshStandardMaterial({ color: '#0c1018' }), places),
    instantiate(
      windows(1),
      new MeshBasicMaterial({ color: new Color('#ffb45a').multiplyScalar(1.5) }),
      places,
    ),
    instantiate(
      mergeAll([box([1.4, 2.4, 0.14], [0, 1.2, 3.77]), box([2.4, 0.22, 1.1], [0, 0.11, 4.2])]),
      wood('#3a2a22'),
      places,
    ),
    // Tablones clavados sobre una ventana.
    instantiate(
      mergeAll([
        box([2, 0.24, 0.1], [0, 0, 0]).rotateZ(0.3).translate(-2.6, 1.95, 3.87),
        box([2, 0.24, 0.1], [0, 0, 0]).rotateZ(-0.22).translate(-2.6, 2.3, 3.89),
      ]),
      wood('#7a5636'),
      places,
    ),
    instantiate(box([0.9, 1.7, 0.9], [2.2, 5.4, -1.2]), wood('#5a4038'), places),
  ];
}

function buildTrees(random: () => number): InstancedMesh[] {
  const isFree = (x: number, z: number) =>
    Math.min(...STREETS.map((s) => Math.min(Math.abs(x - s), Math.abs(z - s)))) > 7.6 &&
    map.houses.every(([hx, hz]: Spot) => Math.hypot(hx - x, hz - z) > 6.6);
  const places: Placement[] = [];
  for (let i = 0; i < 900 && places.length < 90; i++) {
    // Un tercio dentro, en los jardines; el resto, el bosque que rodea el pueblo.
    const reach = places.length < 30 ? random() * RADIUS : RADIUS + 5 + random() * 34;
    const angle = random() * Math.PI * 2;
    const [x, z] = [Math.sin(angle) * reach, Math.cos(angle) * reach];
    if (reach > RADIUS || isFree(x, z)) {
      places.push(at(x, z, random() * 6, 0.75 + random() * 0.5));
    }
  }
  const branch = (angle: number, height: number, length: number) =>
    new CylinderGeometry(0.03, 0.09, length, 5)
      .translate(0, length / 2, 0)
      .rotateZ(0.9)
      .rotateY(angle)
      .translate(0, height, 0);
  const trees = instantiate(
    mergeAll([
      new CylinderGeometry(0.1, 0.26, 4, 6).translate(0, 2, 0),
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
  const places = map.cars.map(([x, z, angle]: Spot) => at(x, z, angle));
  const body = instantiate(
    mergeAll([box([2, 0.62, 4.3], [0, 0.72, 0]), box([1.7, 0.62, 2.1], [0, 1.3, -0.2])]),
    new MeshStandardMaterial({ color: '#8a4a3c', roughness: 0.8, metalness: 0.2 }),
    places,
  );
  places.forEach((_, i) => body.setColorAt(i, new Color(PAINTS[i % PAINTS.length])));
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
  // Una farola en dos esquinas opuestas de cada cruce.
  const places = STREETS.flatMap((x) =>
    STREETS.flatMap((z) => [
      at(x - 5.7, z - 5.7, -Math.PI / 4),
      at(x + 5.7, z + 5.7, (Math.PI * 3) / 4),
    ]),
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

/** Alambrada caída en el límite, con huecos: por ahí también entran. */
function buildFence(): InstancedMesh[] {
  const count = 52;
  const places = Array.from({ length: count }, (_, i) => i)
    .filter((i) => i % 13 > 2)
    .map((i) => {
      const angle = (i / count) * Math.PI * 2;
      const reach = RADIUS + 2;
      return at(Math.sin(angle) * reach, Math.cos(angle) * reach, angle);
    });
  const rail = (y: number) => box([6.8, 0.09, 0.07], [0, y, 0]);
  return [
    instantiate(
      mergeAll([
        rail(0.5),
        rail(1.1),
        rail(1.7),
        box([0.2, 2.2, 0.2], [-3.3, 1.1, 0]),
        box([0.2, 2.2, 0.2], [0, 1.1, 0]),
        box([7, 0.08, 0.06], [0, 0, 0]).rotateZ(0.24).translate(0, 1.1, 0.05),
      ]),
      wood('#5a4634'),
      places,
    ),
  ];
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

const WALLS = ['#5f6b84', '#7a6558', '#5d7469', '#74607a', '#807250'];
const ROOFS = ['#6a3b3a', '#3d4660', '#5b4a35', '#4b3a55'];
const PAINTS = ['#a8483a', '#3f7088', '#a08638', '#5a5a66', '#7a4a80'];
