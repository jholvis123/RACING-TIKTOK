import { Group, Object3D, Vector3 } from 'three';

import { seededRandom } from '../engine/math';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { CircuitId } from './circuit';
import { buildGrandstands } from './grandstands';
import {
  buildCacti,
  buildCrystals,
  buildMesas,
  buildPines,
  buildRocks,
  buildTowers,
  buildTunnel,
  buildWaterfall,
  scatter,
} from './landmarks';
import { buildCity, buildMountains } from './skyline';
import { buildLightArches, buildStreetLights } from './street-lights';
import { TrackPath } from './track-path';
import { buildVegetation } from './vegetation';

type Builder = (path: TrackPath, uniforms: ThemeUniforms, random: () => number) => Object3D[];

/** Lo que distingue a cada circuito. Los nervios y arcos de luz evitan los túneles. */
const LANDMARKS: Record<CircuitId, Builder> = {
  ciudad: (path, uniforms, random) => [
    buildCity(random, uniforms),
    buildTowers(
      scatter(
        path,
        random,
        { spacing: 21, near: 25, far: 48, clearance: 24 },
        () => new Vector3(11 + random() * 6, 26 + random() * 46, 11 + random() * 6),
      ),
      uniforms,
    ),
    ...buildTunnel(path, path.length * 0.3, 110, uniforms),
    ...buildLightArches(path, uniforms),
    ...buildCrystals(
      scatter(path, random, { spacing: 60, near: 15.5, far: 18, clearance: 14.8 }),
      uniforms,
    ),
  ],
  desierto: (path, uniforms, random) => [
    ...buildMesas(random, '#b5653a', null),
    buildCacti(scatter(path, random, { spacing: 24, near: 15.5, far: 40, clearance: 14.8 })),
    buildRocks(
      scatter(
        path,
        random,
        { spacing: 30, near: 17, far: 60, clearance: 16.5 },
        () => new Vector3(1.4 + random() * 3, 1 + random() * 3.4, 1.4 + random() * 3),
      ),
      '#b8703f',
    ),
    ...buildTunnel(path, path.length * 0.55, 90, uniforms, true),
  ],
  montana: (path, uniforms, random) => [
    ...buildMesas(random, '#6f7f8c', '#f4f9ff'),
    ...buildPines(scatter(path, random, { spacing: 9, near: 16, far: 52, clearance: 15.5 })),
    buildRocks(
      scatter(
        path,
        random,
        { spacing: 45, near: 17, far: 40, clearance: 16.5 },
        () => new Vector3(1.2 + random() * 2.4, 1 + random() * 2.4, 1.2 + random() * 2.4),
      ),
      '#8a9096',
    ),
    ...buildTunnel(path, path.length * 0.42, 100, uniforms, true),
    ...buildWaterfall(path, path.length * 0.16, 1, uniforms, '#6d7a80'),
    ...buildWaterfall(path, path.length * 0.7, -1, uniforms, '#6d7a80'),
  ],
  nocturno: (path, uniforms, random) => [
    buildCity(random, uniforms),
    ...buildVegetation(path, random),
    ...buildLightArches(path, uniforms),
  ],
  autopista: (path, uniforms, random) => [
    buildCity(random, uniforms),
    ...buildLightArches(path, uniforms),
    ...buildTunnel(path, path.length * 0.24, 130, uniforms),
    ...buildTunnel(path, path.length * 0.64, 90, uniforms),
    ...buildCrystals(
      scatter(path, random, { spacing: 34, near: 15.5, far: 22, clearance: 14.8 }),
      uniforms,
    ),
    ...buildWaterfall(path, path.length * 0.5, 1, uniforms, '#5a4a66'),
  ],
};

/** Todo lo que rodea la pista. */
export function buildScenery(
  path: TrackPath,
  uniforms: ThemeUniforms,
  circuit: CircuitId = 'nocturno',
): Group {
  const random = seededRandom(77);
  const scenery = new Group();
  scenery.name = 'scenery';
  scenery.add(
    ...buildMountains(uniforms),
    ...LANDMARKS[circuit](path, uniforms, random),
    ...buildStreetLights(path, uniforms),
    ...buildGrandstands(path, uniforms),
  );
  return scenery;
}
