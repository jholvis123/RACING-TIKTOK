import { Component, computed, input } from '@angular/core';
import { LucideCrown, LucideTrophy } from '@lucide/angular';

import { RacerState, Supporter } from '../../../core/race-snapshot';
import { HUD } from './hud-config';

/** Tres primeros de la carrera terminada, según los puestos que envía el servidor. */
@Component({
  selector: 'app-podium',
  imports: [LucideCrown, LucideTrophy],
  templateUrl: './podium.html',
  styleUrl: './podium.css',
})
export class Podium {
  readonly racers = input.required<readonly RacerState[]>();
  readonly supporters = input<readonly Supporter[]>([]);

  protected readonly places = computed(() =>
    this.racers()
      .filter((racer) => racer.position <= HUD.podiumSize)
      .sort((a, b) => a.position - b.position),
  );
}
