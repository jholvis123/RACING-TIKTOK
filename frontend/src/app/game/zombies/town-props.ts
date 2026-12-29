import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
} from 'three';

import { GroundPoint, ZombieWorldState } from '../../core/arcade-snapshot';
import { box, mergeAll } from '../track/geometry';

const MAX_POINTS = 64;

/** Lo que aparece y desaparece en el pueblo: barricadas, cajas y torretas. */
export class TownProps {
  readonly group = new Group();
  private readonly barricades: InstancedMesh;
  private readonly crates: InstancedMesh;
  private readonly turrets: InstancedMesh;
  private readonly beams: InstancedMesh;
  private readonly heights = new Map<number, number>();
  private readonly aims = new Map<number, number>();
  private readonly dummy = new Object3D();
  private readonly tint = new Color();

  constructor() {
    this.group.name = 'town-props';
    const plank = new MeshStandardMaterial({ roughness: 0.95 });
    this.barricades = this.instanced(
      mergeAll(
        [
          box([3, 0.3, 0.2], [0, 0.5, 0]),
          box([3, 0.3, 0.2], [0, 1.02, 0.02]),
          box([3, 0.3, 0.2], [0, 1.54, 0]),
          ...[-1.35, 0, 1.35].map((x) => box([0.26, 2.1, 0.26], [x, 1.05, 0.2])),
          box([2.6, 0.26, 0.14], [0, 0, 0]).rotateZ(0.6).translate(-0.3, 1.05, -0.16),
          box([2.6, 0.26, 0.14], [0, 0, 0]).rotateZ(-0.6).translate(0.3, 1.05, -0.16),
          ...[-1.1, 0, 1.1]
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
      MAX_POINTS,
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
    this.beams = this.instanced(
      new CylinderGeometry(0.3, 0.42, 14, 10, 1, true).translate(0, 7, 0),
      new MeshBasicMaterial({
        color: '#4affa0',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
      MAX_POINTS,
    );
    this.beams.castShadow = false;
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
      MAX_POINTS,
    );
  }

  update(world: ZombieWorldState, time: number, dt: number): void {
    this.place(this.barricades, world.barricades, (i) => {
      // Se desmorona al recibir golpes.
      const { angle, health } = world.barricades[i];
      this.dummy.rotation.set(0, angle, Math.sin(i * 7) * (1 - health / 100) * 0.12);
      this.dummy.scale.set(1, 0.5 + (health / 100) * 0.5, 1);
      this.barricades.setColorAt(i, this.tint.set('#6a2f22').lerp(SOUND_WOOD, health / 100));
    });
    this.place(this.crates, world.supplies, (i) => {
      this.dummy.position.y =
        this.fall(world.supplies[i], dt) + 0.12 + Math.sin(time * 3 + i) * 0.1;
      this.dummy.rotation.y = time * 0.9 + i;
    });
    this.place(this.beams, world.supplies, () => undefined);
    this.place(this.turrets, world.turrets, (i) => {
      this.dummy.rotation.y = this.aims.get(world.turrets[i].id) ?? 0;
    });
    for (const id of this.heights.keys()) {
      if (!world.supplies.some((supply) => supply.id === id)) {
        this.heights.delete(id);
      }
    }
  }

  /** Hacia dónde apunta una torreta. */
  aim(id: number, heading: number): void {
    this.aims.set(id, heading + Math.PI);
  }

  /** Las cajas caen del cielo. */
  private fall({ id }: GroundPoint, dt: number): number {
    const height = Math.max(0, (this.heights.get(id) ?? 16) - dt * 15);
    this.heights.set(id, height);
    return height;
  }

  dispose(): void {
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
