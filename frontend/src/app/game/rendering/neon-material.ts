import { Color, DoubleSide, IUniform, MeshBasicMaterial } from 'three';

import { patchShader } from './shader-patch';

/** Luz emisiva cuyo color e intensidad dependen del ambiente. */
export function createNeonMaterial(
  color: IUniform<Color>,
  intensity: IUniform<number>,
): MeshBasicMaterial {
  return patchShader(new MeshBasicMaterial({ side: DoubleSide }), {
    uniforms: { uNeonColor: color, uNeonLevel: intensity },
    fragment: {
      '#include <common>': '#include <common>\nuniform vec3 uNeonColor;\nuniform float uNeonLevel;',
      '#include <color_fragment>': 'diffuseColor.rgb = uNeonColor * uNeonLevel;',
    },
    key: 'neon',
  });
}
