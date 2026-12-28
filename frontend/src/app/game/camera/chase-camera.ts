import { PerspectiveCamera, Vector3 } from 'three';

import { CAMERA } from '../config/scene-config';
import { damp, dampFactor } from '../engine/math';

export interface ChaseTarget {
  readonly id: string;
  readonly position: Vector3;
  /** Dirección de marcha, normalizada y horizontal. */
  readonly heading: Vector3;
  readonly speed: number;
  readonly boostLevel: number;
}

/**
 * Cámara trasera. Se ancla a la posición exacta del coche y suaviza solo el rumbo,
 * la distancia y el campo visual: así no vibra ni se queda atrás a gran velocidad.
 */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(CAMERA.fov, 9 / 16, CAMERA.near, CAMERA.far);
  private readonly heading = new Vector3(0, 0, 1);
  private readonly anchor = new Vector3();
  private readonly blend = new Vector3();
  private readonly lookAt = new Vector3();
  private distance: number = CAMERA.distance;
  private targetId: string | null = null;

  update(target: ChaseTarget, dt: number): void {
    const jump = this.anchor.distanceTo(target.position);
    if (this.targetId === null || jump > CAMERA.maxBlendDistance) {
      this.cutTo(target);
    } else if (target.id !== this.targetId) {
      this.blend.add(this.anchor).sub(target.position);
    }
    this.targetId = target.id;
    this.anchor.copy(target.position);
    this.blend.multiplyScalar(1 - dampFactor(CAMERA.focusBlendRate, dt));
    this.heading.lerp(target.heading, dampFactor(CAMERA.headingRate, dt)).normalize();

    const speedRatio = Math.min(1.4, target.speed / CAMERA.referenceSpeed);
    const wanted = CAMERA.distance + CAMERA.speedDistance * speedRatio;
    this.distance = damp(this.distance, wanted, CAMERA.zoomRate, dt);
    const fov = CAMERA.fov + (CAMERA.boostFov - CAMERA.fov) * target.boostLevel;
    this.camera.fov = damp(this.camera.fov, fov, CAMERA.zoomRate, dt);
    this.camera.updateProjectionMatrix();

    this.place();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private cutTo(target: ChaseTarget): void {
    this.blend.set(0, 0, 0);
    this.heading.copy(target.heading);
  }

  private place(): void {
    this.camera.position
      .copy(this.anchor)
      .add(this.blend)
      .addScaledVector(this.heading, -this.distance)
      .setY(this.anchor.y + CAMERA.height);
    this.lookAt
      .copy(this.anchor)
      .add(this.blend)
      .addScaledVector(this.heading, CAMERA.lookAhead)
      .setY(this.anchor.y + CAMERA.lookHeight);
    this.camera.lookAt(this.lookAt);
  }
}
