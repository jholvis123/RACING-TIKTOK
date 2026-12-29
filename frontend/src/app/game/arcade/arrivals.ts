import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from 'three';

import { ArcadeSnapshot } from '../../core/arcade-snapshot';

const SECONDS = 5;
const MAX = 24;

/** Columna de luz sobre quien acaba de entrar: en segundos encuentra su personaje. */
export class Arrivals {
  readonly mesh: InstancedMesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly known = new Set<string>();
  private readonly fresh = new Map<string, number>();
  private readonly dummy = new Object3D();
  private readonly tint = new Color();
  private roundId = '';

  constructor() {
    this.mesh = new InstancedMesh(
      new CylinderGeometry(0.75, 0.75, 9, 16, 1, true).translate(0, 4.5, 0),
      new MeshBasicMaterial({
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      MAX,
    );
    this.mesh.setColorAt(0, new Color());
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  isFresh(id: string): boolean {
    return this.fresh.has(id);
  }

  /** @returns Quienes acaban de llegar. */
  observe({ roundId, fighters, status }: ArcadeSnapshot): string[] {
    const isNewRound = roundId !== this.roundId;
    if (isNewRound) {
      this.roundId = roundId;
      this.known.clear();
      this.fresh.clear();
    }
    const arrived: string[] = [];
    for (const { id, bot } of fighters) {
      if (this.known.has(id)) {
        continue;
      }
      this.known.add(id);
      // Quienes ya estaban al conectar o al empezar no son una llegada.
      if (!isNewRound && !bot && status !== 'FINISHED') {
        this.fresh.set(id, SECONDS);
        arrived.push(id);
      }
    }
    return arrived;
  }

  update(find: (id: string) => Vector3 | undefined, dt: number): void {
    let count = 0;
    for (const [id, left] of this.fresh) {
      if (left <= dt) {
        this.fresh.delete(id);
        continue;
      }
      this.fresh.set(id, left - dt);
      const position = find(id);
      if (!position || count >= MAX) {
        continue;
      }
      this.dummy.position.set(position.x, 0, position.z);
      this.dummy.scale.set(1, Math.min(1, (SECONDS - left) * 4), 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(count, this.dummy.matrix);
      this.mesh.setColorAt(count, this.tint.set('#3ab8ff').multiplyScalar(Math.min(1, left) * 0.5));
      count++;
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
