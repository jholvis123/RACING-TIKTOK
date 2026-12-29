import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';

import { GameKind } from '../../../../core/arcade-snapshot';
import { HUD } from '../hud-config';
import { CommandIcon } from './command-icon';
import { COMMAND_HELP } from './game-labels';

/** Enseña las órdenes por páginas: qué escribir en el chat y para qué sirve. */
@Component({
  selector: 'app-command-guide',
  imports: [CommandIcon],
  templateUrl: './command-guide.html',
  styleUrl: './command-guide.css',
})
export class CommandGuide {
  readonly game = input.required<GameKind>();

  protected readonly page = computed(() => {
    const all = COMMAND_HELP[this.game()];
    const start = this.turn() * HUD.commandsPerPage;
    // Da la vuelta: la última página también sale completa.
    return Array.from({ length: HUD.commandsPerPage }, (_, i) => all[(start + i) % all.length]);
  });

  private readonly turn = signal(0);

  constructor() {
    const timer = setInterval(() => this.turn.update((turn) => turn + 1), HUD.tipMs);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
