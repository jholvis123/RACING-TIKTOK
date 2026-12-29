import { Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { LucideCrown, LucideGift, LucideVideo, LucideZap } from '@lucide/angular';

import { LiveEvent } from '../../../core/race-snapshot';
import { GiftQueue } from './gift-queue';
import { HUD } from './hud-config';

/** Lo que consigue quien envía un regalo grande. */
export type GiftRewards = Readonly<Record<'BIG' | 'LEGENDARY', string> & { NORMAL?: string }>;

/** Anuncia los regalos de uno en uno. */
@Component({
  selector: 'app-gift-banner',
  imports: [LucideCrown, LucideGift, LucideVideo, LucideZap],
  templateUrl: './gift-banner.html',
  styleUrl: './gift-banner.css',
})
export class GiftBanner {
  readonly events = input.required<readonly LiveEvent[]>();

  readonly rewards = input<GiftRewards>({
    BIG: 'La cámara te sigue',
    LEGENDARY: 'Coche dorado',
  });

  protected readonly current = signal<LiveEvent | null>(null);
  protected readonly tier = computed(() => this.current()?.gift?.tier ?? 'NORMAL');
  protected readonly durationMs = computed(() => HUD.giftBannerMs[this.tier()]);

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
    this.timer = gift ? setTimeout(() => this.hide(), this.durationMs()) : null;
  }

  private hide(): void {
    this.current.set(null);
    this.timer = setTimeout(() => this.showNext(), HUD.giftGapMs);
  }
}
