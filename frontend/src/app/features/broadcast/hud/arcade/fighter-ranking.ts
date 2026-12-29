import { Component, computed, input } from '@angular/core';
import { LucideBot, LucideGift, LucideHeartPulse, LucideSwords } from '@lucide/angular';

import { FighterState, GameKind } from '../../../../core/arcade-snapshot';
import { HUD } from '../hud-config';

/** Primeros puestos con su vida. El orden es el del servidor. */
@Component({
  selector: 'app-fighter-ranking',
  imports: [LucideBot, LucideGift, LucideHeartPulse, LucideSwords],
  templateUrl: './fighter-ranking.html',
  styleUrl: './fighter-ranking.css',
})
export class FighterRanking {
  readonly game = input.required<GameKind>();
  readonly fighters = input.required<readonly FighterState[]>();

  protected readonly rows = computed(() =>
    this.fighters()
      .filter(({ position }) => position <= HUD.fighterRows)
      .map((fighter) => ({
        ...fighter,
        // En la isla cuentan los rivales eliminados; en el pueblo, los puntos.
        value: this.game() === 'ARENA' ? (fighter.kills ?? 0) : fighter.score,
      })),
  );
}
