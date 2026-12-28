import { Component, computed, input } from '@angular/core';
import { LucideTrophy } from '@lucide/angular';

import { RacerState } from '../../../core/race-snapshot';
import { HUD } from './hud-config';

/** Tres primeros de la carrera terminada, según los puestos que envía el servidor. */
@Component({
  selector: 'app-podium',
  imports: [LucideTrophy],
  templateUrl: './podium.html',
  styleUrl: './podium.css',
})
export class Podium {
  readonly racers = input.required<readonly RacerState[]>();

  protected readonly places = computed(() =>
    this.racers()
      .filter((racer) => racer.position <= HUD.podiumSize)
      .sort((a, b) => a.position - b.position),
  );
}
