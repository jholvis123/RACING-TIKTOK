import { GiftTier, LiveEvent } from '../../../core/race-snapshot';

const TIER_RANK: Record<GiftTier, number> = { NORMAL: 0, BIG: 1, LEGENDARY: 2 };

/**
 * Convierte la lista de sucesos recientes, que se repite en cada snapshot, en anuncios únicos.
 * Una racha es un único suceso cuyo total crece: actualiza su anuncio si aún está en espera.
 */
export class GiftQueue {
  private seen: ReadonlyMap<string, number> | null = null;
  private readonly pending: LiveEvent[] = [];

  constructor(private readonly capacity: number) {}

  ingest(events: readonly LiveEvent[]): void {
    const seen = this.seen;
    this.seen = new Map(events.map((event) => [event.id, event.gift?.count ?? 0]));
    if (!seen) {
      return; // Al conectar no se anuncian regalos que ya pasaron.
    }
    for (const event of events) {
      if (event.gift && event.gift.count > (seen.get(event.id) ?? 0)) {
        const waiting = this.pending.findIndex((other) => other.id === event.id);
        this.pending.splice(waiting < 0 ? this.pending.length : waiting, 1, event);
      }
    }
    while (this.pending.length > this.capacity) {
      this.pending.splice(this.indexOfTier(Math.min), 1);
    }
  }

  /** Primero los regalos de mayor categoría; a igualdad, por orden de llegada. */
  next(): LiveEvent | null {
    return this.pending.splice(this.indexOfTier(Math.max), 1)[0] ?? null;
  }

  private indexOfTier(pick: (...ranks: number[]) => number): number {
    const ranks = this.pending.map((event) => TIER_RANK[event.gift?.tier ?? 'NORMAL']);
    return Math.max(0, ranks.indexOf(pick(...ranks)));
  }
}
