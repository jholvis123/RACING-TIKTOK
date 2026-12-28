import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  Vector2,
} from 'three';

import { TRACK } from '../config/scene-config';
import { range } from '../engine/curves';
import { createNeonMaterial } from '../rendering/neon-material';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { box, mergeAll } from './geometry';
import { besideTrack, facingTrack, instantiate } from './placement';
import { TrackPath } from './track-path';

const SPACING = 42;
const ARCH_FRACTIONS = [0.09, 0.2, 0.33, 0.47, 0.61, 0.78, 0.9];
const ARCHES_PER_GROUP = [0, 9, 18];

export function buildStreetLights(path: TrackPath, uniforms: ThemeUniforms): InstancedMesh[] {
  const spots = Array.from({ length: Math.floor(path.length / SPACING) }, (_, i) => ({
    distance: SPACING / 2 + i * SPACING,
    side: i % 2 ? 1 : -1,
  }));
  const poles = spots.map(({ distance, side }) =>
    facingTrack(path, distance, side * (TRACK.barrierOffset + 1.7)),
  );
  const pools = spots.map(({ distance, side }) => facingTrack(path, distance, side * 6));
  pools.forEach((pool) => pool.position.setY(0.02));
  const pole = mergeAll([
    new CylinderGeometry(0.1, 0.18, 10.5, 6).translate(0, 5.25, 0),
    box([0.14, 0.14, 4], [0, 10.4, 1.9]),
    box([0.9, 0.16, 1.6], [0, 10.35, 3.6]),
  ]);
  return [
    instantiate(
      pole,
      new MeshStandardMaterial({ color: '#262a38', roughness: 0.5, metalness: 0.6 }),
      poles,
    ),
    instantiate(
      box([0.7, 0.05, 1.35], [0, 10.25, 3.6]),
      createNeonMaterial({ value: new Color('#fff0d2') }, uniforms.uStreetLights),
      poles,
    ),
    instantiate(
      new PlaneGeometry(22, 22).rotateX(-Math.PI / 2),
      createPoolMaterial(uniforms),
      pools,
    ),
  ];
}

/** Arcos luminosos en grupos: dan ritmo y sensación de velocidad. */
export function buildLightArches(path: TrackPath, uniforms: ThemeUniforms): InstancedMesh[] {
  const placements = ARCH_FRACTIONS.flatMap((fraction) =>
    ARCHES_PER_GROUP.map((shift) => besideTrack(path, fraction * path.length + shift)),
  );
  return [
    instantiate(
      createArch(12.7, 13.3, 0.6),
      new MeshStandardMaterial({ color: '#262a38', roughness: 0.5, metalness: 0.6 }),
      placements,
    ),
    instantiate(
      createArch(12.55, 12.68, 0.24),
      createNeonMaterial(uniforms.uNeonRight, uniforms.uNeonIntensity),
      placements,
    ),
  ];
}

function createArch(inner: number, outer: number, depth: number): ExtrudeGeometry {
  const arc = (radius: number) =>
    range(0, Math.PI, 24).map(
      (angle) => new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.68),
    );
  const shape = new Shape([...arc(outer), ...arc(inner).reverse()]);
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

function createPoolMaterial(uniforms: ThemeUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uStreetLights: uniforms.uStreetLights, uNeonSpill: uniforms.uNeonSpill },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    vertexShader: /* glsl */ `
      varying vec2 vPoint;
      void main() {
        vPoint = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vPoint;
      uniform float uStreetLights, uNeonSpill;
      void main() {
        float level = max(0.0, 1.0 - length(vPoint));
        gl_FragColor = vec4(vec3(0.9, 0.85, 0.8) * level * level * 0.07 * uStreetLights * uNeonSpill, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
