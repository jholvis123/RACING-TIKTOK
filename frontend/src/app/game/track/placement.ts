import { InstancedMesh, BufferGeometry, Material, Object3D, Vector3 } from 'three';

import { createTrackFrame, TrackPath } from './track-path';

export interface Placement {
  readonly position: Vector3;
  /** Giro alrededor del eje vertical. */
  readonly angle: number;
  readonly scale?: Vector3 | number;
}

/** Punto a `offset` metros a la derecha del eje, orientado en el sentido de la marcha. */
export function besideTrack(path: TrackPath, distance: number, offset = 0): Placement {
  const { position, right, tangent } = path.frameAt(distance, createTrackFrame());
  return {
    position: position.addScaledVector(right, offset),
    angle: Math.atan2(tangent.x, tangent.z),
  };
}

/** Como `besideTrack`, pero mirando hacia la pista. */
export function facingTrack(path: TrackPath, distance: number, offset: number): Placement {
  const { position, right } = path.frameAt(distance, createTrackFrame());
  const side = Math.sign(offset);
  return {
    position: position.addScaledVector(right, offset),
    angle: Math.atan2(-right.x * side, -right.z * side),
  };
}

export function applyPlacement(object: Object3D, { position, angle, scale = 1 }: Placement): void {
  object.position.copy(position);
  object.rotation.set(0, angle, 0);
  if (typeof scale === 'number') {
    object.scale.setScalar(scale);
  } else {
    object.scale.copy(scale);
  }
  object.updateMatrix();
}

export function instantiate(
  geometry: BufferGeometry,
  material: Material,
  placements: readonly Placement[],
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, placements.length);
  const dummy = new Object3D();
  placements.forEach((placement, i) => {
    applyPlacement(dummy, placement);
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}
