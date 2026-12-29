import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from 'three';

const LIFE = 0.13;
/** Parte del recorrido que ocupa el trazo. */
const DASH = 0.22;

interface Tracer {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly color: Color;
  life: number;
}

/** Trazos de disparo. Son un adorno: el acierto ya lo ha decidido el servidor. */
export class Tracers {
  readonly mesh: InstancedMesh<BoxGeometry, MeshBasicMaterial>;
  private readonly pool: Tracer[];
  private readonly dummy = new Object3D();
  private cursor = 0;

  constructor(capacity = 160) {
    this.pool = Array.from({ length: capacity }, () => ({
      from: new Vector3(),
      to: new Vector3(),
      color: new Color(),
      life: 0,
    }));
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      capacity,
    );
    this.mesh.setColorAt(0, new Color());
    this.mesh.frustumCulled = false;
  }

  fire(from: Vector3, to: Vector3, color: Color): void {
    const tracer = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    tracer.from.copy(from);
    tracer.to.copy(to);
    tracer.color.copy(color);
    tracer.life = LIFE;
  }

  update(dt: number): void {
    let count = 0;
    for (const tracer of this.pool) {
      if (tracer.life <= 0) {
        continue;
      }
      const length = tracer.from.distanceTo(tracer.to) * DASH;
      const progress = (1 - tracer.life / LIFE) * (1 - DASH) + DASH / 2;
      this.dummy.position.lerpVectors(tracer.from, tracer.to, progress);
      this.dummy.lookAt(tracer.to);
      this.dummy.scale.set(0.08, 0.08, length);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(count, this.dummy.matrix);
      this.mesh.setColorAt(count, tracer.color);
      count++;
      tracer.life -= dt;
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
