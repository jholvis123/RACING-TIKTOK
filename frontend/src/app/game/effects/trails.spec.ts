import { Color, Vector3 } from 'three';

import { TURBO, VEHICLE } from '../config/scene-config';
import { createCircuit } from '../track/circuit';
import { Trails } from './trails';

describe('Trails', () => {
  const path = createCircuit();
  const source = (boost: number) => ({
    rearDistance: 200,
    boost,
    color: new Color('#ff0000'),
    lateralAt: () => 0,
  });
  const draw = (count: number, boost: number) => {
    const trails = new Trails(path);
    trails.begin();
    for (let i = 0; i < count; i++) trails.add(source(boost));
    trails.commit();
    return trails;
  };

  it('no dibuja nada sin turbo', () => {
    expect(draw(3, 0).mesh.visible).toBe(false);
  });

  it('limita la longitud en metros', () => {
    const position = draw(1, 1).mesh.geometry.getAttribute('position');
    const start = new Vector3().fromBufferAttribute(position, 0);
    const end = new Vector3().fromBufferAttribute(position, TURBO.trailSegments * 2);
    expect(start.distanceTo(end)).toBeGreaterThan(TURBO.trailLength * 0.9);
    expect(start.distanceTo(end)).toBeLessThanOrEqual(TURBO.trailLength * 1.01);
  });

  it('no supera su reserva aunque haya más coches con turbo', () => {
    const { drawRange, index } = draw(VEHICLE.maxDetailed + 20, 1).mesh.geometry;
    expect(drawRange.count).toBe(index!.count);
  });
});
