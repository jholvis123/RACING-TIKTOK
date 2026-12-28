import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
} from 'three';

import { TRACK } from '../config/scene-config';
import { seededRandom } from '../engine/math';
import { NOISE_GLSL, patchShader } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';

/** Separaciones entre carriles, medidas desde el eje. */
const INNER_LINE = (TRACK.laneSpacing / 2).toFixed(3);
const OUTER_LINE = (TRACK.laneSpacing * 1.5).toFixed(3);

/**
 * Asfalto en metros reales (u: avance, v: separación del eje): las marcas quedan nítidas a
 * cualquier distancia y el neón se refleja sin luces adicionales.
 */
export function createAsphaltMaterial(uniforms: ThemeUniforms): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ metalness: 0 });
  material.userData['grain'] = createGrainTexture();
  return patchShader(material, {
    uniforms: {
      uAsphalt: uniforms.uAsphalt,
      uNeonLeft: uniforms.uNeonLeft,
      uNeonRight: uniforms.uNeonRight,
      uAsphaltRoughness: uniforms.uAsphaltRoughness,
      uPuddles: uniforms.uPuddles,
      uNeonSpill: uniforms.uNeonSpill,
      uGrain: { value: material.userData['grain'] },
    },
    vertex: {
      '#include <common>': '#include <common>\nvarying vec2 vRoad;\nvarying vec3 vGround;',
      '#include <begin_vertex>': '#include <begin_vertex>\nvRoad = uv;\nvGround = position;',
    },
    fragment: {
      '#include <common>': /* glsl */ `
        #include <common>
        varying vec2 vRoad;
        varying vec3 vGround;
        uniform vec3 uAsphalt, uNeonLeft, uNeonRight;
        uniform float uAsphaltRoughness, uPuddles, uNeonSpill;
        uniform sampler2D uGrain;
        ${NOISE_GLSL}
        float band(float x, float a, float b) {
          float w = fwidth(x) + 1e-5;
          return smoothstep(a - w, a, x) * (1.0 - smoothstep(b, b + w, x));
        }`,
      '#include <color_fragment>': /* glsl */ `
        float side = vRoad.y, along = vRoad.x;
        // El grano viene de una textura: sus mipmaps evitan el centelleo a lo lejos.
        float grain = texture2D(uGrain, vGround.xz * 1.1).r * 0.6 + texture2D(uGrain, vGround.zx * 0.29 + 0.3).r * 0.4;
        float stain = noise(vGround.xz * 0.22) * 0.6 + noise(vGround.xz * 1.1) * 0.4;
        vec3 road = uAsphalt * (0.65 + 0.65 * grain + 0.3 * (stain - 0.5));

        float line = 2.2 * sin(along * 0.012);
        float rubberA = (abs(side - line) - 0.85) / 0.42;
        float rubberB = (abs(side + 3.6 - line * 0.3) - 0.85) / 0.4;
        float rubber = exp(-rubberA * rubberA) + 0.6 * exp(-rubberB * rubberB);
        road *= 1.0 - 0.42 * rubber * (0.65 + 0.5 * noise(vec2(side * 9.0, along * 0.14)));

        float edgeLine = band(abs(side), 7.38, 7.62);
        float lanes = max(band(abs(abs(side) - ${INNER_LINE}), 0.0, 0.055), band(abs(abs(side) - ${OUTER_LINE}), 0.0, 0.055));
        float marking = max(edgeLine, lanes * step(fract(along / 9.0), 0.36) * 0.8) * (0.72 + 0.28 * noise(vGround.xz * 3.0));
        road = mix(road, vec3(0.82, 0.83, 0.86), marking);
        road *= 1.0 - 0.3 * smoothstep(7.5, 9.5, abs(side));

        float puddle = uPuddles * smoothstep(0.5, 0.68, noise(vGround.xz * 0.13) * 0.7 + noise(vGround.xz * 0.7) * 0.3);
        road *= 1.0 - 0.45 * puddle;
        diffuseColor.rgb = road;`,
      '#include <roughnessmap_fragment>': /* glsl */ `
        float roughnessFactor = mix(uAsphaltRoughness * (0.8 + 0.4 * grain) - 0.12 * clamp(rubber, 0.0, 1.0), 0.1, puddle) + 0.1 * marking;`,
      '#include <emissivemap_fragment>': /* glsl */ `
        #include <emissivemap_fragment>
        {
          float reach = smoothstep(2.5, 11.0, abs(side));
          vec3 neon = side < 0.0 ? uNeonLeft : uNeonRight;
          float streak = 0.55 + 0.45 * noise(vec2(side * 1.3, along * 0.35));
          totalEmissiveRadiance += neon * uNeonSpill * reach * reach * streak * mix(0.16, 0.42, puddle);
        }`,
    },
    key: 'asphalt',
  });
}

export function createGrassMaterial(uniforms: ThemeUniforms): MeshStandardMaterial {
  return patchShader(new MeshStandardMaterial({ roughness: 1 }), {
    uniforms: { uGrass: uniforms.uGrass, uGrassAlternate: uniforms.uGrassAlternate },
    vertex: {
      '#include <common>': '#include <common>\nvarying vec3 vGround;',
      '#include <begin_vertex>': '#include <begin_vertex>\nvGround = position;',
    },
    fragment: {
      '#include <common>': `#include <common>
        varying vec3 vGround;
        uniform vec3 uGrass, uGrassAlternate;
        ${NOISE_GLSL}`,
      '#include <color_fragment>': /* glsl */ `
        float patches = noise(vGround.xz * 0.05) * 0.5 + noise(vGround.xz * 0.4) * 0.3 + noise(vGround.xz * 3.0) * 0.2;
        float mowed = 0.12 * sign(sin(vGround.x * 0.35 + vGround.z * 0.2));
        diffuseColor.rgb = mix(uGrass, uGrassAlternate, smoothstep(0.3, 0.7, patches + mowed));`,
    },
    key: 'grass',
  });
}

function createGrainTexture(): DataTexture {
  const size = 256;
  const random = seededRandom(5);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const value = Math.min(255, Math.max(0, 128 + (random() + random() + random() - 1.5) * 150));
    data.set([value, value, value, 255], i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
