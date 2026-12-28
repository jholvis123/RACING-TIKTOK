import {
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { DRAW_ORDER, TRACK } from '../config/scene-config';
import { createNeonMaterial } from '../rendering/neon-material';
import { patchShader } from '../rendering/shader-patch';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { buildGantry } from './gantry';
import { besideTrack, instantiate, Placement } from './placement';
import { createRibbon, ProfilePoint } from './ribbon';
import { createAsphaltMaterial, createGrassMaterial } from './road-materials';
import { TrackPath } from './track-path';
import {
  createBarrierTexture,
  createChevronTexture,
  createCurbTexture,
  createFenceTexture,
} from './track-textures';

const SIGN_SPACING = 9;
const SIGN_MIN_CURVATURE = 1 / 95;
const GROUND_LEVEL = -0.18;
const SIDES = [-1, 1] as const;

/** Asfalto, bordillos, barreras, línea de salida/meta y señalización. */
export function buildTrack(path: TrackPath, uniforms: ThemeUniforms): Group {
  const track = new Group();
  track.name = 'track';
  track.add(
    buildRoad(path, uniforms),
    buildCurbs(path),
    ...buildBarriers(path, uniforms),
    buildFence(path),
    buildGround(uniforms),
    buildGantry(path, uniforms),
    ...buildCornerSigns(path, uniforms),
  );
  return track;
}

function buildRoad(path: TrackPath, uniforms: ThemeUniforms): Mesh {
  const edge = TRACK.barrierOffset + 0.2;
  const profile = [-edge, -TRACK.roadHalfWidth, 0, TRACK.roadHalfWidth, edge].map((offset) => ({
    offset,
    height: 0,
    v: offset,
  }));
  const geometry = createRibbon(path, profile, { metersPerRepeat: path.length });
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uv.getX(i) * path.length); // El shader del asfalto trabaja en metros.
  }
  const road = new Mesh(geometry, createAsphaltMaterial(uniforms));
  road.receiveShadow = true;
  return road;
}

/** Aplica el mismo perfil a ambos lados y lo une en una malla. */
function bothSides(create: (side: -1 | 1) => BufferGeometry): BufferGeometry {
  const parts = SIDES.map(create);
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

const profileOf = (side: number, points: readonly (readonly [number, number, number])[]) =>
  points.map(([offset, height, v]): ProfilePoint => ({ offset: side * offset, height, v }));

function buildCurbs(path: TrackPath): Mesh {
  const inner = TRACK.roadHalfWidth;
  const geometry = bothSides((side) =>
    createRibbon(
      path,
      profileOf(side, [
        [inner, 0.012, 0],
        [inner + 0.35, 0.075, 0.3],
        [inner + 0.85, 0.085, 0.75],
        [inner + 1.1, 0.012, 1],
      ]),
      { metersPerRepeat: 3.2 },
    ),
  );
  const curbs = new Mesh(
    geometry,
    new MeshStandardMaterial({ map: createCurbTexture(), roughness: 0.5, side: DoubleSide }),
  );
  curbs.receiveShadow = true;
  return curbs;
}

function buildBarriers(path: TrackPath, uniforms: ThemeUniforms): Mesh[] {
  const wall = TRACK.barrierOffset;
  const panels = new Mesh(
    bothSides((side) =>
      createRibbon(
        path,
        profileOf(side, [
          [wall - 0.3, 0, 0],
          [wall - 0.15, 0.22, 0.1],
          [wall, 0.3, 0.13],
          [wall + 0.02, 1.08, 0.98],
          [wall + 0.3, 1.1, 1],
          [wall + 0.3, 0, 1],
        ]),
        { metersPerRepeat: 32, reversed: side > 0 },
      ),
    ),
    new MeshStandardMaterial({ map: createBarrierTexture(), roughness: 0.45, side: DoubleSide }),
  );
  panels.receiveShadow = true;
  const tubes = SIDES.map(
    (side) =>
      new Mesh(
        createRibbon(
          path,
          profileOf(side, [
            [wall - 0.04, 1.13, 0],
            [wall - 0.04, 1.21, 0.5],
            [wall + 0.1, 1.23, 1],
          ]),
          { metersPerRepeat: 10 },
        ),
        createNeonMaterial(
          side < 0 ? uniforms.uNeonLeft : uniforms.uNeonRight,
          uniforms.uNeonIntensity,
        ),
      ),
  );
  return [panels, ...tubes];
}

function buildFence(path: TrackPath): Mesh {
  const base = TRACK.barrierOffset + 0.2;
  return new Mesh(
    bothSides((side) =>
      createRibbon(
        path,
        profileOf(side, [
          [base, 1.1, 0],
          [base, 3.2, 8],
          [base - 0.4, 3.7, 10],
        ]),
        { metersPerRepeat: 0.3, step: 5 },
      ),
    ),
    new MeshStandardMaterial({
      map: createFenceTexture(),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      roughness: 0.6,
      metalness: 0.5,
    }),
  );
}

function buildGround(uniforms: ThemeUniforms): Mesh {
  const geometry = new CircleGeometry(1500, 40).rotateX(-Math.PI / 2).translate(0, GROUND_LEVEL, 0);
  const ground = new Mesh(geometry, createGrassMaterial(uniforms));
  ground.receiveShadow = true;
  ground.renderOrder = DRAW_ORDER.ground;
  return ground;
}

/** Flechas en el exterior de las curvas, orientadas a quien llega. */
function buildCornerSigns(path: TrackPath, uniforms: ThemeUniforms): InstancedMesh[] {
  const left: Placement[] = [];
  const right: Placement[] = [];
  for (let distance = 0; distance < path.length; distance += SIGN_SPACING) {
    const curvature = path.curvatureAt(distance);
    if (Math.abs(curvature) < SIGN_MIN_CURVATURE) {
      continue;
    }
    const outside = curvature > 0 ? 1 : -1;
    const { position, angle } = besideTrack(path, distance, outside * (TRACK.barrierOffset + 0.8));
    (curvature > 0 ? left : right).push({
      position: position.setY(2.35),
      angle: angle + Math.PI - outside * 0.35,
    });
  }
  const material = patchShader(
    new MeshBasicMaterial({ map: createChevronTexture(), side: DoubleSide }),
    {
      uniforms: { uSignColor: uniforms.uNeonRight },
      fragment: {
        '#include <common>': '#include <common>\nuniform vec3 uSignColor;',
        '#include <map_fragment>': /* glsl */ `
          #include <map_fragment>
          diffuseColor.rgb *= mix(vec3(1.0), uSignColor, step(0.3, diffuseColor.r) * 0.85) * 1.35;`,
      },
      key: 'corner-sign',
    },
  );
  const arrowRight = new PlaneGeometry(2.1, 2.1);
  const arrowLeft = mirrorTexture(arrowRight.clone());
  return [
    { geometry: arrowLeft, placements: left },
    { geometry: arrowRight, placements: right },
  ].map(({ geometry, placements }, i) => {
    const signs = instantiate(geometry, material, placements);
    signs.name = i === 0 ? 'signs-left' : 'signs-right';
    return signs;
  });
}

function mirrorTexture(geometry: PlaneGeometry): PlaneGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, 1 - uv.getX(i));
  }
  return geometry;
}
