import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';

import { patchShader } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';

export type CarMaterialKind = 'body' | 'wheel' | 'far';

/**
 * Material único de todos los coches. El acabado llega por vértice (`aTint`, `aFinish`)
 * y el color, el acento, el turbo y el freno, por instancia.
 */
export function createCarMaterial(
  kind: CarMaterialKind,
  uniforms: ThemeUniforms,
): MeshStandardMaterial {
  const hasClearcoat = kind !== 'far';
  const material = hasClearcoat
    ? new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05, side: DoubleSide })
    : new MeshStandardMaterial({ side: DoubleSide });
  const fragment: Record<string, string> = {
    '#include <common>': FRAGMENT_COMMON,
    '#include <color_fragment>': colorFragment(kind === 'body'),
    '#include <roughnessmap_fragment>': 'float roughnessFactor = vFinish.y;',
    '#include <metalnessmap_fragment>':
      'float metalnessFactor = mix(vFinish.z, 0.9, vState.z * isPaint);',
    '#include <emissivemap_fragment>': EMISSIVE_FRAGMENT,
  };
  if (hasClearcoat) {
    // Barniz solo en pintura y cristales.
    fragment['#include <lights_physical_fragment>'] = /* glsl */ `
      #include <lights_physical_fragment>
      material.clearcoat *= max(step(0.5, vFinish.x), step(vFinish.y, 0.13)) * (1.0 - seam);`;
  }
  return patchShader(material, {
    uniforms: {
      uRimLight: uniforms.uRimLight,
      uTailLights: uniforms.uTailLights,
      uCarGlow: uniforms.uCarGlow,
    },
    vertex: {
      '#include <common>': /* glsl */ `
        #include <common>
        attribute vec4 aFinish;
        attribute vec3 aTint, iColor, iAccent;
        attribute vec3 iState;
        varying vec4 vFinish;
        varying vec3 vTint, vPaint, vAccent, vLocal, vLocalNormal;
        varying vec3 vState;`,
      '#include <begin_vertex>': /* glsl */ `
        #include <begin_vertex>
        vFinish = aFinish; vTint = aTint; vPaint = iColor; vAccent = iAccent;
        vLocal = position; vLocalNormal = normal; vState = iState;`,
    },
    fragment,
    key: `car-${kind}`,
  });
}

const FRAGMENT_COMMON = /* glsl */ `
  #include <common>
  uniform vec3 uRimLight;
  uniform float uTailLights, uCarGlow;
  varying vec4 vFinish;
  varying vec3 vTint, vPaint, vAccent, vLocal, vLocalNormal;
  varying vec3 vState; // x: turbo, y: freno, z: dorado
  float seamLine(float d, float w) {
    float a = fwidth(d) + 1e-5;
    return 1.0 - smoothstep(w, w + a * 1.5, abs(d));
  }`;

const EMISSIVE_FRAGMENT = /* glsl */ `
  #include <emissivemap_fragment>
  totalEmissiveRadiance += vTint * vFinish.w * uTailLights * (1.0 + 1.2 * vState.y + 0.8 * vState.x);
  {
    float facing = 1.0 - abs(dot(normalize(vViewPosition), normal));
    totalEmissiveRadiance += (uRimLight + vPaint * vState.x * 0.5) * pow(facing, 3.5) * isPaint
      + base * isPaint * (uCarGlow + vState.z * 0.5);
  }`;

/** Franjas y juntas de paneles dibujadas en el shader: detalle sin triángulos. */
const PANEL_DETAIL = /* glsl */ `
  {
    float ax = abs(vLocal.x), aa = fwidth(ax) + 1e-5;
    float facesUp = smoothstep(0.35, 0.6, vLocalNormal.y);
    float wide = smoothstep(0.085 - aa, 0.085, ax) * (1.0 - smoothstep(0.235, 0.235 + aa, ax));
    float thin = smoothstep(0.262 - aa, 0.262, ax) * (1.0 - smoothstep(0.278, 0.278 + aa, ax));
    base = mix(base, vAccent, max(wide, thin) * facesUp * isPaint);

    float slash = vLocal.z + ax * 0.55 + 1.02, as = fwidth(slash) + 1e-5;
    float slashes = smoothstep(-as, as, slash + 0.1) * (1.0 - smoothstep(-as, as, slash))
      + smoothstep(-as, as, slash + 0.17) * (1.0 - smoothstep(-as, as, slash + 0.135));
    base = mix(base, vAccent, slashes * step(0.66, ax) * step(vLocal.y, 1.0) * step(0.6, vLocal.y) * isPaint);

    float door = step(0.72, ax) * step(vLocal.y, 0.86) * step(0.24, vLocal.y);
    seam = max(seam, door * seamLine(vLocal.z - 0.78 + (vLocal.y - 0.5) * 0.25, 0.004));
    seam = max(seam, door * seamLine(vLocal.z + 0.36 - (vLocal.y - 0.5) * 0.35, 0.004));
    seam = max(seam, facesUp * step(vLocal.z, -1.05) * step(vLocal.y, 1.02) * seamLine(ax - 0.62 - (vLocal.z + 1.6) * 0.08, 0.004));
    seam = max(seam, facesUp * step(1.0, vLocal.z) * step(vLocal.y, 0.86) * seamLine(ax - 0.56 + (vLocal.z - 1.0) * 0.12, 0.004));
    seam *= isPaint;
  }`;

function colorFragment(withPanels: boolean): string {
  return /* glsl */ `
    float isAccent = step(1.5, vFinish.x);
    float isPaint = step(0.5, vFinish.x) * (1.0 - isAccent);
    vec3 base = mix(mix(vTint, vPaint, isPaint), vAccent, isAccent);
    float seam = 0.0;
    ${withPanels ? PANEL_DETAIL : ''}
    base *= 1.0 - 0.9 * seam;
    // Oscurece los bajos: asienta el coche en el suelo.
    float contact = mix(0.45, 1.0, smoothstep(0.1, 0.5, vLocal.y));
    base *= mix(contact, 1.0, step(0.01, vFinish.w));
    diffuseColor.rgb = base;`;
}
