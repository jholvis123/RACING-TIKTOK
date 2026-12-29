import { Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { LucideShieldCheck, LucideSkull } from '@lucide/angular';

import { ArcadeSnapshot } from '../../../../core/arcade-snapshot';
import { Countdown } from '../countdown';
import { GiftBanner, GiftRewards } from '../gift-banner';
import { HUD } from '../hud-config';
import { Podium } from '../podium';
import { ArcadeAlert, ArcadeAlerts } from './arcade-alerts';
import { ArcadeHeader } from './arcade-header';
import { CommandGuide } from './command-guide';
import { FighterRanking } from './fighter-ranking';
import { KnockoutFeed } from './knockout-feed';

const REWARDS: Record<'ZOMBIES' | 'ARENA', GiftRewards> = {
  ZOMBIES: { NORMAL: 'Granada', BIG: 'Torreta y armas', LEGENDARY: 'Bombardeo y armas' },
  ARENA: { NORMAL: 'Golpe directo', BIG: 'Onda expansiva', LEGENDARY: 'Onda y suministros' },
};

/** Información superpuesta a zombis e isla. Solo muestra lo que contiene el estado. */
@Component({
  selector: 'app-arcade-hud',
  imports: [
    ArcadeHeader,
    CommandGuide,
    Countdown,
    FighterRanking,
    GiftBanner,
    KnockoutFeed,
    LucideShieldCheck,
    LucideSkull,
    Podium,
  ],
  templateUrl: './arcade-hud.html',
  styleUrl: './arcade-hud.css',
})
export class ArcadeHud {
  readonly snapshot = input.required<ArcadeSnapshot>();

  protected readonly alert = signal<ArcadeAlert | null>(null);
  protected readonly rewards = computed(() =>
    this.snapshot().game === 'ZOMBIES' ? REWARDS.ZOMBIES : REWARDS.ARENA,
  );
  protected readonly podiumTitle = computed(() =>
    this.snapshot().game === 'ZOMBIES' ? 'Mejores defensores' : 'Últimos en pie',
  );

  private readonly round = computed(() => this.snapshot().roundId);
  private readonly alerts = new ArcadeAlerts();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.round(); // Un aviso de la partida anterior no vale en la nueva.
      this.alert.set(null);
    });
    effect(() => {
      const news = this.alerts.observe(this.snapshot());
      if (news) {
        clearTimeout(this.timer);
        this.alert.set(news);
        this.timer = setTimeout(() => this.alert.set(null), HUD.alertMs);
      }
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }
}
