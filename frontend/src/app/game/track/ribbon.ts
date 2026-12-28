import { BufferGeometry, Float32BufferAttribute } from 'three';

import { createTrackFrame, TrackPath } from './track-path';

export interface ProfilePoint {
  /** Metros a la derecha del eje de la pista (negativo: izquierda). */
  readonly offset: number;
  readonly height: number;
  /** Coordenada de textura transversal. */
  readonly v: number;
}

export interface RibbonOptions {
  readonly metersPerRepeat: number;
  readonly step?: number;
  /** Invierte la textura a lo largo, para que los rótulos se lean desde la pista. */
  readonly reversed?: boolean;
}

/** Extruye un perfil a lo largo del circuito. La textura avanza en U. */
export function createRibbon(
  path: TrackPath,
  profile: readonly ProfilePoint[],
  { metersPerRepeat, step = 2.5, reversed = false }: RibbonOptions,
): BufferGeometry {
  const segments = Math.round(path.length / step);
  // Repeticiones enteras: la textura encaja al cerrar la vuelta.
  const repeats = Math.max(1, Math.round(path.length / metersPerRepeat)) * (reversed ? -1 : 1);
  const columns = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frame = createTrackFrame();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const { position, right } = path.frameAt(t * path.length, frame);
    for (const { offset, height, v } of profile) {
      positions.push(position.x + right.x * offset, height, position.z + right.z * offset);
      uvs.push(repeats * t, v);
    }
    for (let c = 0; i < segments && c < columns - 1; c++) {
      const a = i * columns + c;
      indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
