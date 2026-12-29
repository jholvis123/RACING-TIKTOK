import { FighterState } from '../../core/arcade-snapshot';
import { Arrivals } from './arrivals';

/** Elige a quién sigue la cámara: primero quien participa, para que se encuentre en pantalla. */
export class HeroPicker {
  id: string | null = null;
  private left = 0;

  /** @param holdSeconds Tiempo con el mismo protagonista. */
  constructor(private readonly holdSeconds: number) {}

  choose(
    fighters: readonly FighterState[],
    arrivals: Arrivals,
    dt: number,
    appeal: (fighter: FighterState) => number = () => 0,
  ): string | null {
    this.left -= dt;
    const present = fighters.filter((f) => f.status !== 'OUT');
    const isPresent = present.some((f) => f.id === this.id);
    if (isPresent && this.left > 0) {
      return this.id;
    }
    this.left = this.holdSeconds;
    const interest = (f: FighterState) =>
      Number(arrivals.isFresh(f.id)) * 7 +
      Number(f.power) * 6 +
      Number(f.active ?? false) * 5 +
      Number(!f.bot) * 3 +
      Number(f.status === 'ALIVE') * 2 +
      Number(f.health < 45) +
      appeal(f) +
      Math.random() * 2 -
      Number(f.id === this.id && present.length > 1) * 9;
    this.id = present.length
      ? present
          .map((f) => ({ f, score: interest(f) }))
          .reduce((a, b) => (b.score > a.score ? b : a)).f.id
      : null;
    return this.id;
  }
}
