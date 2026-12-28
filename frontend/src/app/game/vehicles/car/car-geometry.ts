import { BufferGeometry } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

import { createBodyShell, createWheelArches, FAR_SHELL, FULL_SHELL } from './body-shell';
import { createCabin } from './cabin';
import { createDetails } from './details';
import { createBumper, createRear, rearBand } from './rear';
import { SURFACES } from './surface';
import { createStaticWheels, createWheel } from './wheel';
import { createWing } from './wing';

/**
 * Mallas de un vehículo. Un modelo GLB puede ocupar su lugar si aporta los
 * atributos `aTint` y `aFinish` (ver `surface.ts`).
 */
export interface CarGeometry {
  readonly body: BufferGeometry;
  readonly wheel: BufferGeometry;
  /** Coche completo simplificado, para verlo de lejos. */
  readonly far: BufferGeometry;
}

export function createCarGeometry(): CarGeometry {
  return {
    body: merge([
      createBodyShell(FULL_SHELL),
      ...createWheelArches(),
      ...createRear(),
      createCabin(6),
      ...createWing(12),
      ...createDetails(),
    ]),
    wheel: merge(createWheel()),
    far: merge([
      createBodyShell(FAR_SHELL),
      ...createBumper(4),
      rearBand([-0.84, 0.84], [0.7, 0.85], [-2.2, -2.2], SURFACES.tailLight, 4),
      createCabin(2),
      ...createWing(2),
      ...createStaticWheels(),
    ]),
  };
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) {
    throw new Error('Las piezas del vehículo tienen atributos incompatibles.');
  }
  const compact = mergeVertices(merged, 1e-4);
  [...parts, merged].forEach((geometry) => geometry.dispose());
  return compact;
}
