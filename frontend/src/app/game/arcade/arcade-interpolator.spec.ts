import { arcadeSnapshot, fighterState } from '../testing/factories';
import { ArcadeInterpolator, shortestTurn } from './arcade-interpolator';

describe('ArcadeInterpolator', () => {
  const at = (serverTimeMs: number, x: number, roundId = 'p1') =>
    arcadeSnapshot({ serverTimeMs, roundId, fighters: [fighterState({ id: 'a', x })] });
  const spot = () => ({ x: 0, z: 0, heading: 0 });

  it('interpola la posición entre dos estados', () => {
    const interpolator = new ArcadeInterpolator();
    interpolator.push(at(1000, 0), 0);
    interpolator.push(at(1100, 2), 100);
    interpolator.seek(270); // Se dibuja con 220 ms de retardo: 1050.
    expect(interpolator.spotOf('a', spot())?.x).toBeCloseTo(1);
  });

  it('no arrastra a quien aparece en otro sitio', () => {
    const interpolator = new ArcadeInterpolator();
    interpolator.push(at(1000, 0), 0);
    interpolator.push(at(1100, 30), 100);
    interpolator.seek(270);
    expect(interpolator.spotOf('a', spot())?.x).toBe(30);
  });

  it('una partida nueva empieza sin restos de la anterior', () => {
    const interpolator = new ArcadeInterpolator();
    interpolator.push(at(1000, 0), 0);
    interpolator.push(at(900, 5, 'p2'), 100);
    interpolator.seek(5000);
    expect(interpolator.spotOf('a', spot())?.x).toBe(5);
    expect(interpolator.spotOf('otro', spot())).toBeNull();
  });

  it('gira por el lado corto', () => {
    expect(shortestTurn(3, -3)).toBeCloseTo(0.283, 2);
    expect(shortestTurn(0.1, -0.1)).toBeCloseTo(-0.2);
  });
});
