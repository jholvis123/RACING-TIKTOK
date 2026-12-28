import { LiveEvent } from '../../../core/race-snapshot';

/** Convierte la lista de sucesos recientes, que se repite en cada snapshot, en anuncios únicos. */
export class GiftQueue {
  private seen: ReadonlySet<string> | null = null;
  private readonly pending: LiveEvent[] = [];

  constructor(private readonly capacity: number) {}

  ingest(events: readonly LiveEvent[]): void {
    const seen = this.seen;
    this.seen = new Set(events.map((event) => event.id));
    if (!seen) {
      return; // Al conectar no se anuncian regalos que ya pasaron.
    }
    this.pending.push(...events.filter((event) => event.type === 'GIFT' && !seen.has(event.id)));
    this.pending.splice(0, this.pending.length - this.capacity);
  }

  next(): LiveEvent | null {
    return this.pending.shift() ?? null;
  }
}
