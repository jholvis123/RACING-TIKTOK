import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LucidePause } from '@lucide/angular';

import { ArcadeSnapshot } from '../../core/arcade-snapshot';
import { RaceSnapshot } from '../../core/race-snapshot';
import { RaceStateSource } from '../../core/race-state-source';
import { RELOAD_PAGE } from '../../core/reload-page';
import { GameRenderer } from '../../game/engine/game-renderer';
import { parseRenderOptions } from '../../game/engine/render-options';
import { ArcadeHud } from './hud/arcade/arcade-hud';
import { RaceHud } from './hud/race-hud';
import { Rehearsal } from './rehearsal/rehearsal';
import { LunaCorner } from './stage/luna-corner';
import { VotePanel } from './stage/vote-panel';

/** Margen para que el navegador recupere la tarjeta gráfica. */
export const RELOAD_DELAY_MS = 5000;

/** Pantalla que se transmite en el LIVE: solo dibuja el estado que recibe. */
@Component({
  selector: 'app-broadcast',
  imports: [ArcadeHud, LucidePause, LunaCorner, RaceHud, Rehearsal, VotePanel],
  templateUrl: './broadcast.html',
  styleUrl: './broadcast.css',
})
export class Broadcast {
  protected readonly snapshot = signal<RaceSnapshot | null>(null);
  protected readonly round = signal<ArcadeSnapshot | null>(null);
  /** `?ensayo=si`: medidas para preparar el LIVE. */
  protected readonly rehearsing =
    new URLSearchParams(globalThis.location.search).get('ensayo') === 'si';
  protected readonly output = () => this.renderer?.output ?? null;
  protected readonly message = computed(() => this.problem() ?? this.statusMessage());

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly source = inject(RaceStateSource);
  protected readonly stage = this.source.stage;
  protected readonly game = computed(() => this.stage()?.game ?? 'RACING');
  /** Si Luna no responde, su hueco se retira: un marco con un error se vería en el LIVE. */
  protected readonly luna = computed(() => {
    const stage = this.stage();
    return stage?.luna === 'CONNECTED' ? stage.lunaScreen : null;
  });
  /** El juego espera y Luna ocupa toda la pantalla, en su cuarto. */
  protected readonly inLunaRoom = computed(() => this.luna() !== null && !!this.stage()?.lunaRoom);
  private readonly problem = signal<string | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = inject(RELOAD_PAGE);
  private renderer: GameRenderer | null = null;

  constructor() {
    afterNextRender(() => this.startScene());
    // Dibujar un juego que no se ve le quitaría tarjeta gráfica al cuarto.
    effect(() => {
      const isHidden = this.inLunaRoom();
      if (isHidden) {
        this.renderer?.stop();
      } else {
        this.renderer?.start();
      }
    });
  }

  private startScene(): void {
    const canvas = this.canvas().nativeElement;
    let renderer: GameRenderer;
    try {
      renderer = new GameRenderer(canvas, parseRenderOptions(globalThis.location.search));
    } catch (error) {
      console.error('No se pudo iniciar la escena 3D', error);
      this.reloadSoon('Este navegador no puede mostrar el juego en 3D');
      return;
    }
    this.renderer = renderer;
    const recover = () => this.reloadSoon('Recuperando la imagen');
    canvas.addEventListener('webglcontextlost', recover);
    const observer = new ResizeObserver(() =>
      renderer.resize(canvas.clientWidth, canvas.clientHeight),
    );
    observer.observe(canvas);
    renderer.resize(canvas.clientWidth, canvas.clientHeight);
    if (!this.inLunaRoom()) {
      renderer.start();
    }

    this.source.arcade$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((round) => {
      if (round.game === this.game()) {
        renderer.showArcade(round);
        this.round.set(round);
      }
    });
    this.source.snapshots$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (snapshot) => this.receive(renderer, snapshot),
      error: (error: unknown) => {
        console.error('Se interrumpió la recepción del estado de carrera', error);
        this.problem.set('Conexión interrumpida');
      },
    });
    this.destroyRef.onDestroy(() => {
      canvas.removeEventListener('webglcontextlost', recover);
      observer.disconnect();
      renderer.dispose();
      this.renderer = null;
    });
  }

  /**
   * Un fallo de la tarjeta gráfica dejaría el LIVE en negro sin nadie delante. Recargar rehace la
   * escena entera, y el servidor devuelve el estado de la carrera.
   */
  private reloadSoon(reason: string): void {
    this.problem.set(reason);
    const timer = setTimeout(this.reload, RELOAD_DELAY_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  private statusMessage(): string | null {
    const isRace = this.game() === 'RACING';
    const players = isRace ? this.snapshot()?.racers : this.round()?.fighters;
    if (this.source.denied()) {
      return 'Sin acceso: revisa la clave del enlace';
    }
    if (!this.source.connected()) {
      return players ? 'Recuperando la conexión' : 'Conectando con el juego';
    }
    return players?.length ? null : 'Escribe JUGAR en el chat para entrar';
  }

  private receive(renderer: GameRenderer, snapshot: RaceSnapshot): void {
    if (this.game() === 'RACING') {
      renderer.showRace(snapshot);
      this.snapshot.set(snapshot);
    }
  }
}
