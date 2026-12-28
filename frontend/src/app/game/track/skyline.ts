import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';

import { NOISE_GLSL } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { instantiate, Placement } from './placement';

const BUILDINGS = 170;

/** Rascacielos. Las ventanas se generan en metros, así no se estiran con la altura. */
export function buildCity(random: () => number, uniforms: ThemeUniforms): InstancedMesh {
  const placements = Array.from({ length: BUILDINGS }, (): Placement => {
    const angle = random() * Math.PI * 2;
    const radius = 400 + random() * 380;
    return {
      position: new Vector3(Math.cos(angle) * radius, -0.2, Math.sin(angle) * radius),
      scale: new Vector3(18 + random() * 20, 24 + random() ** 2.6 * 150, 18 + random() * 20),
      angle: random() * 3,
    };
  });
  const material = new ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: /* glsl */ `
      varying vec3 vLocal, vFace;
      varying float vDepth, vHeight;
      flat varying float vSeed;
      void main() {
        vec3 size = vec3(length(instanceMatrix[0].xyz), instanceMatrix[1].y, length(instanceMatrix[2].xyz));
        vLocal = position * size;
        vHeight = size.y;
        vFace = normal;
        vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.271);
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal, vFace;
      varying float vDepth, vHeight;
      flat varying float vSeed;
      uniform vec3 uBuilding, uFog, uNeonLeft, uNeonRight, uHorizon;
      uniform float uLitWindows, uFogDensity;
      ${NOISE_GLSL}
      void main() {
        bool lateral = abs(vFace.x) > 0.5;
        vec2 wall = lateral ? vLocal.zy : vLocal.xy;
        vec3 color = uBuilding * (0.7 + 0.5 * vSeed) * (lateral ? 0.75 : 1.0);
        if (abs(vFace.y) < 0.5) {
          vec2 cell = wall / vec2(3.4, 4.2), id = floor(cell), f = fract(cell);
          float blur = fwidth(cell.y);
          float pane = step(0.16, f.x) * step(f.x, 0.84) * step(0.25, f.y) * step(f.y, 0.8);
          float pick = hash21(id + vSeed * 71.0);
          vec3 tone = mix(vec3(1.0, 0.72, 0.4), vec3(0.55, 0.78, 1.0), step(0.86, pick));
          vec3 glass = mix(uBuilding * 0.45, uHorizon * 0.5, 0.35);
          vec3 window = mix(glass, tone * 1.15, step(0.68, pick) * uLitWindows);
          color = mix(color, window, mix(pane, 0.38, clamp(blur * 1.4, 0.0, 1.0)) * mix(1.0, 0.75, clamp(blur, 0.0, 1.0)));
          float crown = step(vHeight - 1.2, vLocal.y) * step(0.6, vSeed);
          color = mix(color, (vSeed > 0.8 ? uNeonLeft : uNeonRight) * 1.6, crown * uLitWindows);
        }
        float haze = vDepth * uFogDensity * 0.72;
        float fog = (1.0 - exp(-haze * haze)) * mix(1.0, 0.75, smoothstep(0.0, 160.0, vLocal.y));
        gl_FragColor = vec4(mix(color, uFog, fog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return instantiate(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), material, placements);
}

/** Dos cordilleras; la lejana se funde más con la niebla. */
export function buildMountains(uniforms: ThemeUniforms): Mesh[] {
  return [
    { radius: 1150, low: 60, high: 150, contrast: 0.6 },
    { radius: 900, low: 20, high: 75, contrast: 1 },
  ].map(({ radius, low, high, contrast }) => {
    const material = new ShaderMaterial({
      side: DoubleSide,
      uniforms: {
        uMountain: uniforms.uMountain,
        uFog: uniforms.uFog,
        uContrast: { value: contrast },
      },
      vertexShader: /* glsl */ `
        varying float vHeight;
        void main() {
          vHeight = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vHeight;
        uniform vec3 uMountain, uFog;
        uniform float uContrast;
        void main() {
          float level = uContrast * (0.45 + 0.5 * smoothstep(0.0, 90.0, vHeight));
          gl_FragColor = vec4(mix(uFog, uMountain, level), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    return new Mesh(createRidge(radius, low, high, contrast), material);
  });
}

function createRidge(radius: number, low: number, high: number, phase: number): BufferGeometry {
  const segments = 140;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = ((i % segments) / segments) * Math.PI * 2;
    const relief =
      0.5 +
      0.25 * Math.sin(angle * 7 + phase * 9) +
      0.16 * Math.sin(angle * 17 + phase) +
      0.1 * Math.sin(angle * 41);
    const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    positions.push(x, -10, z, x, low + (high - low) * relief, z);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}
