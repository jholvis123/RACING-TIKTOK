import { BufferGeometry, Float32BufferAttribute } from 'three';

import { createTrackFrame, TrackPath } from './track-path';

export interface RibbonEdge {
  /** Metros a la derecha del eje de la pista (negativo: izquierda). */
  readonly offset: number;
  readonly height: number;
}

/** Banda cerrada que recorre el circuito entre dos bordes paralelos al eje. */
export function createRibbon(
  path: TrackPath,
  left: RibbonEdge,
  right: RibbonEdge,
  metersPerRepeat: number,
): BufferGeometry {
  const segments = Math.round(path.length / 3);
  const repeats = Math.round(path.length / metersPerRepeat); // Entero: sin corte en la unión.
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frame = createTrackFrame();
  for (let i = 0; i <= segments; i++) {
    path.frameAt((i / segments) * path.length, frame);
    const { position: p, right: r } = frame;
    for (const edge of [left, right]) {
      positions.push(p.x + r.x * edge.offset, edge.height, p.z + r.z * edge.offset);
      uvs.push(edge === left ? 0 : 1, (i / segments) * repeats);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
