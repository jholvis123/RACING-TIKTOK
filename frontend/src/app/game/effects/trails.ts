import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
} from 'three';

import { TURBO, VEHICLE } from '../config/scene-config';
import { createTrackFrame, TrackPath } from '../track/track-path';

export interface TrailSource {
  /** Metros sobre la pista de la zaga del coche. */
  readonly rearDistance: number;
  /** Separación del eje que tenía el coche hace `meters` metros. */
  lateralAt(meters: number): number;
  readonly boost: number;
  readonly color: Color;
}

const LIGHT_OFFSET = 0.7;
const HEIGHT = 0.75;
const HALF_THICKNESS = 0.034;
const VERTICES_PER_TRAIL = (TURBO.trailSegments + 1) * 2;

/**
 * Estelas de los pilotos de todos los coches en una sola malla. Se reconstruyen sobre el
 * trazado, así que miden lo mismo sea cual sea la tasa de fotogramas.
 */
export class Trails {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly positions = dynamicAttribute();
  private readonly colors = dynamicAttribute();
  private readonly frame = createTrackFrame();
  private count = 0;

  constructor(private readonly path: TrackPath) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(createIndices());
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({
        vertexColors: true,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  begin(): void {
    this.count = 0;
  }

  add(source: TrailSource): void {
    if (source.boost < 0.02 || this.count >= VEHICLE.maxDetailed) {
      return;
    }
    const length = TURBO.trailLength * source.boost;
    for (let segment = 0; segment <= TURBO.trailSegments; segment++) {
      const t = segment / TURBO.trailSegments;
      const { position, right } = this.path.frameAt(source.rearDistance - t * length, this.frame);
      const lateral = source.lateralAt(t * length);
      const fade = (1 - t) ** 1.6 * source.boost * 0.85 * Math.min(1, t * 5 + 0.15);
      for (const side of [0, 1]) {
        const center = lateral + (side ? LIGHT_OFFSET : -LIGHT_OFFSET);
        for (const edge of [0, 1]) {
          const shift = edge ? HALF_THICKNESS : -HALF_THICKNESS;
          const offset = center + shift;
          const index = (this.count * 2 + side) * VERTICES_PER_TRAIL + segment * 2 + edge;
          this.positions.setXYZ(
            index,
            position.x + right.x * offset,
            HEIGHT + shift,
            position.z + right.z * offset,
          );
          const { r, g, b } = source.color;
          this.colors.setXYZ(
            index,
            (1 + r * source.boost) * fade,
            (0.05 + g * source.boost * 1.2) * fade,
            (0.09 + b * source.boost * 1.2) * fade,
          );
        }
      }
    }
    this.count++;
  }

  commit(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, this.count * 2 * TURBO.trailSegments * 6);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}

function dynamicAttribute(): BufferAttribute {
  const vertices = VEHICLE.maxDetailed * 2 * VERTICES_PER_TRAIL;
  return new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
}

function createIndices(): number[] {
  const indices: number[] = [];
  for (let trail = 0; trail < VEHICLE.maxDetailed * 2; trail++) {
    for (let segment = 0; segment < TURBO.trailSegments; segment++) {
      const a = trail * VERTICES_PER_TRAIL + segment * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return indices;
}
