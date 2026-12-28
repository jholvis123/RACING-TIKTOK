/** Tope del paso: tras una pausa de la pestaña, la escena no da un salto enorme. */
const MAX_DELTA_SECONDS = 0.1;

export class GameLoop {
  private handle: number | null = null;
  private last = 0;

  constructor(private readonly tick: (deltaSeconds: number, nowMs: number) => void) {}

  start(): void {
    if (this.handle !== null) {
      return;
    }
    this.last = performance.now();
    this.schedule();
  }

  stop(): void {
    if (this.handle !== null) {
      cancelAnimationFrame(this.handle);
      this.handle = null;
    }
  }

  private schedule(): void {
    this.handle = requestAnimationFrame(() => {
      const now = performance.now();
      const delta = Math.min(MAX_DELTA_SECONDS, (now - this.last) / 1000);
      this.last = now;
      this.schedule();
      this.tick(delta, now);
    });
  }
}
