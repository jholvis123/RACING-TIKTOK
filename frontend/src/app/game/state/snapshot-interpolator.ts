import { RaceSnapshot, RacerState } from '../../core/race-snapshot';
import { SYNC } from '../config/scene-config';

export interface VisualRacer {
  readonly state: RacerState;
  readonly distance: number;
  readonly speed: number;
}

const BUFFER_SIZE = 8;

/** Convierte snapshots espaciados en movimiento continuo, dibujando con un pequeño retardo. */
export class SnapshotInterpolator {
  private buffer: RaceSnapshot[] = [];
  private clockOffsetMs = 0;

  get latest(): RaceSnapshot | undefined {
    return this.buffer[this.buffer.length - 1];
  }

  push(snapshot: RaceSnapshot, nowMs: number): void {
    const offset = snapshot.serverTimeMs - nowMs;
    const latest = this.latest;
    if (!latest || latest.raceId !== snapshot.raceId) {
      this.buffer = [snapshot];
      this.clockOffsetMs = offset;
      return;
    }
    if (snapshot.serverTimeMs <= latest.serverTimeMs) {
      return; // Llegó repetido o fuera de orden: ya hay un estado más reciente.
    }
    const gap = snapshot.serverTimeMs - latest.serverTimeMs;
    const reconnected = gap > SYNC.renderDelayMs + SYNC.maxExtrapolationMs;
    this.clockOffsetMs = reconnected
      ? offset
      : this.clockOffsetMs + (offset - this.clockOffsetMs) * 0.1;
    if (reconnected) {
      this.buffer = [];
    }
    this.buffer.push(snapshot);
    if (this.buffer.length > BUFFER_SIZE) {
      this.buffer.shift();
    }
  }

  sample(nowMs: number): VisualRacer[] {
    const latest = this.latest;
    if (!latest) {
      return [];
    }
    const time = nowMs + this.clockOffsetMs - SYNC.renderDelayMs;
    const nextIndex = this.buffer.findIndex((s) => s.serverTimeMs >= time);
    if (nextIndex === -1) {
      return this.extrapolate(latest, time);
    }
    const next = this.buffer[nextIndex];
    if (nextIndex === 0) {
      return next.racers.map((state) => ({ state, distance: state.distance, speed: state.speed }));
    }
    return this.interpolate(this.buffer[nextIndex - 1], next, time);
  }

  private interpolate(from: RaceSnapshot, to: RaceSnapshot, time: number): VisualRacer[] {
    const alpha = (time - from.serverTimeMs) / (to.serverTimeMs - from.serverTimeMs);
    const previous = new Map(from.racers.map((r) => [r.id, r]));
    return to.racers.map((state) => {
      const start = previous.get(state.id) ?? state;
      return {
        state,
        distance: start.distance + (state.distance - start.distance) * alpha,
        speed: start.speed + (state.speed - start.speed) * alpha,
      };
    });
  }

  private extrapolate(latest: RaceSnapshot, time: number): VisualRacer[] {
    const seconds = Math.min(time - latest.serverTimeMs, SYNC.maxExtrapolationMs) / 1000;
    return latest.racers.map((state) => ({
      state,
      distance: state.distance + state.speed * seconds,
      speed: state.speed,
    }));
  }
}
