import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

import { TRACK } from '../config/scene-config';
import { createGlowTexture } from '../engine/canvas-texture';
import { seededRandom } from '../engine/math';
import { alignToTrack } from './track-builder';
import { createTrackFrame, TrackPath } from './track-path';
import { createCrowdTexture, createWindowsTexture } from './track-textures';

export const SUN_DIRECTION = new Vector3(-0.55, 0.34, 0.76).normalize();
export const HORIZON_COLOR = '#c4577a';

type Random = () => number;

/** Cielo, terreno, ciudad, árboles, focos y gradas. */
export function buildScenery(path: TrackPath): Group {
  const random = seededRandom(1234);
  const scenery = new Group();
  scenery.name = 'scenery';
  scenery.add(
    buildSky(),
    buildGround(),
    buildMountains(random),
    buildCity(path, random),
    ...buildTrees(path, random),
    ...buildFloodlights(path),
    ...buildGrandstands(path),
  );
  return scenery;
}

function buildSky(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      sunDirection: { value: SUN_DIRECTION },
      zenith: { value: new Color('#1b1a52') },
      middle: { value: new Color('#7a3a8f') },
      horizon: { value: new Color('#ff8a5c') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDirection, zenith, middle, horizon;
      varying vec3 vDirection;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 dir = normalize(vDirection);
        float h = max(dir.y, 0.0);
        vec3 color = mix(horizon, middle, smoothstep(0.0, 0.22, h));
        color = mix(color, zenith, smoothstep(0.18, 0.65, h));
        vec2 cloudUv = dir.xz / (h + 0.12) * 1.6;
        float cloud = noise(cloudUv) * 0.6 + noise(cloudUv * 2.7) * 0.4;
        color = mix(color, vec3(1.0, 0.62, 0.55), smoothstep(0.55, 0.85, cloud) * 0.45 * (1.0 - h));
        float sun = max(dot(dir, sunDirection), 0.0);
        color += vec3(1.0, 0.6, 0.3) * (pow(sun, 12.0) * 0.35 + pow(sun, 900.0) * 2.0);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1400, 32, 16), material);
  sky.name = 'sky';
  sky.renderOrder = -1;
  return sky;
}

function buildGround(): Mesh {
  const ground = new Mesh(
    new CircleGeometry(1300, 48),
    new MeshStandardMaterial({ color: '#2c4a3a', roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.receiveShadow = true;
  return ground;
}

function buildMountains(random: Random): Mesh {
  const segments = 90;
  const radius = 1000;
  const peaks = Array.from({ length: segments }, () => 50 + random() * 120);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    positions.push(x, -5, z, x, peaks[i % segments], z);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return new Mesh(
    geometry,
    new MeshBasicMaterial({ color: '#5b2f66', side: DoubleSide, fog: false }),
  );
}

function buildCity(path: TrackPath, random: Random): InstancedMesh {
  const windows = new MeshBasicMaterial({ map: createWindowsTexture() });
  const roof = new MeshStandardMaterial({ color: '#191628', roughness: 1 });
  const spots = scatter(path, random, {
    count: 150,
    clearance: 45,
    minRadius: 250,
    maxRadius: 520,
  });
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  return instantiate(box, [windows, windows, roof, roof, windows, windows], spots, (dummy) => {
    dummy.rotation.y = Math.floor(random() * 4) * (Math.PI / 2) + random() * 0.3;
    dummy.scale.set(16 + random() * 18, 28 + random() ** 2 * 115, 16 + random() * 18);
  });
}

function buildTrees(path: TrackPath, random: Random): InstancedMesh[] {
  const spots = scatter(path, random, { count: 420, clearance: 18, minRadius: 0, maxRadius: 330 });
  const scales = spots.map(() => 0.75 + random() * 0.9);
  const place = (dummy: Object3D, i: number) => dummy.scale.setScalar(scales[i]);
  return [
    instantiate(
      new CylinderGeometry(0.22, 0.34, 1.8, 5).translate(0, 0.9, 0),
      new MeshStandardMaterial({ color: '#4a3328', roughness: 1 }),
      spots,
      place,
    ),
    instantiate(
      new ConeGeometry(2, 5.4, 7).translate(0, 4.2, 0),
      new MeshStandardMaterial({ color: '#2f6b4c', roughness: 0.95, flatShading: true }),
      spots,
      place,
    ),
  ];
}

function buildFloodlights(path: TrackPath): InstancedMesh[] {
  const spacing = 48;
  const frame = createTrackFrame();
  const bases: Vector3[] = [];
  const pools: Vector3[] = [];
  const angles: number[] = [];
  for (let i = 0; i < Math.floor(path.length / spacing); i++) {
    path.frameAt(i * spacing + spacing / 2, frame);
    const side = i % 2 ? 1 : -1;
    bases.push(
      frame.position.clone().addScaledVector(frame.right, side * (TRACK.barrierOffset + 2)),
    );
    pools.push(
      frame.position
        .clone()
        .addScaledVector(frame.right, side * 5)
        .setY(0.06),
    );
    angles.push(Math.atan2(-frame.right.x * side, -frame.right.z * side));
  }
  const face = (dummy: Object3D, i: number) => (dummy.rotation.y = angles[i]);
  const metal = new MeshStandardMaterial({ color: '#30344a', roughness: 0.5, metalness: 0.6 });
  const pool = new PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  return [
    instantiate(new CylinderGeometry(0.12, 0.2, 11, 6).translate(0, 5.5, 0), metal, bases, face),
    instantiate(new BoxGeometry(0.18, 0.18, 3.4).translate(0, 11, 1.6), metal, bases, face),
    instantiate(
      new BoxGeometry(1.5, 0.16, 0.8).translate(0, 10.85, 3),
      new MeshBasicMaterial({ color: '#fff1d0', toneMapped: false }),
      bases,
      face,
    ),
    instantiate(
      pool,
      new MeshBasicMaterial({
        map: createGlowTexture(),
        color: '#ffd9a0',
        transparent: true,
        opacity: 0.22,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      pools,
      face,
    ),
  ];
}

function buildGrandstands(path: TrackPath): Group[] {
  const crowd = new MeshStandardMaterial({ map: createCrowdTexture(), roughness: 1 });
  const structure = new MeshStandardMaterial({ color: '#3a3f5c', roughness: 0.7 });
  const slope = new PlaneGeometry(34, 11).rotateX(-Math.PI / 5).translate(0, 4.4, 0);
  const roof = new BoxGeometry(35, 0.3, 10).translate(0, 10.6, -1.5);
  const back = new BoxGeometry(35, 10.4, 0.4).translate(0, 5.2, -6);
  return [-60, -22, 24, 62].flatMap((distance) =>
    [-1, 1].map((side) => {
      const stand = new Group();
      stand.add(new Mesh(slope, crowd), new Mesh(roof, structure), new Mesh(back, structure));
      const holder = new Group();
      stand.position.x = -side * (TRACK.barrierOffset + 9);
      stand.rotation.y = side * (Math.PI / 2);
      holder.add(stand);
      alignToTrack(holder, path, distance);
      return holder;
    }),
  );
}

interface ScatterOptions {
  readonly count: number;
  /** Distancia mínima al eje de la pista. */
  readonly clearance: number;
  readonly minRadius: number;
  readonly maxRadius: number;
}

function scatter(path: TrackPath, random: Random, options: ScatterOptions): Vector3[] {
  const spots: Vector3[] = [];
  const maxAttempts = options.count * 20;
  for (let attempt = 0; attempt < maxAttempts && spots.length < options.count; attempt++) {
    const angle = random() * Math.PI * 2;
    const span = options.maxRadius - options.minRadius;
    const radius = options.minRadius + Math.sqrt(random()) * span;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // Las gradas ocupan los laterales de la recta principal.
    const nearStands = Math.abs(x - 170) < 34 && z > -65 && z < 110;
    if (!nearStands && path.distanceToCenterLine(x, z) > options.clearance) {
      spots.push(new Vector3(x, 0, z));
    }
  }
  return spots;
}

function instantiate(
  geometry: BufferGeometry,
  material: Material | Material[],
  spots: readonly Vector3[],
  arrange: (dummy: Object3D, index: number) => void,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, spots.length);
  const dummy = new Object3D();
  const matrix = new Matrix4();
  spots.forEach((spot, i) => {
    dummy.position.copy(spot);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    arrange(dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, matrix.copy(dummy.matrix));
  });
  mesh.computeBoundingSphere();
  return mesh;
}
