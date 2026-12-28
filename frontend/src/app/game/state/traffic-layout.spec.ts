import { modulo } from '../engine/math';
import { TrafficLayout } from './traffic-layout';

const LENGTH = 1500;
const GAP = 8;

function minimumGap(layout: TrafficLayout, distances: readonly number[]): number {
  const entries = distances.map((distance, i) => ({ id: `p${i}`, distance }));
  const slots = [...layout.arrange(entries).entries()].map(([id, slot]) => ({
    lane: slot.lane,
    at: entries.find((e) => e.id === id)!.distance - slot.backOff,
  }));
  let best = Infinity;
  slots.forEach((a, i) =>
    slots.slice(i + 1).forEach((b) => {
      if (a.lane === b.lane) {
        const d = modulo(a.at - b.at, LENGTH);
        best = Math.min(best, d, LENGTH - d);
      }
    }),
  );
  return best;
}

describe('TrafficLayout', () => {
  it('forma una parrilla sin superponer 200 coches en la misma salida', () => {
    const layout = new TrafficLayout(LENGTH, GAP);
    expect(minimumGap(layout, Array(200).fill(0))).toBeGreaterThanOrEqual(GAP);
  });

  it('separa también a los doblados, que coinciden en pista con otra vuelta', () => {
    const layout = new TrafficLayout(LENGTH, GAP);
    const distances = [LENGTH * 2 + 3, LENGTH * 2, LENGTH + 2, LENGTH, 4, 1, 0];
    expect(minimumGap(layout, distances)).toBeGreaterThanOrEqual(GAP - 1);
  });

  it('mantiene el carril mientras esté libre', () => {
    const layout = new TrafficLayout(LENGTH, GAP);
    const entry = (distance: number) => [{ id: 'a', distance }];
    const first = layout.arrange(entry(10)).get('a')!;
    const later = layout.arrange(entry(400)).get('a')!;
    expect(later).toEqual({ lane: first.lane, backOff: 0 });
  });
});
