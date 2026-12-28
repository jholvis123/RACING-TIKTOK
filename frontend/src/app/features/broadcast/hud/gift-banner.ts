import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { LucideGift, LucideZap } from '@lucide/angular';

import { LiveEvent } from '../../../core/race-snapshot';
import { GiftQueue } from './gift-queue';
import { HUD } from './hud-config';

/** Anuncia los regalos de uno en uno. */
@Component({
  selector: 'app-gift-banner',
  imports: [LucideGift, LucideZap],
  templateUrl: './gift-banner.html',
  styleUrl: './gift-banner.css',
})
export class GiftBanner {
  readonly events = input.required<readonly LiveEvent[]>();

  protected readonly current = signal<LiveEvent | null>(null);

  private readonly queue = new GiftQueue(HUD.maxQueuedGifts);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      this.queue.ingest(this.events());
      if (this.timer === null) {
        this.showNext();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.timer !== null) {
        clearTimeout(this.timer);
      }
    });
  }

  private showNext(): void {
    const gift = this.queue.next();
    this.current.set(gift);
    this.timer = gift ? setTimeout(() => this.hide(), HUD.giftBannerMs) : null;
  }

  private hide(): void {
    this.current.set(null);
    this.timer = setTimeout(() => this.showNext(), HUD.giftGapMs);
  }
}
