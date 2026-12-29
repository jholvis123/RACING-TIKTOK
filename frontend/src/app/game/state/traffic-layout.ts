import { TRACK } from '../config/scene-config';
import { modulo } from '../engine/math';

export interface TrafficSlot {
  readonly lane: number;
  /** Metros que el coche se dibuja por detrás de su distancia oficial. */
  readonly backOff: number;
}

export interface TrafficEntry {
  readonly id: string;
  readonly distance: number;
  /** Carril que ocupa según el servidor. */
  readonly lane?: number;
}

/**
 * Reparte los coches en carriles para que no se superpongan. Es solo visual:
 * si no cabe ninguno más a su altura, el coche se dibuja en la siguiente fila.
 */
export class TrafficLayout {
  private readonly lanes = new Map<string, number>();
  private readonly cells: number;
  private readonly occupied: Uint8Array[];

  constructor(
    trackLength: number,
    private readonly gap: number,
  ) {
    this.cells = Math.floor(trackLength);
    this.occupied = Array.from({ length: TRACK.laneCount }, () => new Uint8Array(this.cells));
  }

  /** `entries` debe llegar ordenado por puesto, con el líder primero. */
  arrange(entries: readonly TrafficEntry[]): Map<string, TrafficSlot> {
    this.occupied.forEach((lane) => lane.fill(0));
    const slots = new Map<string, TrafficSlot>();
    for (const entry of entries) {
      const slot = this.findSlot(entry);
      this.occupy(slot.lane, entry.distance - slot.backOff);
      this.lanes.set(entry.id, slot.lane);
      slots.set(entry.id, slot);
    }
    for (const id of this.lanes.keys()) {
      if (!slots.has(id)) {
        this.lanes.delete(id);
      }
    }
    return slots;
  }

  static lateralOffset(lane: number): number {
    return (lane - (TRACK.laneCount - 1) / 2) * TRACK.laneSpacing;
  }

  private findSlot(entry: TrafficEntry): TrafficSlot {
    const current = this.lanes.get(entry.id) ?? Math.floor(TRACK.laneCount / 2);
    const wanted = entry.lane ?? current;
    // Manda el carril oficial; entre dos igual de lejos, el que ya ocupa, para no zigzaguear.
    const cost = (lane: number) => Math.abs(lane - wanted) + 0.4 * Math.abs(lane - current);
    const byProximity = Array.from({ length: TRACK.laneCount }, (_, i) => i).sort(
      (a, b) => cost(a) - cost(b),
    );
    for (let backOff = 0; backOff < this.cells; backOff++) {
      const cell = this.cellOf(entry.distance - backOff);
      const lane = byProximity.find((candidate) => !this.occupied[candidate][cell]);
      if (lane !== undefined) {
        return { lane, backOff };
      }
    }
    return { lane: current, backOff: 0 }; // Pista llena: solo queda superponer.
  }

  private occupy(lane: number, distance: number): void {
    const center = this.cellOf(distance);
    for (let i = -this.gap + 1; i < this.gap; i++) {
      this.occupied[lane][modulo(center + i, this.cells)] = 1;
    }
  }

  private cellOf(distance: number): number {
    return modulo(Math.floor(distance), this.cells);
  }
}
