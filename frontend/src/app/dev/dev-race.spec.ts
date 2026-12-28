import { createCircuit } from '../game/track/circuit';
import { DevRace } from './dev-race';

describe('DevRace (datos de desarrollo)', () => {
  const path = createCircuit();

  it('recorre cuenta atrás, carrera de 180 s y final con todos los coches parados', () => {
    const race = new DevRace(path, 4);
    expect(race.snapshot().status).toBe('COUNTDOWN');
    race.advance(10.1);
    expect(race.snapshot().status).toBe('RUNNING');
    race.advance(180);
    expect(race.snapshot().status).toBe('FINISHED');
    race.advance(6);
    const { racers } = race.snapshot();
    expect(racers.every((r) => r.speed === 0 && r.finishTime === 180)).toBe(true);
    expect(racers[0].distance).toBeGreaterThan(path.length * 3);
  });

  it('incorpora a un jugador con la carrera en marcha, desde la salida', () => {
    const race = new DevRace(path, 4);
    race.advance(24.9);
    expect(race.snapshot().racers).toHaveLength(3);
    race.advance(0.2);
    const { racers } = race.snapshot();
    expect(racers).toHaveLength(4);
    expect(racers[3].distance).toBeLessThan(5);
  });

  it('da el mismo resultado a 20 y a 144 actualizaciones por segundo', () => {
    const run = (rate: number) => {
      const race = new DevRace(path, 5);
      for (let i = 0; i < rate * 60; i++) race.advance(1 / rate);
      return race.snapshot().racers[0].distance;
    };
    expect(Math.abs(run(20) - run(144))).toBeLessThan(2);
  });

  it('frena antes de las curvas', () => {
    const race = new DevRace(path, 1);
    race.advance(12);
    const speeds = Array.from({ length: 300 }, () => {
      race.advance(0.1);
      return race.snapshot().racers[0].speed;
    });
    expect(Math.min(...speeds.slice(50))).toBeLessThan(Math.max(...speeds) * 0.8);
  });
});
