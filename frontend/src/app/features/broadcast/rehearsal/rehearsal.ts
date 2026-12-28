import { Component, DestroyRef, inject, input, signal } from '@angular/core';

const SAMPLE_MS = 1000;

interface Sample {
  readonly fps: number;
  readonly lowest: number;
  readonly resolution: string;
}

/**
 * Medidas para preparar el LIVE: fluidez, resolución real y franjas que tapa TikTok. Se ven dentro
 * de la propia pantalla porque una fuente de LIVE Studio no permite abrir la consola.
 */
@Component({
  selector: 'app-rehearsal',
  templateUrl: './rehearsal.html',
  styleUrl: './rehearsal.css',
})
export class Rehearsal {
  readonly canvas = input.required<HTMLCanvasElement>();
  protected readonly sample = signal<Sample | null>(null);

  constructor() {
    let frames = 0;
    let samples = 0;
    let lowest = Infinity;
    let since = performance.now();
    let handle = requestAnimationFrame(function count(this: void) {
      frames++;
      handle = requestAnimationFrame(count);
    });
    const timer = setInterval(() => {
      const now = performance.now();
      const fps = Math.round((frames * 1000) / (now - since));
      // El primer segundo incluye la carga de la escena.
      if (samples++ > 0) {
        lowest = Math.min(lowest, fps);
        const { width, height } = this.canvas();
        this.sample.set({ fps, lowest, resolution: `${width}×${height}` });
      }
      frames = 0;
      since = now;
    }, SAMPLE_MS);
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(handle);
      clearInterval(timer);
    });
  }
}
