import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial, Vector3 } from 'three';

import { TURBO } from '../config/scene-config';

const JUMP_DISTANCE = 25;

/** Dos estelas de luz que siguen el recorrido reciente del coche, en coordenadas de mundo. */
export class Trail {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly points: { center: Vector3; right: Vector3 }[] = [];
  private readonly positions = new BufferAttribute(
    new Float32Array(TURBO.trailSamples * 2 * 2 * 3),
    3,
  );
  private readonly colors = new BufferAttribute(
    new Float32Array(TURBO.trailSamples * 2 * 2 * 3),
    3,
  );
  private readonly color: Color;
  private readonly clipped = new Vector3();

  constructor(color: string, material: MeshBasicMaterial) {
    this.color = new Color(color).lerp(new Color('#ffffff'), 0.25);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(this.buildIndices());
    material.vertexColors = true;
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false; // Sus vértices cambian en cada fotograma.
    this.mesh.visible = false;
  }

  update(center: Vector3, right: Vector3, level: number): void {
    const last = this.points[1] ?? this.points[0];
    if (level <= 0.01 || (last && last.center.distanceTo(center) > JUMP_DISTANCE)) {
      this.points.length = 0;
    }
    this.mesh.visible = level > 0.01;
    if (!this.mesh.visible) {
      return;
    }
    const previous = this.points[1];
    if (this.points.length < 2 || previous.center.distanceTo(center) > TURBO.trailSpacing) {
      this.points.unshift({ center: center.clone(), right: right.clone() });
      this.points.length = Math.min(this.points.length, TURBO.trailSamples);
    } else {
      this.points[0].center.copy(center);
      this.points[0].right.copy(right);
    }
    this.write(level);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }

  private write(level: number): void {
    const halfWidth = 0.09;
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < TURBO.trailSamples; i++) {
        const { center, right } = this.points[Math.min(i, this.points.length - 1)];
        const traveled = center.distanceTo(this.points[0].center);
        const fade = level * Math.max(0, 1 - traveled / TURBO.trailLength) ** 1.5 * 0.55;
        // Con pocos FPS los puntos distan varios metros: se recorta al largo máximo.
        this.clipped
          .copy(this.points[0].center)
          .lerp(center, Math.min(1, TURBO.trailLength / Math.max(traveled, 0.001)));
        for (let edge = 0; edge < 2; edge++) {
          const index = (side * TURBO.trailSamples + i) * 2 + edge;
          const offset = (side ? 0.68 : -0.68) + (edge ? halfWidth : -halfWidth);
          this.positions.setXYZ(
            index,
            this.clipped.x + right.x * offset,
            0.66,
            this.clipped.z + right.z * offset,
          );
          this.colors.setXYZ(index, this.color.r * fade, this.color.g * fade, this.color.b * fade);
        }
      }
    }
    this.positions.needsUpdate = true;
    this.colors.needsUpdate = true;
  }

  private buildIndices(): number[] {
    const indices: number[] = [];
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < TURBO.trailSamples - 1; i++) {
        const a = (side * TURBO.trailSamples + i) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    return indices;
  }
}
