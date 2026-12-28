import { TRACK } from '../config/scene-config';
import { createCircuit } from './circuit';
import { createTrackFrame } from './track-path';

describe('circuito', () => {
  const path = createCircuit();

  it('es cerrado: la posición y el rumbo continúan al completar la vuelta', () => {
    const end = path.frameAt(path.length - 0.01, createTrackFrame());
    const start = path.frameAt(0, createTrackFrame());
    expect(end.position.distanceTo(start.position)).toBeLessThan(0.05);
    expect(end.tangent.angleTo(start.tangent)).toBeLessThan(0.02);
  });

  it('está parametrizado en metros: avanzar 1 m mueve 1 m', () => {
    for (let d = 0; d < path.length; d += 7) {
      const a = path.frameAt(d, createTrackFrame());
      const b = path.frameAt(d + 1, createTrackFrame());
      expect(a.position.distanceTo(b.position)).toBeCloseTo(1, 1);
    }
  });

  it('tiene rectas y curvas a ambos lados', () => {
    const curvatures = Array.from({ length: Math.floor(path.length) }, (_, d) =>
      path.curvatureAt(d),
    );
    expect(Math.max(...curvatures)).toBeGreaterThan(1 / 100);
    expect(Math.min(...curvatures)).toBeLessThan(-1 / 100);
    expect(curvatures.filter((c) => Math.abs(c) < 1 / 600).length).toBeGreaterThan(100);
  });

  it('ninguna curva es más cerrada que las barreras, así que los bordes no se cruzan', () => {
    for (let d = 0; d < path.length; d++) {
      expect(1 / Math.abs(path.curvatureAt(d))).toBeGreaterThan(TRACK.barrierOffset * 1.5);
    }
  });

  it('asigna curvatura positiva a los giros a la izquierda', () => {
    const d = Array.from({ length: Math.floor(path.length) }, (_, i) => i).find(
      (i) => path.curvatureAt(i) > 1 / 100,
    )!;
    const before = path.frameAt(d, createTrackFrame());
    const after = path.frameAt(d + 5, createTrackFrame());
    expect(after.tangent.dot(before.right)).toBeLessThan(0);
  });
});
