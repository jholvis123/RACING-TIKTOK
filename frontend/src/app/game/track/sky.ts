import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';

import { DRAW_ORDER } from '../config/scene-config';
import { NOISE_GLSL } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';

/**
 * Cielo calculado por píxel. La variante `studio` solo se usa para generar los reflejos:
 * añade focos alargados y un suelo oscuro que dan brillos largos a la pintura.
 */
export function createSky(uniforms: ThemeUniforms, { studio = false } = {}): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...uniforms },
    defines: studio ? { STUDIO: 1 } : {},
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      uniform vec3 uSun, uZenith, uMiddleSky, uHorizon, uHalo, uCloud, uAsphalt, uNeonLeft, uNeonRight, uFog;
      uniform float uCloudAmount, uStars, uNeonSpill;
      ${NOISE_GLSL}
      float layers(vec2 p) {
        return noise(p) * 0.5 + noise(p * 2.1 + 3.0) * 0.27 + noise(p * 4.3 + 9.0) * 0.15 + noise(p * 8.7) * 0.08;
      }
      void main() {
        vec3 dir = normalize(vDirection);
        float height = max(dir.y, 0.0);
        vec3 color = mix(uHorizon, uMiddleSky, smoothstep(0.0, 0.2, height));
        color = mix(color, uZenith, smoothstep(0.14, 0.62, height));
        float sun = max(dot(dir, uSun), 0.0);
        color += uHalo * (pow(sun, 6.0) * 0.22 + pow(sun, 48.0) * 0.4);

        float density = layers(dir.xz / (height + 0.13) * 1.15 + 4.0);
        float cloud = smoothstep(0.48, 0.78, density) * uCloudAmount * smoothstep(0.015, 0.16, height);
        vec3 cloudColor = uCloud * (0.75 + 0.5 * smoothstep(0.5, 0.9, density)) + uHalo * pow(sun, 10.0) * 0.5;
        color = mix(color, cloudColor, cloud * 0.62);

        #ifdef STUDIO
          if (dir.y < 0.0) color = mix(uHorizon * 0.35, uAsphalt * 0.22, 1.0 - smoothstep(-0.22, 0.0, dir.y));
          float softbox = (1.0 - smoothstep(0.02, 0.08, abs(abs(dir.x) - 0.52))) * smoothstep(0.2, 0.45, dir.y);
          color += softbox * mix(uHalo * 1.6, vec3(0.75, 0.8, 1.0), uNeonSpill);
          float skim = 1.0 - smoothstep(0.0, 0.05, abs(dir.y - 0.1));
          color += skim * uNeonSpill * 1.1 * (dir.x > 0.0 ? uNeonLeft : uNeonRight) * smoothstep(0.2, 0.7, abs(dir.x));
          color += uHalo * pow(sun, 200.0) * 5.0;
        #else
          color += uHalo * smoothstep(0.9994, 0.9997, sun) * 3.0;
          vec2 cell = vec2(atan(dir.x, dir.z) * 160.0, dir.y * 190.0);
          float star = step(0.9965, hash21(floor(cell))) * (1.0 - smoothstep(0.1, 0.5, length(fract(cell) - 0.5)));
          color += star * uStars * smoothstep(0.12, 0.4, height) * 0.9 * (1.0 - cloud);
          if (dir.y < 0.0) color = uFog;
        #endif
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1600, 32, 20), material);
  sky.name = 'sky';
  sky.renderOrder = DRAW_ORDER.sky;
  sky.frustumCulled = false;
  return sky;
}
