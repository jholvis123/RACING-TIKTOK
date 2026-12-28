import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  PointsMaterial,
  Texture,
  Vector3,
} from 'three';

import { TURBO } from '../config/scene-config';

/** Reserva fija de chispas compartida: una sola llamada de dibujo para todos los coches. */
export class SparkParticles {
  readonly points: Points<BufferGeometry, PointsMaterial>;
  private readonly positions = new BufferAttribute(new Float32Array(TURBO.maxParticles * 3), 3);
  private readonly colors = new BufferAttribute(new Float32Array(TURBO.maxParticles * 3), 3);
  private readonly velocities = new Float32Array(TURBO.maxParticles * 3);
  private readonly tints = Array.from({ length: TURBO.maxParticles }, () => new Color());
  private readonly life = new Float32Array(TURBO.maxParticles);
  private cursor = 0;

  constructor(texture: Texture) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    this.points = new Points(
      geometry,
      new PointsMaterial({
        map: texture,
        size: 0.42,
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.points.frustumCulled = false;
  }

  get alive(): number {
    return this.life.reduce((count, life) => count + (life > 0 ? 1 : 0), 0);
  }

  /** Si la reserva está llena, sustituye a la partícula más antigua. */
  emit(origin: Vector3, velocity: Vector3, color: Color): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % TURBO.maxParticles;
    const spread = () => (Math.random() - 0.5) * 2;
    this.positions.setXYZ(i, origin.x + spread() * 0.4, origin.y, origin.z + spread() * 0.4);
    this.velocities[i * 3] = velocity.x + spread() * 2.4;
    this.velocities[i * 3 + 1] = velocity.y + 1.2 + Math.random() * 2.2;
    this.velocities[i * 3 + 2] = velocity.z + spread() * 2.4;
    this.tints[i].copy(color);
    this.life[i] = TURBO.particleLife;
  }

  update(dt: number): void {
    let visible = false;
    for (let i = 0; i < TURBO.maxParticles; i++) {
      if (this.life[i] <= 0) {
        continue;
      }
      visible = true;
      this.life[i] = Math.max(0, this.life[i] - dt);
      this.velocities[i * 3 + 1] -= 7 * dt;
      this.positions.setXYZ(
        i,
        this.positions.getX(i) + this.velocities[i * 3] * dt,
        Math.max(0.05, this.positions.getY(i) + this.velocities[i * 3 + 1] * dt),
        this.positions.getZ(i) + this.velocities[i * 3 + 2] * dt,
      );
      const fade = this.life[i] / TURBO.particleLife;
      const tint = this.tints[i];
      this.colors.setXYZ(i, tint.r * fade, tint.g * fade, tint.b * fade);
    }
    this.points.visible = visible;
    this.positions.needsUpdate = visible;
    this.colors.needsUpdate = visible;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose(); // La textura pertenece a TurboAssets.
    this.points.removeFromParent();
  }
}
