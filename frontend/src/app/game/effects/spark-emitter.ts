import { Color, Points, Vector3 } from 'three';

import { TURBO } from '../config/scene-config';
import { createGlowTexture } from '../engine/canvas-texture';
import { SparkParticles } from './spark-particles';

export interface SparkSource {
  readonly boost: number;
  readonly speed: number;
  readonly rear: Vector3;
  readonly heading: Vector3;
}

const MIN_BOOST = 0.3;
const COLOR = new Color('#7fd4ff');

/** Emite chispas tras los coches con turbo, a un ritmo independiente de los FPS. */
export class SparkEmitter {
  private readonly texture = createGlowTexture();
  private readonly particles = new SparkParticles(this.texture);
  private readonly origin = new Vector3();
  private readonly velocity = new Vector3();
  private debt = 0;

  get points(): Points {
    return this.particles.points;
  }

  get alive(): number {
    return this.particles.alive;
  }

  update(sources: Iterable<SparkSource>, dt: number): void {
    this.debt += TURBO.particlesPerSecond * dt;
    const count = Math.floor(this.debt);
    this.debt -= count;
    for (const { boost, speed, rear, heading } of count > 0 ? sources : []) {
      if (boost < MIN_BOOST) {
        continue;
      }
      this.origin.copy(rear).setY(0.4);
      this.velocity.copy(heading).multiplyScalar(speed * TURBO.sparkInertia);
      for (let i = 0; i < count; i++) {
        this.particles.emit(this.origin, this.velocity, COLOR);
      }
    }
    this.particles.update(dt);
  }

  dispose(): void {
    this.particles.dispose();
    this.texture.dispose();
  }
}
