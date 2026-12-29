import { Component, computed, input } from '@angular/core';
import {
  LucideEye,
  LucideHeart,
  LucideSkull,
  LucideTimer,
  LucideTreePalm,
  LucideUsers,
} from '@lucide/angular';

import { ArcadeSnapshot } from '../../../../core/arcade-snapshot';
import { formatClock } from '../format';
import { HUD } from '../hud-config';
import { GAME_NAMES, ROUND_LABELS } from './game-labels';

/** Juego, tiempo, público y lo que importa en cada uno: oleada y base, o quienes quedan en pie. */
@Component({
  selector: 'app-arcade-header',
  imports: [LucideEye, LucideHeart, LucideSkull, LucideTimer, LucideTreePalm, LucideUsers],
  templateUrl: './arcade-header.html',
  styleUrl: './arcade-header.css',
})
export class ArcadeHeader {
  readonly snapshot = input.required<ArcadeSnapshot>();

  protected readonly name = computed(() => GAME_NAMES[this.snapshot().game]);
  protected readonly status = computed(() => {
    const { status, zombies } = this.snapshot();
    return status === 'RUNNING' && zombies
      ? `Oleada ${zombies.wave} de ${zombies.waves}`
      : ROUND_LABELS[status];
  });
  protected readonly clock = computed(() => formatClock(this.snapshot().remainingSeconds));
  protected readonly urgent = computed(
    () =>
      this.snapshot().status === 'RUNNING' && this.snapshot().remainingSeconds <= HUD.lastSeconds,
  );
  protected readonly alive = computed(
    () => this.snapshot().fighters.filter(({ status }) => status === 'ALIVE').length,
  );
  protected readonly waves = computed(() => {
    const world = this.snapshot().zombies;
    return Array.from({ length: world?.waves ?? 0 }, (_, i) => i < (world?.wave ?? 0));
  });
}
