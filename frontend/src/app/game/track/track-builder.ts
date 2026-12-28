import {
  BoxGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';

import { TRACK } from '../config/scene-config';
import { createRibbon } from './ribbon';
import { createTrackFrame, TrackPath } from './track-path';
import {
  createAsphaltTexture,
  createBannerTexture,
  createCheckerTexture,
  createChevronTexture,
  createStripeTexture,
} from './track-textures';

const SIGN_SPACING = 14;
const SIGN_MIN_CURVATURE = 1 / 85;

/** Asfalto, bordillos, barreras, línea de salida/meta y señalización. */
export function buildTrack(path: TrackPath): Group {
  const track = new Group();
  track.name = 'track';
  track.add(buildRoad(path), ...buildCurbs(path), ...buildBarriers(path));
  track.add(buildStartFinish(path), buildCornerSigns(path));
  return track;
}

function buildRoad(path: TrackPath): Mesh {
  const half = TRACK.roadHalfWidth;
  const road = new Mesh(
    createRibbon(path, { offset: -half, height: 0.02 }, { offset: half, height: 0.02 }, 16),
    new MeshStandardMaterial({ map: createAsphaltTexture(), roughness: 0.78, metalness: 0.05 }),
  );
  road.receiveShadow = true;
  return road;
}

function buildCurbs(path: TrackPath): Mesh[] {
  const material = new MeshStandardMaterial({
    map: createStripeTexture('#e8263f', '#f4f4f6'),
    roughness: 0.6,
  });
  const inner = TRACK.roadHalfWidth;
  const outer = inner + TRACK.curbWidth;
  const low = { inner: 0.03, outer: 0.1 };
  return [
    createRibbon(
      path,
      { offset: -outer, height: low.outer },
      { offset: -inner, height: low.inner },
      4,
    ),
    createRibbon(
      path,
      { offset: inner, height: low.inner },
      { offset: outer, height: low.outer },
      4,
    ),
  ].map((geometry) => {
    const curb = new Mesh(geometry, material);
    curb.receiveShadow = true;
    return curb;
  });
}

function buildBarriers(path: TrackPath): Mesh[] {
  const wall = new MeshStandardMaterial({
    map: createStripeTexture('#dfe3ee', '#2b50e0'),
    roughness: 0.5,
    side: DoubleSide,
  });
  const rail = new MeshBasicMaterial({ color: '#36e0ff', side: DoubleSide });
  return [-TRACK.barrierOffset, TRACK.barrierOffset].flatMap((offset) => [
    new Mesh(createRibbon(path, { offset, height: 0 }, { offset, height: 0.95 }, 12), wall),
    new Mesh(createRibbon(path, { offset, height: 1.0 }, { offset, height: 1.08 }, 12), rail),
  ]);
}

/** En un circuito cerrado, la salida y la meta son la misma línea. */
function buildStartFinish(path: TrackPath): Group {
  const group = new Group();
  group.name = 'start-finish';
  const width = TRACK.roadHalfWidth * 2;

  const line = new Mesh(
    new PlaneGeometry(width, 2.4),
    new MeshStandardMaterial({ map: createCheckerTexture(20, 3), roughness: 0.7 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.045;
  line.receiveShadow = true;

  const metal = new MeshStandardMaterial({ color: '#23263a', roughness: 0.4, metalness: 0.7 });
  const postGeometry = new BoxGeometry(0.7, 8.4, 0.7);
  const posts = [-1, 1].map((side) => {
    const post = new Mesh(postGeometry, metal);
    post.position.set(side * (TRACK.roadHalfWidth + 2.2), 4.2, 0);
    return post;
  });
  const beam = new Mesh(new BoxGeometry(width + 5.2, 2.3, 0.6), metal);
  beam.position.y = 8;

  const bannerGeometry = new PlaneGeometry(width + 4.6, 1.95);
  const banners = [
    { text: 'SALIDA  ·  META', z: -0.32, turn: Math.PI },
    { text: 'RACING LIVE', z: 0.32, turn: 0 },
  ].map(({ text, z, turn }) => {
    const banner = new Mesh(
      bannerGeometry,
      new MeshBasicMaterial({ map: createBannerTexture(text), toneMapped: false }),
    );
    banner.position.set(0, 8, z);
    banner.rotation.y = turn;
    return banner;
  });

  group.add(line, beam, ...posts, ...banners);
  alignToTrack(group, path, 0);
  return group;
}

function buildCornerSigns(path: TrackPath): InstancedMesh {
  const placements: Matrix4[] = [];
  const frame = createTrackFrame();
  const up = new Vector3(0, 1, 0);
  for (let d = 0; d < path.length; d += SIGN_SPACING) {
    const curvature = path.curvatureAt(d);
    if (Math.abs(curvature) < SIGN_MIN_CURVATURE) {
      continue;
    }
    path.frameAt(d, frame);
    const turnsLeft = curvature > 0;
    const outside = (turnsLeft ? 1 : -1) * (TRACK.barrierOffset + 0.8);
    const position = frame.position.clone().addScaledVector(frame.right, outside).setY(1.9);
    const facing = frame.tangent.clone().negate();
    const rotation = new Quaternion().setFromAxisAngle(up, Math.atan2(facing.x, facing.z));
    // La textura apunta a la izquierda; en curvas a la derecha se refleja.
    placements.push(
      new Matrix4().compose(position, rotation, new Vector3(turnsLeft ? 1 : -1, 1, 1)),
    );
  }
  const signs = new InstancedMesh(
    new PlaneGeometry(1.9, 1.5),
    new MeshBasicMaterial({ map: createChevronTexture(), side: DoubleSide }),
    placements.length,
  );
  signs.name = 'corner-signs';
  placements.forEach((matrix, i) => signs.setMatrixAt(i, matrix));
  return signs;
}

export function alignToTrack(object: Object3D, path: TrackPath, distance: number): void {
  const frame = path.frameAt(distance, createTrackFrame());
  object.position.copy(frame.position);
  object.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
}
