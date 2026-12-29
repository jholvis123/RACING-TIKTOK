import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
} from 'three';

import { TrackItemKind, TrackItemState } from '../../core/race-snapshot';
import { seededRandom } from '../engine/math';
import { TrafficLayout } from '../state/traffic-layout';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { box, mergeAll } from './geometry';
import { applyPlacement, besideTrack } from './placement';
import { TrackPath } from './track-path';

const MAX_ITEMS = 80;
/** Metros que cae un meteorito por segundo. */
const FALL_SPEED = 26;
const GROUND = 0.035;

interface Layer {
  readonly mesh: InstancedMesh;
}

/** Obstáculos y ayudas que coloca el servidor. La pantalla solo los dibuja donde están. */
export class TrackItemsView {
  readonly group = new Group();
  private readonly layers: Record<TrackItemKind, Layer>;
  private readonly targets: Layer;
  private readonly tails: Layer;
  private readonly dummy = new Object3D();
  private time = 0;

  constructor(
    private readonly path: TrackPath,
    uniforms: ThemeUniforms,
  ) {
    this.group.name = 'track-items';
    const rock = createRock();
    this.layers = {
      BOOST: this.layer(
        new PlaneGeometry(2.7, 6.5).rotateX(-Math.PI / 2),
        createPadMaterial(uniforms, '#28f0ff'),
      ),
      OIL: this.layer(
        new CircleGeometry(1.45, 20).rotateX(-Math.PI / 2).scale(1, 1, 1.5),
        new MeshStandardMaterial({
          color: '#05060a',
          roughness: 0.08,
          metalness: 0.4,
          transparent: true,
          opacity: 0.88,
          polygonOffset: true,
          polygonOffsetFactor: -4,
        }),
      ),
      ROCK: this.layer(
        rock,
        new MeshStandardMaterial({ color: '#7a6a66', roughness: 0.95, flatShading: true }),
        true,
      ),
      RAMP: this.layer(
        createRamp(),
        new MeshStandardMaterial({ color: '#ffb020', roughness: 0.5, emissive: '#5a2c00' }),
        true,
      ),
      METEOR: this.layer(
        rock.clone().scale(1.25, 1.25, 1.25),
        new MeshStandardMaterial({
          color: '#3a2018',
          emissive: '#ff5a10',
          emissiveIntensity: 1.6,
          flatShading: true,
        }),
      ),
    };
    this.targets = this.layer(
      new RingGeometry(1.3, 1.75, 28).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: new Color('#ff3020').multiplyScalar(1.8), transparent: true }),
    );
    this.tails = this.layer(
      new ConeGeometry(1.15, 9, 10, 1, true).translate(0, 5, 0),
      new MeshBasicMaterial({
        color: new Color('#ff7a20').multiplyScalar(1.3),
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
  }

  update(items: readonly TrackItemState[], dt: number): void {
    this.time += dt;
    const all = [...Object.values(this.layers), this.targets, this.tails];
    all.forEach(({ mesh }) => (mesh.count = 0));
    for (const item of items) {
      const place = besideTrack(this.path, item.distance, TrafficLayout.lateralOffset(item.lane));
      applyPlacement(this.dummy, place);
      const height = item.kind === 'METEOR' ? item.fall * FALL_SPEED : 0;
      if (item.kind === 'METEOR') {
        this.dummy.position.y = GROUND + 0.03;
        this.dummy.scale.setScalar(1 + 0.25 * Math.sin(this.time * 12));
        this.push(this.targets);
        this.dummy.scale.setScalar(1);
        // Cae en diagonal: se ve venir desde la cámara trasera.
        this.dummy.position.set(place.position.x + height * 0.3, height + 0.7, place.position.z);
        this.dummy.rotation.set(0, 0, -0.29);
        this.push(this.tails);
        this.dummy.rotation.set(this.time * 5, item.id, this.time * 3);
      } else {
        this.dummy.position.y =
          item.kind === 'BOOST' || item.kind === 'OIL' ? GROUND : item.kind === 'ROCK' ? 0.45 : 0;
        if (item.kind === 'ROCK') {
          this.dummy.rotation.y = item.id * 2.4;
        }
      }
      this.push(this.layers[item.kind]);
    }
    all.forEach(({ mesh }) => {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.children.slice().forEach((child) => {
      const mesh = child as InstancedMesh;
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    });
  }

  private push({ mesh }: Layer): void {
    if (mesh.count < MAX_ITEMS) {
      this.dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++, this.dummy.matrix);
    }
  }

  private layer(geometry: BufferGeometry, material: Material, castShadow = false): Layer {
    const mesh = new InstancedMesh(geometry, material, MAX_ITEMS);
    mesh.count = 0;
    mesh.castShadow = castShadow;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return { mesh };
  }
}

function createRock(): BufferGeometry {
  const rock = new IcosahedronGeometry(0.95, 1);
  const position = rock.getAttribute('position');
  const random = seededRandom(5);
  const moved = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const key = [x, y, z].map((v) => v.toFixed(3)).join();
    const factor = moved.get(key) ?? 0.75 + random() * 0.45;
    moved.set(key, factor);
    position.setXYZ(i, x * factor, y * factor * 0.85, z * factor);
  }
  rock.computeVertexNormals();
  return rock;
}

/** Cuña de tres listones que sube en el sentido de la marcha. */
function createRamp(): BufferGeometry {
  return mergeAll([
    box([2.7, 0.12, 3.6], [0, 0, 0]).rotateX(-0.27).translate(0, 0.5, 0),
    box([0.16, 0.95, 0.16], [-1.2, 0.47, 1.6]),
    box([0.16, 0.95, 0.16], [1.2, 0.47, 1.6]),
  ]);
}

/** Flechas que corren hacia delante. */
function createPadMaterial(uniforms: ThemeUniforms, color: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uColor: { value: new Color(color) } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      void main() {
        // La placa se tiende con la v hacia atrás: se invierte para que apunte hacia delante.
        float along = 1.0 - vUv.y;
        float arrow = fract((along - abs(vUv.x - 0.5) * 0.7) * 3.0 - uTime * 2.2);
        float edge = step(abs(vUv.x - 0.5), 0.47);
        float border = 1.0 - step(abs(vUv.x - 0.5), 0.42);
        float level = smoothstep(0.35, 0.5, arrow) * (1.0 - smoothstep(0.85, 1.0, arrow));
        gl_FragColor = vec4(uColor * (level * 1.15 + border * 0.9 + 0.12) * edge, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
