import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  IUniform,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { EXHAUSTS } from '../vehicles/car/rear';
import { EffectParts } from './ground-glow';

const PLANES_PER_FLAME = 3;

/** Llamas de los escapes: tres planos cruzados por escape, con la forma en el shader. */
export function createFlames(time: IUniform<number>): EffectParts {
  const [{ x, y, z }] = EXHAUSTS;
  const material = new ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 iState;
      attribute float aSide;
      uniform float uTime;
      varying vec2 vUv;
      varying float vBoost;
      void main() {
        vUv = uv;
        vBoost = iState.x;
        float seed = float(gl_InstanceID) * 3.0 + aSide;
        float beat = 0.86 + 0.14 * sin(uTime * 61.0 + seed) * sin(uTime * 37.0 + aSide * 2.0);
        float width = 0.36 * (0.6 + 0.4 * vBoost);
        vec3 p = position * vec3(width, width, 2.5 * beat * vBoost);
        p += vec3(aSide * ${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)});
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vBoost;
      void main() {
        if (vBoost < 0.01) discard;
        float along = 1.0 - vUv.y;
        float across = abs(vUv.x - 0.5) * 2.0;
        float width = mix(0.62, 0.06, pow(along, 0.8)) * (1.0 + 0.12 * sin(along * 26.0 - uTime * 70.0));
        float body = (1.0 - smoothstep(0.0, width, across)) * (1.0 - smoothstep(0.55, 1.0, along));
        float core = (1.0 - smoothstep(0.0, width * 0.5, across)) * (1.0 - smoothstep(0.1, 0.55, along));
        float rings = 0.75 + 0.5 * pow(0.5 + 0.5 * cos(along * 30.0), 4.0) * (1.0 - along);
        vec3 tone = mix(vec3(0.12, 0.42, 1.0), vec3(1.0, 0.28, 0.5), smoothstep(0.25, 0.95, along));
        vec3 color = tone * body * 2.2 * rings + vec3(0.85, 0.95, 1.0) * core * 3.0;
        gl_FragColor = vec4(color * vBoost, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { geometry: createGeometry(), material };
}

function createGeometry(): BufferGeometry {
  const planes = [1, -1].flatMap((side) =>
    Array.from({ length: PLANES_PER_FLAME }, (_, i) => {
      const plane = new PlaneGeometry(1, 1)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.5)
        .rotateZ((i / PLANES_PER_FLAME) * Math.PI);
      const sides = new Float32Array(plane.getAttribute('position').count).fill(side);
      plane.setAttribute('aSide', new BufferAttribute(sides, 1));
      return plane;
    }),
  );
  const merged = mergeGeometries(planes);
  planes.forEach((plane) => plane.dispose());
  return merged;
}
