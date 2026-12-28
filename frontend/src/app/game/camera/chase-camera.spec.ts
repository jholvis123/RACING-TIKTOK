import { Vector3 } from 'three';

import { CAMERA } from '../config/scene-config';
import { createCircuit } from '../track/circuit';
import { createTrackFrame } from '../track/track-path';
import { ChaseCamera } from './chase-camera';

describe('ChaseCamera', () => {
  const path = createCircuit();
  const targetAt = (distance: number, id = 'a') => {
    const frame = path.frameAt(distance, createTrackFrame());
    return { id, position: frame.position, heading: frame.tangent, speed: 60, boostLevel: 0 };
  };

  it('mantiene el coche dentro del encuadre y por delante durante toda la vuelta', () => {
    const chase = new ChaseCamera();
    const dt = 1 / 60;
    for (let d = 0; d < path.length; d += 60 * dt) {
      const target = targetAt(d);
      chase.update(target, dt);
      chase.camera.updateMatrixWorld();
      const screen = target.position.clone().setY(0.7).project(chase.camera);
      expect(Math.abs(screen.x)).toBeLessThan(0.75);
      expect(Math.abs(screen.y)).toBeLessThan(0.9);
      expect(screen.z).toBeLessThan(1);
    }
  });

  it('se coloca igual con 30 y con 120 FPS', () => {
    const run = (fps: number) => {
      const chase = new ChaseCamera();
      for (let i = 0; i <= fps * 5; i++) {
        chase.update(targetAt((60 * i) / fps), i === 0 ? 0 : 1 / fps);
      }
      return chase.camera.position;
    };
    expect(run(30).distanceTo(run(120))).toBeLessThan(0.6);
  });

  it('corta de plano si el nuevo líder está lejos, y se desliza si está cerca', () => {
    const chase = new ChaseCamera();
    chase.update(targetAt(0), 0.016);
    const before = chase.camera.position.clone();
    chase.update(targetAt(20, 'b'), 0.016);
    expect(chase.camera.position.distanceTo(before)).toBeLessThan(3);
    const far = targetAt(700, 'c');
    chase.update(far, 0.016);
    const flat = chase.camera.position.clone().setY(0);
    expect(flat.distanceTo(far.position)).toBeLessThan(
      CAMERA.distance + CAMERA.speedDistance * 1.4,
    );
    expect(far.heading.dot(new Vector3().subVectors(far.position, flat))).toBeGreaterThan(0);
  });
});
