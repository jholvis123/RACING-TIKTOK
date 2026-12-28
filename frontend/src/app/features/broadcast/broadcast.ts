import {
  afterNextRender,
  Component,
  computed,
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
  protected readonly message = computed(() => this.problem() ?? this.statusMessage());

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly source = inject(RaceStateSource);
  private readonly problem = signal<string | null>(null);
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
      this.problem.set('Este navegador no puede mostrar la carrera en 3D');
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
        this.problem.set('Conexión interrumpida');
      },
    });
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      renderer.dispose();
      this.renderer = null;
    });
  }

  private statusMessage(): string | null {
    const snapshot = this.snapshot();
    if (this.source.denied()) {
      return 'Sin acceso: revisa la clave del enlace';
    }
    if (!this.source.connected()) {
      return snapshot ? 'Recuperando la conexión' : 'Conectando con la carrera';
    }
    return snapshot?.racers.length ? null : 'Esperando a los primeros corredores';
  }

  private receive(renderer: RaceRenderer, snapshot: RaceSnapshot): void {
    renderer.push(snapshot);
    this.snapshot.set(snapshot);
  }
}
