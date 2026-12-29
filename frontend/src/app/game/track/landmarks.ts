import {
  AdditiveBlending,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';

import { createNeonMaterial } from '../rendering/neon-material';
import { NOISE_GLSL } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { mergeAll } from './geometry';
import { besideTrack, facingTrack, instantiate, Placement } from './placement';
import { createTrackFrame, TrackPath } from './track-path';

const TUNNEL_WIDTH = 12.4;
const TUNNEL_HEIGHT = 8.6;
const ARCH_POINTS = 14;

/** Puntos libres a los lados de la pista, sin invadir otro tramo. */
export function scatter(
  path: TrackPath,
  random: () => number,
  { spacing, near, far, clearance }: Record<'spacing' | 'near' | 'far' | 'clearance', number>,
  scale: () => Placement['scale'] = () => 0.8 + random() * 0.7,
): Placement[] {
  const spots: Placement[] = [];
  for (let start = 0; start < path.length; start += spacing) {
    for (const side of [-1, 1]) {
      const place = besideTrack(
        path,
        start + random() * spacing,
        side * (near + random() * (far - near)),
      );
      if (path.distanceToCenterLine(place.position.x, place.position.z) >= clearance) {
        spots.push({
          position: place.position.setY(-0.2),
          angle: random() * Math.PI * 2,
          scale: scale(),
        });
      }
    }
  }
  return spots;
}

/** Túnel con nervios de luz, entre dos distancias. */
export function buildTunnel(
  path: TrackPath,
  from: number,
  length: number,
  uniforms: ThemeUniforms,
  isRock = false,
): Object3D[] {
  const shell = new Mesh(
    createVault(path, from, length),
    new MeshStandardMaterial({
      color: isRock ? '#6d6259' : '#1a1830',
      roughness: isRock ? 1 : 0.35,
      metalness: isRock ? 0 : 0.5,
      flatShading: isRock,
      side: DoubleSide,
    }),
  );
  shell.name = 'tunnel';
  const rib = createRib();
  const count = Math.floor(length / 7);
  const places = (parity: number) =>
    Array.from({ length: count }, (_, i) => i)
      .filter((i) => i % 2 === parity)
      .map((i) => besideTrack(path, from + 1.5 + i * 7));
  return [
    shell,
    ...[uniforms.uNeonLeft, uniforms.uNeonRight].map((color, i) =>
      instantiate(rib.clone(), createNeonMaterial(color, uniforms.uNeonIntensity), places(i)),
    ),
  ];
}

function archPoint(index: number, inset = 0): [number, number] {
  const angle = (index / ARCH_POINTS) * Math.PI;
  return [
    Math.cos(angle) * (TUNNEL_WIDTH - inset),
    // Paredes casi rectas y techo suave.
    Math.sin(angle) ** 0.7 * (TUNNEL_HEIGHT - inset),
  ];
}

function createVault(path: TrackPath, from: number, length: number): BufferGeometry {
  const rows = Math.ceil(length / 3);
  const frame = createTrackFrame();
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const { position, right } = path.frameAt(from + (r / rows) * length, frame);
    for (let i = 0; i <= ARCH_POINTS; i++) {
      const [x, y] = archPoint(i);
      positions.push(position.x + right.x * x, y - 0.1, position.z + right.z * x);
      if (r < rows && i < ARCH_POINTS) {
        const a = r * (ARCH_POINTS + 1) + i;
        const b = a + ARCH_POINTS + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createRib(): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= ARCH_POINTS; i++) {
    const [x, y] = archPoint(i, 0.15);
    positions.push(x, y, -0.16, x, y, 0.16);
    if (i < ARCH_POINTS) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildCacti(places: readonly Placement[]): InstancedMesh {
  const trunk = new CapsuleGeometry(0.42, 3.4, 3, 8).translate(0, 1.9, 0);
  const arm = (side: number, height: number) => [
    new CapsuleGeometry(0.26, 0.9, 3, 7).rotateZ(Math.PI / 2).translate(side * 0.75, height, 0),
    new CapsuleGeometry(0.26, 1.2, 3, 7).translate(side * 1.25, height + 0.65, 0),
  ];
  const cacti = instantiate(
    mergeAll([trunk, ...arm(1, 2), ...arm(-1, 1.5)]),
    new MeshStandardMaterial({ color: '#4c7a3c', roughness: 0.9 }),
    places,
  );
  cacti.castShadow = true;
  return cacti;
}

export function buildPines(places: readonly Placement[]): InstancedMesh[] {
  const layers = [0, 1, 2].map((i) =>
    new ConeGeometry(2.3 - i * 0.55, 3, 8).translate(0, 2.6 + i * 1.7, 0),
  );
  const leaves = instantiate(
    mergeAll(layers),
    new MeshStandardMaterial({ color: '#2c5c3a', roughness: 1, flatShading: true }),
    places,
  );
  leaves.castShadow = true;
  return [
    leaves,
    instantiate(
      new ConeGeometry(0.75, 1.1, 8).translate(0, 7.1, 0),
      new MeshStandardMaterial({ color: '#f2f7fb', roughness: 0.9 }),
      places,
    ),
    instantiate(
      new CylinderGeometry(0.28, 0.36, 1.6, 6).translate(0, 0.7, 0),
      new MeshStandardMaterial({ color: '#5a4030', roughness: 1 }),
      places,
    ),
  ];
}

/** Rocas y mesetas: el mismo sólido, estirado de otra forma. */
export function buildRocks(places: readonly Placement[], color: string): InstancedMesh {
  const rocks = instantiate(
    new IcosahedronGeometry(1, 0).translate(0, 0.45, 0),
    new MeshStandardMaterial({ color, roughness: 1, flatShading: true }),
    places,
  );
  rocks.castShadow = true;
  return rocks;
}

export function buildMesas(
  random: () => number,
  color: string,
  snow: string | null,
): InstancedMesh[] {
  const places = Array.from({ length: 34 }, (): Placement => {
    const angle = random() * Math.PI * 2;
    const radius = 340 + random() * 330;
    return {
      position: new Vector3(Math.cos(angle) * radius, -1, Math.sin(angle) * radius),
      scale: new Vector3(30 + random() * 45, 28 + random() * 70, 30 + random() * 45),
      angle: random() * 6,
    };
  });
  const material = new MeshStandardMaterial({ color, roughness: 1, flatShading: true });
  const base = snow
    ? new ConeGeometry(1.25, 1, 7, 3).translate(0, 0.5, 0)
    : new CylinderGeometry(0.72, 1.05, 1, 9, 3).translate(0, 0.5, 0);
  const meshes = [instantiate(base, material, places)];
  if (snow) {
    meshes.push(
      instantiate(
        new ConeGeometry(0.47, 0.37, 7).translate(0, 0.83, 0),
        new MeshStandardMaterial({ color: snow, roughness: 0.9, flatShading: true }),
        places,
      ),
    );
  }
  return meshes;
}

/** Cristales luminosos en racimos. */
export function buildCrystals(
  places: readonly Placement[],
  uniforms: ThemeUniforms,
): InstancedMesh[] {
  const shard = (x: number, z: number, height: number, lean: number) =>
    new OctahedronGeometry(1, 0)
      .scale(0.5, height, 0.5)
      .rotateZ(lean)
      .translate(x, height * 0.7, z);
  const cluster = () =>
    mergeAll([
      shard(0, 0, 3.4, 0.06),
      shard(0.9, 0.3, 2.1, -0.3),
      shard(-0.9, -0.2, 2.4, 0.32),
      shard(0.2, -0.9, 1.5, -0.12),
    ]);
  return [uniforms.uNeonLeft, uniforms.uNeonRight].map((color, parity) => {
    const material = new MeshStandardMaterial({
      color: color.value,
      emissive: color.value,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.1,
      flatShading: true,
    });
    return instantiate(
      cluster(),
      material,
      places.filter((_, i) => i % 2 === parity),
    );
  });
}

/** Torres junto a la pista: hacen de cañón de ciudad. */
export function buildTowers(places: readonly Placement[], uniforms: ThemeUniforms): InstancedMesh {
  const material = new ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: /* glsl */ `
      varying vec3 vLocal, vFace;
      varying float vDepth, vHeight;
      flat varying float vSeed;
      void main() {
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vLocal = position * size;
        vHeight = size.y;
        vFace = normal;
        vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.271);
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal, vFace;
      varying float vDepth, vHeight;
      flat varying float vSeed;
      uniform vec3 uBuilding, uFog, uNeonLeft, uNeonRight;
      uniform float uFogDensity, uTime;
      ${NOISE_GLSL}
      void main() {
        bool lateral = abs(vFace.x) > 0.5;
        vec2 wall = lateral ? vLocal.zy : vLocal.xy;
        vec3 accent = vSeed > 0.5 ? uNeonLeft : uNeonRight;
        vec3 color = uBuilding * (0.8 + 0.5 * vSeed) * (lateral ? 0.8 : 1.1);
        if (abs(vFace.y) < 0.5) {
          vec2 cell = wall / vec2(1.5, 2.6), id = floor(cell), f = fract(cell);
          float pane = step(0.14, f.x) * step(f.x, 0.86) * step(0.3, f.y) * step(f.y, 0.78);
          float pick = hash21(id + vSeed * 71.0);
          color = mix(color, mix(vec3(1.0, 0.78, 0.5), vec3(0.5, 0.85, 1.0), step(0.6, pick)) * 1.05, pane * step(0.62, pick));
          float line = step(0.93, fract(wall.y / 13.0 + vSeed)) + step(vHeight - 0.8, vLocal.y);
          color = mix(color, accent * 2.1, clamp(line, 0.0, 1.0));
          // Pantalla publicitaria animada.
          vec2 screen = (wall - vec2(0.0, 11.0 + vSeed * 8.0)) / vec2(3.2, 4.6);
          if (vSeed > 0.35 && abs(screen.x) < 1.0 && abs(screen.y) < 1.0) {
            float wave = 0.5 + 0.5 * sin(screen.y * 5.0 + screen.x * 3.0 * sin(uTime * 0.4 + vSeed * 9.0) + uTime * 1.5);
            color = mix(uNeonRight, uNeonLeft, wave) * (0.75 + 0.35 * step(0.5, fract(screen.y * 9.0)));
          }
        }
        float haze = vDepth * uFogDensity;
        gl_FragColor = vec4(mix(color, uFog, 1.0 - exp(-haze * haze)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return instantiate(
    mergeAll([createBlock(0.5, 0, 1), createBlock(0.34, 0.98, 1.12)]),
    material,
    places,
  );
}

function createBlock(half: number, bottom: number, top: number): BufferGeometry {
  return new CylinderGeometry(half * Math.SQRT2, half * Math.SQRT2, top - bottom, 4, 1)
    .rotateY(Math.PI / 4)
    .toNonIndexed()
    .translate(0, (top + bottom) / 2, 0);
}

/** Cascada sobre una pared de roca, junto a la pista. */
export function buildWaterfall(
  path: TrackPath,
  distance: number,
  side: number,
  uniforms: ThemeUniforms,
  rock: string,
): Object3D[] {
  const place = facingTrack(path, distance, side * 30);
  const cliff = new Mesh(
    mergeAll(
      [-2, -1, 0, 1, 2].map((i) =>
        new IcosahedronGeometry(1, 1)
          .scale(9, 17 + (i % 2 ? 4 : 0) - Math.abs(i) * 2, 8)
          .translate(i * 8.5, 5, -7),
      ),
    ),
    new MeshStandardMaterial({ color: rock, roughness: 1, flatShading: true }),
  );
  const water = new Mesh(
    new PlaneGeometry(9, 21, 1, 1).translate(0, 9.5, 2.2),
    new ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uTint: { value: new Color('#9fe6ff') } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uTint;
        ${NOISE_GLSL}
        void main() {
          float streaks = noise(vec2(vUv.x * 26.0, vUv.y * 3.0 + uTime * 3.2));
          float foam = noise(vec2(vUv.x * 9.0, vUv.y * 9.0 + uTime * 5.0)) * (1.0 - smoothstep(0.0, 0.25, vUv.y));
          float edge = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
          gl_FragColor = vec4(uTint * (0.55 + streaks * 0.6) + foam * 0.6, edge * (0.62 + streaks * 0.35));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  return [cliff, water].map((mesh) => {
    mesh.position.copy(place.position);
    mesh.rotation.y = place.angle;
    return mesh;
  });
}
