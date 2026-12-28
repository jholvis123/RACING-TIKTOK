import { ADAPTIVE_QUALITY } from '../config/scene-config';
import { AdaptiveQuality } from './adaptive-quality';

describe('AdaptiveQuality', () => {
  /** Dibuja a `fps` durante unos segundos y cuenta los pasos que baja. */
  const play = (quality: AdaptiveQuality, fps: number, seconds: number, from = 0) => {
    let drops = 0;
    for (let i = 0; i < fps * seconds; i++) {
      drops += quality.observe(from + (i * 1000) / fps) ? 1 : 0;
    }
    return drops;
  };

  it('no toca nada a 30 FPS o más, aunque pase una hora', () => {
    for (const fps of [30, 60]) {
      const quality = new AdaptiveQuality();
      expect(play(quality, fps, 3600)).toBe(0);
      expect(quality.step).toEqual({ effects: true, resolution: 1 });
    }
  });

  it('en un equipo lento baja paso a paso hasta el último y ahí se queda', () => {
    const quality = new AdaptiveQuality();
    expect(play(quality, 15, 14)).toBe(1);
    expect(quality.step).toEqual({ effects: false, resolution: 1 });
    expect(play(quality, 15, 300, 14_000)).toBe(ADAPTIVE_QUALITY.steps.length - 2);
    expect(quality.step.resolution).toBe(0.6);
  });

  it('un tirón breve o una pestaña oculta no empeoran la imagen', () => {
    const quality = new AdaptiveQuality();
    play(quality, 60, 10);
    play(quality, 10, 4, 10_000);
    play(quality, 60, 10, 14_000);
    for (let hidden = 1; hidden <= 5; hidden++) {
      play(quality, 60, 6, 24_000 + hidden * 60_000);
    }
    expect(quality.step.effects).toBe(true);
  });
});
