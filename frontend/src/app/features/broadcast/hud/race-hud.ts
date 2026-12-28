import { Component, input } from '@angular/core';

import { RaceSnapshot } from '../../../core/race-snapshot';
import { CrowdMeter } from './crowd-meter';
import { Countdown } from './countdown';
import { EventFeed } from './event-feed';
import { GiftBanner } from './gift-banner';
import { HowToPlay } from './how-to-play';
import { Leaderboard } from './leaderboard';
import { Podium } from './podium';
import { RaceHeader } from './race-header';

/** Información superpuesta a la escena. Solo muestra lo que contiene el snapshot. */
@Component({
  selector: 'app-race-hud',
  imports: [
    Countdown,
    CrowdMeter,
    EventFeed,
    GiftBanner,
    HowToPlay,
    Leaderboard,
    Podium,
    RaceHeader,
  ],
  templateUrl: './race-hud.html',
  styleUrl: './race-hud.css',
})
export class RaceHud {
  readonly snapshot = input.required<RaceSnapshot>();
}
