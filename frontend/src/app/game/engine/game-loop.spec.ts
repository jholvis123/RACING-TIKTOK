import { vi } from 'vitest';

import { GameLoop } from './game-loop';

describe('GameLoop', () => {
  let frames: Map<number, () => void>;
  let now = 0;

  beforeEach(() => {
    frames = new Map();
    let next = 1;
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      frames.set(next, callback);
      return next++;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const runFrame = (time: number) => {
    now = time;
    const [id, callback] = [...frames][0];
    frames.delete(id);
    callback();
  };

  it('entrega el tiempo transcurrido y limita las pausas largas', () => {
    const deltas: number[] = [];
    new GameLoop((dt) => deltas.push(dt)).start();
    runFrame(20);
    runFrame(60_000);
    expect(deltas).toEqual([0.02, 0.1]);
  });

  it('al detenerse no deja animaciones pendientes, ni duplica el bucle al iniciar dos veces', () => {
    const loop = new GameLoop(() => undefined);
    loop.start();
    loop.start();
    expect(frames.size).toBe(1);
    loop.stop();
    expect(frames.size).toBe(0);
  });
});
