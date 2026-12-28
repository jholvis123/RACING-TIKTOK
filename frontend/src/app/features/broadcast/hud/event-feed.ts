import { Component, computed, input } from '@angular/core';
import { LucideGift, LucideHeart, LucideMessageCircle, LucideUserPlus } from '@lucide/angular';

import { LiveEvent, LiveEventType } from '../../../core/race-snapshot';
import { HUD } from './hud-config';

const DESCRIPTIONS: Record<LiveEventType, string> = {
  JOIN: 'entra en la carrera',
  FOLLOW: 'te sigue',
  GIFT: 'envía',
  COMMENT: 'comenta',
};

/** Últimos sucesos del LIVE, con el más reciente arriba. */
@Component({
  selector: 'app-event-feed',
  imports: [LucideGift, LucideHeart, LucideMessageCircle, LucideUserPlus],
  templateUrl: './event-feed.html',
  styleUrl: './event-feed.css',
})
export class EventFeed {
  readonly events = input.required<readonly LiveEvent[]>();

  protected readonly items = computed(() =>
    this.events()
      .slice(-HUD.feedSize)
      .reverse()
      .map((event) => ({
        id: event.id,
        type: event.type,
        username: event.username,
        text: event.gift
          ? `${DESCRIPTIONS.GIFT} ${event.gift.name} x${event.gift.count}`
          : DESCRIPTIONS[event.type],
      })),
  );
}
