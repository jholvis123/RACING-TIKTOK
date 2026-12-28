import { Component, computed, input } from '@angular/core';
import { LucideFlag, LucideTimer, LucideUsers } from '@lucide/angular';

import { RaceStatus } from '../../../core/race-snapshot';
import { formatClock } from './format';
import { HUD } from './hud-config';

const STATUS_LABELS: Record<RaceStatus, string> = {
  WAITING: 'En espera',
  COUNTDOWN: 'Salida en',
  RUNNING: 'En carrera',
  FINISHED: 'Próxima carrera',
  CANCELLED: 'Cancelada',
};

@Component({
  selector: 'app-race-header',
  imports: [LucideFlag, LucideTimer, LucideUsers],
  templateUrl: './race-header.html',
  styleUrl: './race-header.css',
})
export class RaceHeader {
  readonly raceName = input.required<string>();
  readonly status = input.required<RaceStatus>();
  readonly remainingSeconds = input.required<number>();
  readonly playerCount = input.required<number>();

  protected readonly statusLabel = computed(() => STATUS_LABELS[this.status()]);
  protected readonly clock = computed(() => formatClock(this.remainingSeconds()));
  protected readonly urgent = computed(
    () => this.status() === 'RUNNING' && this.remainingSeconds() <= HUD.lastSeconds,
  );
}
