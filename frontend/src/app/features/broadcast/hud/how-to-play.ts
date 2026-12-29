import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import {
  LucideCrown,
  LucideFlame,
  LucideGift,
  LucideHeart,
  LucideMessageCircle,
  LucideVideo,
} from '@lucide/angular';

import { Interaction } from '../../../core/race-snapshot';
import { COMMAND_HELP } from './arcade/game-labels';
import { HUD } from './hud-config';

/** Explica cómo participar, un consejo cada vez. Las cifras son las del servidor. */
@Component({
  selector: 'app-how-to-play',
  imports: [LucideCrown, LucideFlame, LucideGift, LucideHeart, LucideMessageCircle, LucideVideo],
  templateUrl: './how-to-play.html',
  styleUrl: './how-to-play.css',
})
export class HowToPlay {
  readonly interaction = input.required<Interaction>();

  protected readonly tip = computed(() => {
    const { finalSprint, guide } = this.interaction();
    if (finalSprint) {
      return {
        icon: 'sprint',
        title: 'Recta final',
        text: `Regalos y likes: turbo x${guide.finalSprintFactor}`,
      };
    }
    const tap = { icon: 'like', title: '¡Tap, tap!', text: 'cada like acelera tu coche' };
    const tips = [
      tap,
      { icon: 'comment', title: 'Comenta', text: 'y tu coche sale a correr' },
      ...COMMAND_HELP.RACING.map(({ word, text }) => ({ icon: 'comment', title: word, text })),
      { icon: 'like', title: `${guide.likesPerBoost} likes`, text: 'turbo para tu coche' },
      { icon: 'gift', title: 'Un regalo', text: 'lanza tu coche a tope' },
      tap,
      {
        icon: 'camera',
        title: `${guide.bigGiftDiamonds} monedas`,
        text: 'la cámara sigue tu coche',
      },
      {
        icon: 'crown',
        title: `${guide.legendaryGiftDiamonds} monedas`,
        text: 'tu coche, dorado',
      },
    ];
    return tips[this.turn() % tips.length];
  });

  private readonly turn = signal(0);

  constructor() {
    const timer = setInterval(() => this.turn.update((turn) => turn + 1), HUD.tipMs);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
