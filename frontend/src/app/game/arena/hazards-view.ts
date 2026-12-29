import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
} from 'three';

import { HazardState } from '../../core/arcade-snapshot';
import { ArcadeInterpolator, hazardKey, Spot } from '../arcade/arcade-interpolator';
import { Particles } from '../arcade/particles';
import { box, mergeAll } from '../track/geometry';

const MAX = 16;
const BOLT_SECONDS = 0.28;

/** Peligros del mapa: el aviso en el suelo y lo que ocurre cuando se cumple. */
export class HazardsView {
  readonly group = new Group();
  private readonly warnings: InstancedMesh;
  private readonly spikes: InstancedMesh;
  private readonly water: InstancedMesh;
  private readonly wolves: InstancedMesh;
  private readonly bolts: InstancedMesh;
  private readonly flashes = new Map<number, number>();
  private readonly known = new Map<number, HazardState>();
  private readonly headings = new Map<number, { x: number; z: number; angle: number }>();
  private readonly dummy = new Object3D();
  private readonly spot: Spot = { x: 0, z: 0, heading: 0 };
  private readonly tint = new Color();

  constructor(private readonly particles: Particles) {
    this.group.name = 'hazards';
    this.warnings = this.layer(
      new RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.spikes = this.layer(
      mergeAll(
        Array.from({ length: 9 }, (_, i) => {
          const angle = i * 2.4;
          const radius = 0.28 * Math.sqrt(i);
          return new ConeGeometry(0.1, 0.9, 5).translate(
            Math.cos(angle) * radius,
            0.45,
            Math.sin(angle) * radius,
          );
        }),
      ),
      new MeshStandardMaterial({ color: '#c8ced8', roughness: 0.3, metalness: 0.7 }),
      true,
    );
    this.water = this.layer(
      new CircleGeometry(1, 40).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({
        color: '#2a8ad8',
        roughness: 0.08,
        metalness: 0.2,
        transparent: true,
        opacity: 0.74,
      }),
    );
    this.wolves = this.layer(
      createWolf(),
      new MeshStandardMaterial({ color: '#5a5f6e', roughness: 0.9 }),
      true,
    );
    this.bolts = this.layer(
      createBolt(),
      new MeshBasicMaterial({
        color: new Color('#cfe4ff').multiplyScalar(3),
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
  }

  /** @returns La sacudida que debe sentir la cámara. */
  update(
    hazards: readonly HazardState[],
    motion: ArcadeInterpolator,
    time: number,
    dt: number,
  ): number {
    const layers = [this.warnings, this.spikes, this.water, this.wolves, this.bolts];
    layers.forEach((layer) => (layer.count = 0));
    let shake = 0;
    for (const hazard of hazards) {
      const place = motion.spotOf(hazardKey(hazard), this.spot) ?? hazard;
      const before = this.known.get(hazard.id);
      const hasStarted = hazard.warning <= 0 && (before?.warning ?? 1) > 0;
      this.known.set(hazard.id, hazard);
      this.dummy.position.set(place.x, 0.1, place.z);
      this.dummy.rotation.set(0, 0, 0);
      if (hazard.warning > 0 && hazard.kind !== 'BEAST') {
        const pulse = 0.9 + 0.1 * Math.sin(time * 14);
        this.put(this.warnings, hazard.radius * pulse, 1, WARNING[hazard.kind]);
        continue;
      }
      shake = Math.max(shake, this.act(hazard, place.x, place.z, time, dt, hasStarted));
    }
    this.strikeBolts(hazards, dt);
    const present = new Set(hazards.map(({ id }) => id));
    for (const id of this.known.keys()) {
      if (!present.has(id)) {
        this.known.delete(id);
        this.headings.delete(id);
      }
    }
    layers.forEach((layer) => {
      layer.visible = layer.count > 0;
      layer.instanceMatrix.needsUpdate = true;
      if (layer.instanceColor) {
        layer.instanceColor.needsUpdate = true;
      }
    });
    return shake;
  }

  private act(
    { id, kind, radius }: HazardState,
    x: number,
    z: number,
    time: number,
    dt: number,
    hasStarted: boolean,
  ): number {
    const burst = (color: Color, rate: number, size: number, rise = 1) => {
      if (Math.random() < dt * rate) {
        const angle = Math.random() * Math.PI * 2;
        const reach = Math.sqrt(Math.random()) * radius;
        this.particles.emit({
          x: x + Math.cos(angle) * reach,
          y: 0.4,
          z: z + Math.sin(angle) * reach,
          color,
          count: 1,
          speed: 0.5,
          rise,
          gravity: -0.3,
          size,
          life: 1.4,
        });
      }
    };
    switch (kind) {
      case 'LIGHTNING':
        if (hasStarted) {
          this.flashes.set(id, BOLT_SECONDS);
          this.particles.emit({
            x,
            y: 0.3,
            z,
            color: SPARK,
            count: 26,
            speed: 7,
            rise: 5,
            size: 0.5,
            glow: true,
          });
          return 0.22;
        }
        return 0;
      case 'TRAP':
        this.put(this.spikes, radius * 0.95, 1.1);
        return 0;
      case 'QUAKE':
        this.put(this.warnings, radius * ((time * 1.4) % 1), 1, DUST);
        burst(DUST, 30, 1.3, 1.6);
        return 0.13;
      case 'FLOOD':
        this.dummy.position.y = 0.16 + Math.sin(time * 1.6) * 0.05;
        this.put(this.water, radius, 1);
        burst(FOAM, 9, 0.7, 0.8);
        return 0;
      case 'POISON':
        this.put(this.warnings, radius, 1, POISON);
        burst(POISON, 34, 2.1, 0.6);
        return 0;
      case 'BEAST': {
        this.dummy.position.y = Math.abs(Math.sin(time * 9)) * 0.22;
        this.dummy.rotation.y = this.headingOf(id, x, z);
        this.dummy.rotation.x = Math.sin(time * 9) * 0.12;
        this.put(this.wolves, 1.25, 1.25);
        return 0;
      }
    }
  }

  private headingOf(id: number, x: number, z: number): number {
    const last = this.headings.get(id) ?? { x, z, angle: 0 };
    if (Math.hypot(x - last.x, z - last.z) > 0.02) {
      last.angle = Math.atan2(x - last.x, z - last.z);
      last.x = x;
      last.z = z;
    }
    this.headings.set(id, last);
    return last.angle;
  }

  private strikeBolts(hazards: readonly HazardState[], dt: number): void {
    for (const [id, left] of this.flashes) {
      const hazard = hazards.find((h) => h.id === id) ?? this.known.get(id);
      if (hazard) {
        this.dummy.position.set(hazard.x, 0, hazard.z);
        this.dummy.rotation.set(0, left * 40, 0);
        this.put(this.bolts, 0.5 + (left / BOLT_SECONDS) * 0.8, 1);
      }
      if (left <= dt) {
        this.flashes.delete(id);
      } else {
        this.flashes.set(id, left - dt);
      }
    }
  }

  private put(mesh: InstancedMesh, size: number, height: number, color?: Color): void {
    if (mesh.count >= MAX) {
      return;
    }
    this.dummy.scale.set(size, height, size);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.dummy.matrix);
    if (color) {
      mesh.setColorAt(mesh.count, this.tint.copy(color));
    }
    mesh.count++;
  }

  private layer(geometry: BufferGeometry, material: Material, castShadow = false): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, MAX);
    mesh.count = 0;
    mesh.castShadow = castShadow;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
}

function createWolf(): BufferGeometry {
  const leg = (x: number, z: number) => box([0.16, 0.6, 0.18], [x, 0.3, z]);
  return mergeAll([
    box([0.5, 0.5, 1.3], [0, 0.82, 0]),
    box([0.46, 0.46, 0.5], [0, 1.12, 0.8]),
    box([0.24, 0.2, 0.34], [0, 1, 1.16]),
    box([0.12, 0.22, 0.08], [-0.14, 1.42, 0.7]),
    box([0.12, 0.22, 0.08], [0.14, 1.42, 0.7]),
    box([0.14, 0.14, 0.6], [0, 0, 0]).rotateX(0.6).translate(0, 1, -0.85),
    leg(-0.17, 0.45),
    leg(0.17, 0.45),
    leg(-0.17, -0.45),
    leg(0.17, -0.45),
  ]);
}

/** Rayo quebrado que llega del cielo. */
function createBolt(): BufferGeometry {
  const points = [
    [0, 0],
    [0.7, 4],
    [-0.4, 7],
    [0.9, 11],
    [-0.2, 15],
    [0.8, 20],
    [0, 26],
  ];
  return mergeAll(
    points.slice(1).map(([x, y], i) => {
      const [fromX, fromY] = points[i];
      const length = Math.hypot(x - fromX, y - fromY);
      return new CylinderGeometry(0.2, 0.2, length + 0.15, 5)
        .rotateZ(-Math.atan2(x - fromX, y - fromY))
        .translate((x + fromX) / 2, (y + fromY) / 2, 0);
    }),
  );
}

const SPARK = new Color('#a8d0ff').multiplyScalar(1.5);
const DUST = new Color('#c8a070');
const FOAM = new Color('#d8f2ff');
const POISON = new Color('#6ad84a');
const ALERT = new Color('#ff3a2a').multiplyScalar(1.4);
const WARNING: Record<HazardState['kind'], Color> = {
  LIGHTNING: ALERT,
  TRAP: ALERT,
  QUAKE: new Color('#ff9a2a').multiplyScalar(1.3),
  FLOOD: new Color('#3aa8ff').multiplyScalar(1.3),
  BEAST: ALERT,
  POISON,
};
