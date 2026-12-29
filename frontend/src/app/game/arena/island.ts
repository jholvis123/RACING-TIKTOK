import {
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  Vector3,
} from 'three';

import { seededRandom } from '../engine/math';
import { NOISE_GLSL, patchShader } from '../rendering/shader-patch';
import { box, mergeAll } from '../track/geometry';
import { instantiate, Placement } from '../track/placement';

/** Metros; coincide con el mundo del servidor. */
export const ISLAND_RADIUS = 44;
const EDGE = ISLAND_RADIUS + 2;

const standard = (color: string, flatShading = false) =>
  new MeshStandardMaterial({ color, roughness: 0.95, flatShading });

/** Isla flotante con árboles, chozas y una atalaya. */
export function buildIsland(time: { value: number }): Group {
  const island = new Group();
  island.name = 'island';
  const random = seededRandom(12);
  island.add(
    buildTop(),
    buildUnderside(random),
    buildSea(time),
    ...buildForest(random),
    ...buildHuts(),
    ...buildWatchtower(),
    ...buildIslets(random),
  );
  return island;
}

function buildTop(): Mesh {
  const material = patchShader(new MeshStandardMaterial({ roughness: 0.95 }), {
    uniforms: {},
    vertex: {
      '#include <common>': '#include <common>\nvarying vec2 vGround;',
      '#include <begin_vertex>': '#include <begin_vertex>\nvGround = position.xz;',
    },
    fragment: {
      '#include <common>': `#include <common>\nvarying vec2 vGround;\n${NOISE_GLSL}`,
      '#include <color_fragment>': /* glsl */ `
        float radius = length(vGround);
        float fine = noise(vGround * 5.0), broad = noise(vGround * 0.22 + 3.0);
        vec3 grass = mix(vec3(0.14, 0.38, 0.1), vec3(0.33, 0.56, 0.16), broad);
        grass *= 0.82 + 0.3 * fine;
        grass = mix(grass, grass * 0.86, step(0.5, fract((vGround.x + vGround.y) / 7.0)) * 0.5);
        // Dos caminos de tierra que se cruzan.
        float bend = sin(vGround.x * 0.11) * 5.0, other = cos(vGround.y * 0.09) * 6.0;
        float trail = min(abs(vGround.y - bend), abs(vGround.x + other));
        vec3 dirt = mix(vec3(0.5, 0.36, 0.2), vec3(0.64, 0.49, 0.3), fine);
        vec3 ground = mix(dirt, grass, smoothstep(1.3, 2.3, trail + fine * 0.7));
        vec3 sand = mix(vec3(0.78, 0.67, 0.42), vec3(0.88, 0.79, 0.55), fine);
        diffuseColor.rgb = mix(ground, sand, smoothstep(38.5, 41.0, radius + broad * 3.0));`,
    },
    key: 'island-top',
  });
  const top = new Mesh(new CircleGeometry(EDGE, 72).rotateX(-Math.PI / 2), material);
  top.receiveShadow = true;
  return top;
}

function crumple(geometry: BufferGeometry, random: () => number, amount: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  const moves = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = [x, y, z].map((v) => v.toFixed(2)).join();
    const factor = moves.get(key) ?? 1 + (random() - 0.5) * amount;
    moves.set(key, factor);
    position.setXYZ(i, x * factor, y, z * factor);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function buildUnderside(random: () => number): Mesh {
  const rock = new CylinderGeometry(EDGE, 7, 34, 34, 7, true).translate(0, -17, 0);
  const underside = new Mesh(crumple(rock, random, 0.16), standard('#8a6a4a', true));
  underside.scale.set(0.995, 1, 0.995);
  return underside;
}

/** Mar de nubes y agua muy por debajo. */
function buildSea(time: { value: number }): Mesh {
  const sea = new Mesh(
    new CircleGeometry(900, 48).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
        varying vec2 vPoint;
        void main() {
          vPoint = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vPoint;
        uniform float uTime;
        ${NOISE_GLSL}
        void main() {
          vec2 p = vPoint * 0.02;
          float cloud = noise(p + uTime * 0.03) * 0.6 + noise(p * 2.7 - uTime * 0.05) * 0.3 + noise(p * 7.0) * 0.1;
          float ripple = noise(vPoint * 0.35 + uTime * 0.6);
          vec3 water = mix(vec3(0.03, 0.25, 0.5), vec3(0.08, 0.45, 0.68), ripple);
          vec3 color = mix(water, vec3(0.93, 0.97, 1.0), smoothstep(0.5, 0.76, cloud));
          color = mix(color, vec3(0.6, 0.83, 0.95), smoothstep(120.0, 700.0, length(vPoint)));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  sea.position.y = -46;
  return sea;
}

/** Lo alto va en la orilla: entre la cámara y la pelea no hay nada que tape. */
const RIM = [35, 43] as const;

/** Reparto que deja despejados el centro y los caminos. */
function spots(random: () => number, count: number, near: number, far: number): Placement[] {
  return Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2;
    const radius = near + Math.sqrt(random()) * (far - near);
    return {
      position: new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius),
      angle: random() * 6,
      scale: 0.8 + random() * 0.6,
    };
  });
}

function buildForest(random: () => number): Object3D[] {
  const trees = spots(random, 46, ...RIM);
  const leaf = (x: number, y: number, z: number, size: number) =>
    new IcosahedronGeometry(size, 0).translate(x, y, z);
  const crowns = instantiate(
    mergeAll([leaf(0, 3.4, 0, 1.5), leaf(0.8, 2.8, 0.4, 1), leaf(-0.7, 2.9, -0.4, 1.1)]),
    standard('#ffffff', true),
    trees,
  );
  const greens = ['#3f8a3a', '#5aa53c', '#2f7444', '#7ab648', '#e08a4a'].map((c) => new Color(c));
  trees.forEach((_, i) => crowns.setColorAt(i, greens[i % (i % 7 === 0 ? 5 : 4)]));
  const trunks = instantiate(
    new CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0),
    standard('#6a4a30'),
    trees,
  );
  const rocks = instantiate(
    new IcosahedronGeometry(0.8, 0).scale(1.2, 0.8, 1).translate(0, 0.25, 0),
    standard('#8f959c', true),
    spots(random, 26, 12, 42),
  );
  const bushes = instantiate(
    mergeAll([leaf(0, 0.4, 0, 0.7), leaf(0.6, 0.3, 0.2, 0.5)]),
    standard('#4a9440', true),
    spots(random, 40, 8, 42),
  );
  const flowers = instantiate(
    mergeAll(
      [-0.3, 0.1, 0.4].map((x, i) =>
        new IcosahedronGeometry(0.11, 0).translate(x, 0.28, (i - 1) * 0.3),
      ),
    ),
    standard('#ffffff', true),
    spots(random, 90, 5, 41),
  );
  const petals = ['#ff6a8a', '#ffd84a', '#ffffff', '#b07aff'].map((c) => new Color(c));
  for (let i = 0; i < flowers.count; i++) {
    flowers.setColorAt(i, petals[i % petals.length]);
  }
  [crowns, trunks, rocks, bushes].forEach((mesh) => (mesh.castShadow = true));
  return [crowns, trunks, rocks, bushes, flowers];
}

function place(parts: readonly [BufferGeometry, Material][], placements: readonly Placement[]) {
  return parts.map(([geometry, material]): InstancedMesh => {
    const mesh = instantiate(geometry, material, placements);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

function buildHuts(): Object3D[] {
  return place(
    [
      [box([4, 2.6, 3.4], [0, 1.3, 0]), standard('#b98a5a')],
      [
        new CylinderGeometry(0.05, 3.5, 2, 4)
          .rotateY(Math.PI / 4)
          .scale(1, 1, 0.9)
          .translate(0, 3.6, 0),
        standard('#c04a3a', true),
      ],
      [
        mergeAll([box([1, 1.8, 0.1], [0, 0.9, 1.72]), box([0.8, 0.7, 0.1], [1.35, 1.5, 1.72])]),
        standard('#4a2f22'),
      ],
    ],
    [
      { position: new Vector3(-30, 0, -29), angle: 0.7 },
      { position: new Vector3(39, 0, -13), angle: -1.2 },
      { position: new Vector3(-40, 0, -8), angle: 1.4 },
    ],
  );
}

function buildWatchtower(): Object3D[] {
  const leg = (x: number, z: number) => box([0.3, 7, 0.3], [x, 3.5, z]);
  return place(
    [
      [
        mergeAll([
          leg(-1.7, -1.7),
          leg(1.7, -1.7),
          leg(-1.7, 1.7),
          leg(1.7, 1.7),
          box([4.4, 0.3, 4.4], [0, 7, 0]),
          box([4.4, 0.8, 0.16], [0, 7.7, -2.1]),
          box([4.4, 0.8, 0.16], [0, 7.7, 2.1]),
          box([0.16, 0.8, 4.4], [-2.1, 7.7, 0]),
          box([0.16, 0.8, 4.4], [2.1, 7.7, 0]),
          box([0.22, 2.8, 0.22], [-1.8, 8.6, -1.8]),
          box([0.22, 2.8, 0.22], [1.8, 8.6, -1.8]),
          box([0.22, 2.8, 0.22], [-1.8, 8.6, 1.8]),
          box([0.22, 2.8, 0.22], [1.8, 8.6, 1.8]),
          box([3.6, 0.2, 0.2], [0, 2.6, 1.7]),
          box([3.6, 0.2, 0.2], [0, 4.8, -1.7]),
        ]),
        standard('#9a6a3e'),
      ],
      [
        new ConeGeometry(3.7, 1.9, 4).rotateY(Math.PI / 4).translate(0, 10.9, 0),
        standard('#3f7ab0', true),
      ],
    ],
    [{ position: new Vector3(16, 0, -38), angle: 0.4 }],
  );
}

/** Islotes que flotan alrededor y dan escala. */
function buildIslets(random: () => number): Object3D[] {
  const places = Array.from({ length: 9 }, (_, i): Placement => {
    const angle = (i / 9) * Math.PI * 2 + random() * 0.4;
    const radius = 95 + random() * 75;
    return {
      position: new Vector3(
        Math.cos(angle) * radius,
        -14 + random() * 26,
        Math.sin(angle) * radius,
      ),
      angle: random() * 6,
      scale: 0.7 + random() * 1.4,
    };
  });
  return [
    instantiate(
      crumple(new ConeGeometry(8, 12, 9, 3).rotateX(Math.PI).translate(0, -6, 0), random, 0.3),
      standard('#8a6a4a', true),
      places,
    ),
    instantiate(new CylinderGeometry(8.2, 7.8, 1.2, 9), standard('#5aa53c', true), places),
    instantiate(
      new IcosahedronGeometry(2.4, 0).translate(0.8, 3, 0),
      standard('#3f8a3a', true),
      places,
    ),
  ];
}
