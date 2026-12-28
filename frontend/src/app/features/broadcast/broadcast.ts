import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { RaceSnapshot } from '../../core/race-snapshot';
import { RaceStateSource } from '../../core/race-state-source';
import { RaceRenderer } from '../../game/engine/race-renderer';
import { parseRenderOptions } from '../../game/engine/render-options';
import { RaceHud } from './hud/race-hud';

/** Pantalla que se transmite en el LIVE: solo dibuja el estado que recibe. */
@Component({
  selector: 'app-broadcast',
  imports: [RaceHud],
  templateUrl: './broadcast.html',
  styleUrl: './broadcast.css',
})
export class Broadcast {
  protected readonly snapshot = signal<RaceSnapshot | null>(null);
  protected readonly message = signal<string | null>('Esperando la próxima carrera');

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly source = inject(RaceStateSource);
  private readonly destroyRef = inject(DestroyRef);
  private renderer: RaceRenderer | null = null;

  constructor() {
    afterNextRender(() => this.startScene());
  }

  private startScene(): void {
    const canvas = this.canvas().nativeElement;
    let renderer: RaceRenderer;
    try {
      renderer = new RaceRenderer(canvas, parseRenderOptions(globalThis.location.search));
    } catch (error) {
      console.error('No se pudo iniciar la escena 3D', error);
      this.message.set('Este navegador no puede mostrar la carrera en 3D');
      return;
    }
    this.renderer = renderer;
    const observer = new ResizeObserver(() =>
      renderer.resize(canvas.clientWidth, canvas.clientHeight),
    );
    observer.observe(canvas);
    renderer.resize(canvas.clientWidth, canvas.clientHeight);
    renderer.start();

    this.source.snapshots$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (snapshot) => this.receive(renderer, snapshot),
      error: (error: unknown) => {
        console.error('Se interrumpió la recepción del estado de carrera', error);
        this.message.set('Conexión interrumpida');
      },
    });
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      renderer.dispose();
      this.renderer = null;
    });
  }

  private receive(renderer: RaceRenderer, snapshot: RaceSnapshot): void {
    renderer.push(snapshot);
    this.snapshot.set(snapshot);
    this.message.set(snapshot.racers.length === 0 ? 'Esperando la próxima carrera' : null);
  }
}
