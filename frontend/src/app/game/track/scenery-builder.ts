import { Group } from 'three';

import { seededRandom } from '../engine/math';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { buildCity, buildMountains } from './skyline';
import { buildGrandstands } from './grandstands';
import { buildLightArches, buildStreetLights } from './street-lights';
import { TrackPath } from './track-path';
import { buildVegetation } from './vegetation';

/** Todo lo que rodea la pista. */
export function buildScenery(path: TrackPath, uniforms: ThemeUniforms): Group {
  const random = seededRandom(77);
  const scenery = new Group();
  scenery.name = 'scenery';
  scenery.add(
    ...buildMountains(uniforms),
    buildCity(random, uniforms),
    ...buildVegetation(path, random),
    ...buildStreetLights(path, uniforms),
    ...buildLightArches(path, uniforms),
    ...buildGrandstands(path, uniforms),
  );
  return scenery;
}
