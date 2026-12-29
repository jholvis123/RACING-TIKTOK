import { Component, computed, input } from '@angular/core';
import { LucideFlag, LucideSkull, LucideTreePalm } from '@lucide/angular';

import { VoteState } from '../../../core/arcade-snapshot';
import { GAME_NAMES } from '../hud/arcade/game-labels';

/** El público elige el siguiente juego escribiendo su número. */
@Component({
  selector: 'app-vote-panel',
  imports: [LucideFlag, LucideSkull, LucideTreePalm],
  templateUrl: './vote-panel.html',
  styleUrl: './vote-panel.css',
})
export class VotePanel {
  readonly vote = input.required<VoteState>();

  protected readonly seconds = computed(() => Math.ceil(this.vote().remainingSeconds));
  protected readonly options = computed(() => {
    const total = this.vote().options.reduce((sum, { votes }) => sum + votes, 0);
    return this.vote().options.map((option) => ({
      ...option,
      name: GAME_NAMES[option.game],
      share: total === 0 ? 0 : Math.round((option.votes / total) * 100),
    }));
  });
}
