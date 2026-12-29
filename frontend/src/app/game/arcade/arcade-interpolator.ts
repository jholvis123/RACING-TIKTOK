import { ArcadeSnapshot, GroundPoint } from '../../core/arcade-snapshot';
import { SYNC } from '../config/scene-config';

const BUFFER_SIZE = 6;
/** Un salto mayor en un solo estado es una recolocación, no movimiento. */
const TELEPORT_METERS = 6;

export interface Spot {
  x: number;
  z: number;
  heading: number;
}

interface Frame {
  readonly state: ArcadeSnapshot;
  /** Lo que se mueve, por identificador: participantes, zombis y peligros. */
  readonly spots: ReadonlyMap<string, Readonly<Spot>>;
}

export const zombieKey = ({ id }: GroundPoint | { id: number }) => `z${id}`;
export const hazardKey = ({ id }: GroundPoint) => `h${id}`;

/** Convierte estados espaciados en movimiento continuo, dibujando con un pequeño retardo. */
export class ArcadeInterpolator {
  private frames: Frame[] = [];
  private offset = 0;
  private from: Frame | null = null;
  private to: Frame | null = null;
  private alpha = 1;

  get latest(): ArcadeSnapshot | null {
    return this.frames[this.frames.length - 1]?.state ?? null;
  }

  push(state: ArcadeSnapshot, now: number): void {
    const latest = this.latest;
    const offset = state.serverTimeMs - now;
    const frame = { state, spots: index(state) };
    const gap = latest ? state.serverTimeMs - latest.serverTimeMs : Infinity;
    if (!latest || latest.roundId !== state.roundId || gap < 0 || gap > 1500) {
      this.frames = [frame];
      this.offset = offset;
      return;
    }
    if (gap === 0) {
      this.frames[this.frames.length - 1] = frame; // En pausa o en espera solo cambian los datos.
      return;
    }
    this.offset += (offset - this.offset) * 0.1;
    this.frames.push(frame);
    if (this.frames.length > BUFFER_SIZE) {
      this.frames.shift();
    }
  }

  /** Fija el instante que devolverán las consultas. */
  seek(now: number): ArcadeSnapshot | null {
    const time = now + this.offset - SYNC.renderDelayMs;
    const next = this.frames.findIndex(({ state }) => state.serverTimeMs >= time);
    this.to = (next < 0 ? this.frames[this.frames.length - 1] : this.frames[next]) ?? null;
    this.from = next > 0 ? this.frames[next - 1] : this.to;
    if (this.from && this.to && this.from !== this.to) {
      const start = this.from.state.serverTimeMs;
      this.alpha = (time - start) / (this.to.state.serverTimeMs - start);
    } else {
      this.alpha = 1;
    }
    return this.to?.state ?? null;
  }

  spotOf(key: string, out: Spot): Spot | null {
    const end = this.to?.spots.get(key);
    if (!end) {
      return null;
    }
    const start = this.from?.spots.get(key) ?? end;
    const jumped = Math.hypot(end.x - start.x, end.z - start.z) > TELEPORT_METERS;
    const alpha = jumped ? 1 : this.alpha;
    out.x = start.x + (end.x - start.x) * alpha;
    out.z = start.z + (end.z - start.z) * alpha;
    out.heading = start.heading + shortestTurn(start.heading, end.heading) * alpha;
    return out;
  }
}

export function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn;
}

function index(state: ArcadeSnapshot): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  state.fighters.forEach(({ id, x, z, heading }) => spots.set(id, { x, z, heading }));
  state.zombies?.zombies.forEach((z) => spots.set(zombieKey(z), { x: z.x, z: z.z, heading: 0 }));
  state.arena?.hazards.forEach((h) => spots.set(hazardKey(h), { x: h.x, z: h.z, heading: 0 }));
  return spots;
}
