import { Component, computed, input } from '@angular/core';
import { LucideHeart, LucideZap } from '@lucide/angular';

import { Interaction } from '../../../core/race-snapshot';

/** Likes de todo el público hacia el turbo para todos. */
@Component({
  selector: 'app-crowd-meter',
  imports: [LucideHeart, LucideZap],
  templateUrl: './crowd-meter.html',
  styleUrl: './crowd-meter.css',
})
export class CrowdMeter {
  readonly interaction = input.required<Interaction>();

  protected readonly percent = computed(() => {
    const { likes, likeGoal } = this.interaction();
    return Math.min(100, (likes / likeGoal) * 100);
  });
}
