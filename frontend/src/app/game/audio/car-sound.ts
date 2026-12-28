import { damp } from '../engine/math';

/** Lo que se necesita de un coche para que suene. */
export interface SoundSource {
  readonly id: string;
  /** m/s. */
  readonly speed: number;
  /** Intensidades entre 0 y 1. */
  readonly boost: number;
  readonly skid: number;
  /** Metros hasta la cámara. */
  readonly distance: number;
  /** Posición en pantalla, de -1 (izquierda) a 1 (derecha). */
  readonly pan: number;
}

/** Velocidad (m/s) a la que cada marcha llega al máximo de vueltas. */
const GEAR_TOPS = [15, 27, 40, 53, 67, 82];
/** Cuánto debe bajar la velocidad para reducir, y que no cambie de marcha sin parar. */
const DOWNSHIFT_MARGIN = 2.5;
const IDLE = 0.16;
/** Vueltas a las que entra una marcha nueva. */
const SHIFT_REVS = 0.55;

/** Marcha y vueltas del motor. Es solo sonido: la velocidad la decide el servidor. */
export class Gearbox {
  revs = IDLE;
  gear = 0;

  /** Vueltas entre 0 y 1. */
  update(speed: number, dt: number): number {
    while (this.gear < GEAR_TOPS.length - 1 && speed > GEAR_TOPS[this.gear]) {
      this.gear++;
    }
    while (this.gear > 0 && speed < GEAR_TOPS[this.gear - 1] - DOWNSHIFT_MARGIN) {
      this.gear--;
    }
    const bottom = this.gear === 0 ? 0 : GEAR_TOPS[this.gear - 1];
    const floor = this.gear === 0 ? IDLE : SHIFT_REVS;
    const progress = (speed - bottom) / (GEAR_TOPS[this.gear] - bottom);
    const target = floor + (1 - floor) * Math.max(-0.2, Math.min(1, progress));
    this.revs = damp(this.revs, target, 14, dt);
    return this.revs;
  }
}

/** Fuerza lateral (m/s²) a la que los neumáticos empiezan a chirriar y a la que ya no agarran. */
const SKID_START = 21;
const SKID_FULL = 38;

/** Derrape entre 0 y 1 según lo fuerte que se toma la curva. */
export function skidLevel(speed: number, curvature: number): number {
  const load = speed ** 2 * Math.abs(curvature);
  const t = Math.max(0, Math.min(1, (load - SKID_START) / (SKID_FULL - SKID_START)));
  return t * t * (3 - 2 * t);
}
