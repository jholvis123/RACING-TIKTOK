import { SYNC } from '../config/scene-config';
import { racerState, snapshot } from '../testing/factories';
import { SnapshotInterpolator } from './snapshot-interpolator';

const DELAY = SYNC.renderDelayMs;

describe('SnapshotInterpolator', () => {
  const at = (distance: number, id = 'a') => racerState({ id, distance, speed: 50 });

  it('sin datos no inventa corredores', () => {
    expect(new SnapshotInterpolator().sample(1000)).toEqual([]);
  });

  it('interpola entre dos snapshots', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1000, [at(0)]), 0);
    interpolator.push(snapshot(1100, [at(10)]), 100);
    expect(interpolator.sample(50 + DELAY)[0].distance).toBeCloseTo(5);
  });

  it('limita la extrapolación si dejan de llegar datos', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1000, [at(100)]), 0);
    const max = 100 + (50 * SYNC.maxExtrapolationMs) / 1000;
    expect(interpolator.sample(60_000)[0].distance).toBeCloseTo(max);
  });

  it('descarta snapshots repetidos o fuera de orden', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1100, [at(10)]), 100);
    interpolator.push(snapshot(1000, [at(0)]), 110);
    expect(interpolator.latest?.serverTimeMs).toBe(1100);
  });

  it('salta al estado actual tras una desconexión larga', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1000, [at(0)]), 0);
    interpolator.push(snapshot(31_000, [at(1500)]), 30_400);
    expect(interpolator.sample(30_400)[0].distance).toBe(1500);
  });

  it('no mezcla dos carreras distintas', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1000, [at(900)], 'r1'), 0);
    interpolator.push(snapshot(1100, [at(0, 'b')], 'r2'), 100);
    const racers = interpolator.sample(100);
    expect(racers.map((r) => r.state.id)).toEqual(['b']);
    expect(racers[0].distance).toBe(0);
  });

  it('muestra a quien se incorpora desde su primer snapshot', () => {
    const interpolator = new SnapshotInterpolator();
    interpolator.push(snapshot(1000, [at(500)]), 0);
    interpolator.push(snapshot(1100, [at(505), at(0, 'late')]), 100);
    const late = interpolator.sample(50 + DELAY).find((r) => r.state.id === 'late');
    expect(late?.distance).toBe(0);
  });
});
