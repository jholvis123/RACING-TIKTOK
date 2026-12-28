import { ADAPTIVE_QUALITY } from '../config/scene-config';

export type QualityStep = (typeof ADAPTIVE_QUALITY.steps)[number];

/**
 * Baja la calidad por pasos si la imagen no es fluida. Nunca la sube sola: alternar entre dos
 * pasos se notaría más en el LIVE que quedarse en el inferior. Recargar vuelve al primero.
 */
export class AdaptiveQuality {
  private index: number;
  private windowStart: number | null = null;
  private last = 0;
  private frames = 0;
  private slow = 0;

  constructor(firstStep = 0) {
    this.index = firstStep;
  }

  get step(): QualityStep {
    return ADAPTIVE_QUALITY.steps[this.index];
  }

  /** @returns `true` si acaba de bajar un paso. */
  observe(now: number): boolean {
    const { steps, minFps, windowMs, slowWindows, settleMs, maxGapMs } = ADAPTIVE_QUALITY;
    if (this.index === steps.length - 1) {
      return false;
    }
    if (this.windowStart === null || now - this.last > maxGapMs) {
      this.restart(now + settleMs);
      this.slow = 0;
    }
    this.last = now;
    if (this.windowStart === null || now < this.windowStart) {
      return false;
    }
    const elapsed = now - this.windowStart;
    if (elapsed < windowMs) {
      this.frames++;
      return false;
    }
    this.slow = (this.frames * 1000) / elapsed < minFps ? this.slow + 1 : 0;
    this.restart(now);
    if (this.slow < slowWindows) {
      return false;
    }
    this.index++;
    this.slow = 0;
    this.restart(now + settleMs);
    return true;
  }

  private restart(start: number): void {
    this.windowStart = start;
    this.frames = 0;
  }
}
