import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';

import { GroundPoint, ZombieWorldState } from '../../core/arcade-snapshot';
import { createGlowTexture } from '../engine/canvas-texture';
import { damp } from '../engine/math';
import { box, mergeAll } from '../track/geometry';
import { TOWN } from './town';

const SEGMENTS = 5;
const MAX_POINTS = 24;

/** Lo que cambia de la base durante la partida: barrera, generador, suministros y torretas. */
export class BaseProps {
  readonly group = new Group();
  private readonly barricades: InstancedMesh;
  private readonly crates: InstancedMesh;
  private readonly turrets: InstancedMesh;
  private readonly core: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly light = new PointLight('#5affb0', 40, 26, 1.7);
  private readonly fire = new PointLight('#ff8a3a', 60, 24, 1.6);
  private readonly glow: Sprite;
  private readonly glowMap: CanvasTexture = createGlowTexture();
  private readonly heights = new Float32Array(SEGMENTS).fill(1);
  private readonly dummy = new Object3D();
  private readonly tint = new Color();

  constructor() {
    this.group.name = 'base';
    const plank = new MeshStandardMaterial({ roughness: 0.95 });
    this.barricades = this.instanced(
      mergeAll(
        [
          box([4.9, 0.34, 0.2], [0, 0.5, 0]),
          box([4.9, 0.34, 0.2], [0, 1.02, 0.02]),
          box([4.9, 0.34, 0.2], [0, 1.54, 0]),
          ...[-2.2, -0.75, 0.75, 2.2].map((x) => box([0.26, 2.1, 0.26], [x, 1.05, 0.2])),
          box([2.6, 0.26, 0.14], [0, 0, 0]).rotateZ(0.6).translate(-1, 1.05, -0.16),
          box([2.6, 0.26, 0.14], [0, 0, 0]).rotateZ(-0.6).translate(1, 1.05, -0.16),
          ...[-1.8, -0.6, 0.6, 1.8]
            .map((x) =>
              new CylinderGeometry(0.01, 0.1, 0.9, 5)
                .rotateX(-1.05)
                .translate(x, 1.5, -0.45)
                .toNonIndexed(),
            )
            .map((stake) => stake),
        ].map((part) => (part.index ? part.toNonIndexed() : part)),
      ),
      plank,
      SEGMENTS,
    );
    this.crates = this.instanced(
      mergeAll([
        box([0.95, 0.75, 0.95], [0, 0.38, 0]),
        box([1.02, 0.14, 0.2], [0, 0.7, 0]),
        box([0.2, 0.14, 1.02], [0, 0.71, 0]),
      ]),
      new MeshStandardMaterial({ color: '#3f8a5a', roughness: 0.6, emissive: '#0c3a20' }),
      MAX_POINTS,
    );
    this.turrets = this.instanced(
      mergeAll([
        new CylinderGeometry(0.4, 0.6, 0.7, 8).translate(0, 0.35, 0).toNonIndexed(),
        box([0.66, 0.5, 0.9], [0, 1.05, 0]).toNonIndexed(),
        new CylinderGeometry(0.06, 0.06, 1.1, 6)
          .rotateX(Math.PI / 2)
          .translate(0.15, 1.08, -0.9)
          .toNonIndexed(),
        new CylinderGeometry(0.06, 0.06, 1.1, 6)
          .rotateX(Math.PI / 2)
          .translate(-0.15, 1.08, -0.9)
          .toNonIndexed(),
      ]),
      new MeshStandardMaterial({ color: '#6f8aa0', roughness: 0.4, metalness: 0.5 }),
      8,
    );
    const { x, z } = TOWN.generator;
    const machine = new Mesh(
      mergeAll([
        box([2.2, 0.4, 2.2], [0, 0.2, 0]).toNonIndexed(),
        new CylinderGeometry(0.75, 0.85, 0.5, 10).translate(0, 0.6, 0).toNonIndexed(),
        new CylinderGeometry(0.85, 0.75, 0.35, 10).translate(0, 2.6, 0).toNonIndexed(),
        ...[0, 1, 2, 3].map((i) =>
          box([0.14, 1.9, 0.14], [0, 0, 0])
            .translate(Math.sin((i * Math.PI) / 2) * 0.78, 1.65, Math.cos((i * Math.PI) / 2) * 0.78)
            .toNonIndexed(),
        ),
      ]),
      new MeshStandardMaterial({ color: '#4a5866', roughness: 0.45, metalness: 0.5 }),
    );
    machine.position.set(x, 0, z);
    machine.castShadow = true;
    this.core = new Mesh(new SphereGeometry(0.58, 16, 12), new MeshBasicMaterial());
    this.core.position.set(x, 1.7, z);
    this.light.position.set(x, 2.4, z);
    this.glow = new Sprite(
      new SpriteMaterial({ map: this.glowMap, transparent: true, depthWrite: false, opacity: 0.6 }),
    );
    this.glow.scale.setScalar(4.6);
    this.glow.position.copy(this.core.position);
    this.fire.position.set(-6, 2, 9);
    this.group.add(machine, this.core, this.glow, this.light, this.fire);
  }

  update(world: ZombieWorldState, time: number, dt: number): void {
    world.barricades.slice(0, SEGMENTS).forEach(({ x, health }, i) => {
      // Se desmorona al recibir golpes y se levanta al repararla.
      const wanted = health <= 0 ? 0.12 : 0.55 + (health / 100) * 0.45;
      this.heights[i] = damp(this.heights[i], wanted, 7, dt);
      this.dummy.position.set(x, 0, 0);
      this.dummy.rotation.set(
        health <= 0 ? 0.9 : 0,
        0,
        Math.sin(x * 7) * (1 - health / 100) * 0.12,
      );
      this.dummy.scale.set(1, this.heights[i], 1);
      this.dummy.updateMatrix();
      this.barricades.setMatrixAt(i, this.dummy.matrix);
      this.barricades.setColorAt(i, this.tint.set('#6a2f22').lerp(SOUND_WOOD, health / 100));
    });
    this.barricades.count = Math.min(SEGMENTS, world.barricades.length);
    this.flush(this.barricades);
    this.place(this.crates, world.supplies, (i) => {
      this.dummy.position.y = 0.12 + Math.sin(time * 3 + i) * 0.1;
      this.dummy.rotation.y = time * 0.9 + i;
    });
    this.place(this.turrets, world.turrets, (i) => {
      this.dummy.rotation.y = Math.sin(time * 1.4 + i) * 0.5;
    });

    const health = world.baseHealth / 100;
    this.tint.set('#ff3a24').lerp(POWERED, health);
    const pulse = 1 + 0.18 * Math.sin(time * (health < 0.35 ? 13 : 3.5));
    this.core.material.color.copy(this.tint).multiplyScalar(1.6 * pulse);
    this.glow.material.color.copy(this.tint);
    this.light.color.copy(this.tint);
    this.light.intensity = 46 * pulse;
    this.fire.intensity = 58 + Math.sin(time * 17) * 9 + Math.sin(time * 29) * 7;
  }

  dispose(): void {
    this.glowMap.dispose();
    this.group.removeFromParent();
  }

  private place(
    mesh: InstancedMesh,
    points: readonly GroundPoint[],
    adjust: (index: number) => void,
  ): void {
    mesh.count = Math.min(points.length, mesh.instanceMatrix.count);
    points.slice(0, mesh.count).forEach(({ x, z }, i) => {
      this.dummy.position.set(x, 0, z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      adjust(i);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.flush(mesh);
  }

  private flush(mesh: InstancedMesh): void {
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }

  private instanced(
    geometry: ConstructorParameters<typeof InstancedMesh>[0],
    material: Material,
    count: number,
  ): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
}

const SOUND_WOOD = new Color('#a87a4c');
const POWERED = new Color('#3affa0');
