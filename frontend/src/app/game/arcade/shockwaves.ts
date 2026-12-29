import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  RingGeometry,
} from 'three';

const LIFE = 0.42;

interface Wave {
  x: number;
  y: number;
  z: number;
  radius: number;
  left: number;
  readonly color: Color;
}

/** Anillos que se abren en el suelo: explosiones, golpes fuertes y llegadas. */
export class Shockwaves {
  readonly mesh: InstancedMesh<RingGeometry, MeshBasicMaterial>;
  private readonly pool: Wave[];
  private readonly dummy = new Object3D();
  private readonly tint = new Color();
  private cursor = 0;

  constructor(capacity = 48) {
    this.pool = Array.from({ length: capacity }, () => ({
      x: 0,
      y: 0,
      z: 0,
      radius: 1,
      left: 0,
      color: new Color(),
    }));
    this.mesh = new InstancedMesh(
      new RingGeometry(0.72, 1, 36).rotateX(-Math.PI / 2),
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

  open(x: number, z: number, radius: number, color: Color, y = 0.12): void {
    const wave = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    Object.assign(wave, { x, y, z, radius, left: LIFE });
    wave.color.copy(color);
  }

  update(dt: number): void {
    let count = 0;
    for (const wave of this.pool) {
      if (wave.left <= 0) {
        continue;
      }
      const progress = 1 - wave.left / LIFE;
      this.dummy.position.set(wave.x, wave.y, wave.z);
      this.dummy.scale.setScalar(wave.radius * (0.25 + 0.75 * Math.sqrt(progress)));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(count, this.dummy.matrix);
      this.mesh.setColorAt(count, this.tint.copy(wave.color).multiplyScalar(1 - progress));
      count++;
      wave.left -= dt;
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
