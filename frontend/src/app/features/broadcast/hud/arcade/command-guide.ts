import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { LucidePointer, LucideRose, LucideUserPlus } from '@lucide/angular';

import { ArcadeSnapshot } from '../../../../core/arcade-snapshot';
import { HUD } from '../hud-config';
import { CommandIcon } from './command-icon';
import { COMMAND_HELP, GESTURES } from './game-labels';

/** Cómo se participa: primero lo gratis y sin escribir; después, las órdenes por páginas. */
@Component({
  selector: 'app-command-guide',
  imports: [CommandIcon, LucidePointer, LucideRose, LucideUserPlus],
  templateUrl: './command-guide.html',
  styleUrl: './command-guide.css',
})
export class CommandGuide {
  readonly snapshot = input.required<ArcadeSnapshot>();

  protected readonly gestures = computed(
    () => GESTURES[this.snapshot().game === 'ZOMBIES' ? 'ZOMBIES' : 'ARENA'],
  );
  /** En la isla quien cae no vuelve: aún puede ayudar. */
  protected readonly hasFallen = computed(() => {
    const { arena, status, fighters } = this.snapshot();
    return arena !== null && status === 'RUNNING' && fighters.some((f) => f.status === 'OUT');
  });

  protected readonly page = computed(() => {
    const all = COMMAND_HELP[this.snapshot().game];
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
