import { Component, computed, input } from '@angular/core';
import { LucideCrown, LucideZap } from '@lucide/angular';

import { RacerState } from '../../../core/race-snapshot';
import { toKilometersPerHour } from './format';
import { HUD } from './hud-config';

/** Primeros puestos. El orden es el que comunica el servidor en `position`. */
@Component({
  selector: 'app-leaderboard',
  imports: [LucideCrown, LucideZap],
  templateUrl: './leaderboard.html',
  styleUrl: './leaderboard.css',
})
export class Leaderboard {
  readonly racers = input.required<readonly RacerState[]>();

  protected readonly rows = computed(() =>
    this.racers()
      .filter((racer) => racer.position <= HUD.leaderboardSize)
      .map((racer) => ({
        id: racer.id,
        position: racer.position,
        username: racer.username,
        color: racer.color,
        boosting: racer.boosting,
        gold: racer.gold,
        speed: toKilometersPerHour(racer.speed),
      })),
  );
}
