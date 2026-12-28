import {
  BufferGeometry,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

import { ThemeUniforms } from '../theme/theme-uniforms';

export interface EffectParts {
  readonly geometry: BufferGeometry;
  readonly material: ShaderMaterial;
}

/** Un plano por coche: sombra de contacto (alfa) y luz de bajos, pilotos y faros (color). */
export function createGroundGlow(uniforms: ThemeUniforms): EffectParts {
  const material = new ShaderMaterial({
    uniforms: { uHeadlights: uniforms.uHeadlights, uUnderglow: uniforms.uUnderglow },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      attribute vec3 iColor;
      attribute vec3 iState;
      varying vec3 vColor;
      varying vec3 vState;
      varying vec2 vPoint;
      void main() {
        vColor = iColor;
        vState = iState;
        vPoint = vec2(position.x * 7.0, position.z * 26.0 + 5.0);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix
          * vec4(vPoint.x, 0.03, vPoint.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying vec3 vState;
      varying vec2 vPoint;
      uniform float uHeadlights, uUnderglow;
      float roundedBox(vec2 p, vec2 size, float radius) {
        vec2 q = abs(p) - size + radius;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
      }
      void main() {
        float d = roundedBox(vPoint, vec2(0.98, 2.2), 0.35);
        float shadow = 0.86 * (1.0 - smoothstep(-0.35, 0.55, d));
        vec3 light = vColor * uUnderglow * 0.5 * exp(-max(d, 0.0) * 2.1) * smoothstep(-0.5, 0.15, d);

        // Halo del coche dorado.
        light += vec3(1.0, 0.62, 0.12) * vState.z * 1.6 * exp(-max(d, 0.0) * 1.3) * smoothstep(-0.5, 0.1, d);

        float behind = -vPoint.y - 2.2;
        float spread = vPoint.x / (1.0 + max(behind, 0.0) * 0.22);
        light += vec3(1.0, 0.03, 0.06) * (0.05 + 0.35 * uUnderglow + 0.2 * vState.y) * 0.5
          * (1.0 - 0.8 * vState.x) * step(0.0, behind) * exp(-behind * 0.62)
          * exp(-spread * spread * 1.3) * smoothstep(0.0, 0.5, behind);
        light += vec3(0.35, 0.6, 1.0) * vState.x * 0.55 * smoothstep(0.0, 0.9, behind)
          * exp(-behind * 0.75) * exp(-vPoint.x * vPoint.x * 1.4);

        float ahead = max(vPoint.y - 2.4, 0.0);
        float beam = (abs(vPoint.x) - 0.5 - ahead * 0.05) / (0.35 + ahead * 0.11);
        light += vec3(0.8, 0.9, 1.0) * uHeadlights * 0.26 * exp(-beam * beam)
          * smoothstep(0.0, 2.5, ahead) * exp(-ahead * 0.2);

        gl_FragColor = vec4(light * (1.0 - smoothstep(2.6, 3.5, abs(vPoint.x))), shadow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { geometry: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material };
}
