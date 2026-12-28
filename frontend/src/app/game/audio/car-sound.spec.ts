import { Gearbox, skidLevel } from './car-sound';

const DT = 1 / 60;

describe('Gearbox', () => {
  const settle = (box: Gearbox, speed: number) => {
    for (let i = 0; i < 60; i++) {
      box.update(speed, DT);
    }
    return box.revs;
  };

  it('parado queda al ralentí y al acelerar sube de vueltas', () => {
    const box = new Gearbox();
    const idle = settle(box, 0);
    expect(idle).toBeLessThan(0.2);
    expect(settle(box, 14)).toBeGreaterThan(0.9);
  });

  it('al cambiar de marcha las vueltas caen y vuelven a subir', () => {
    const box = new Gearbox();
    const before = settle(box, 26.9);
    expect(settle(box, 27.5)).toBeLessThan(before - 0.25);
    expect(box.gear).toBe(2);
    expect(settle(box, 39.9)).toBeGreaterThan(0.95);
  });

  it('una velocidad que oscila en el límite no cambia de marcha sin parar', () => {
    const box = new Gearbox();
    settle(box, 27.5);
    const gears = new Set<number>();
    for (let i = 0; i < 100; i++) {
      box.update(i % 2 ? 26 : 28, DT);
      gears.add(box.gear);
    }
    expect(gears.size).toBe(1);
  });
});

describe('skidLevel', () => {
  it('chirría en una curva al límite, más con turbo, y nunca en recta', () => {
    const tight = 1 / 60; // A 42 m/s son unos 30 m/s² de fuerza lateral.
    expect(skidLevel(80, 0)).toBe(0);
    expect(skidLevel(30, tight)).toBe(0);
    expect(skidLevel(42.4, tight)).toBeGreaterThan(0.3);
    expect(skidLevel(48, -tight)).toBeGreaterThan(skidLevel(42.4, tight));
    expect(skidLevel(80, tight)).toBe(1);
  });
});
