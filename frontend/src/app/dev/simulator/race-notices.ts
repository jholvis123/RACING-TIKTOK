import { DestroyRef, inject, Injectable, signal } from '@angular/core';

import { SESSION_ID } from '../../core/session-id';
import { HUB_CONNECTION_FACTORY } from '../../core/signalr-race-source';

interface Notice {
  readonly username?: string;
  readonly giftName?: string;
  readonly count?: number;
  readonly boostSeconds?: number;
  readonly raceName?: string;
  readonly participants?: number;
  readonly results?: readonly { readonly username: string }[];
  readonly leaders?: readonly { readonly username: string }[];
}

const DESCRIPTIONS: Record<string, (notice: Notice) => string> = {
  PlayerJoined: (n) => `entra ${n.username}`,
  PlayerBoosted: (n) =>
    `${n.username}, ${n.giftName} x${n.count}: ${n.boostSeconds} s de impulso pendiente`,
  RaceStarted: (n) => `${n.raceName}, ${n.participants} coches`,
  RaceFinished: (n) => `${n.raceName}, gana ${n.results?.[0]?.username ?? 'nadie'}`,
  LeaderboardUpdated: (n) => `lidera ${n.leaders?.[0]?.username}`,
};

const MAX_RECENT = 12;

/** Últimos avisos puntuales del servidor, el más reciente primero. */
@Injectable()
export class RaceNotices {
  private readonly items = signal<readonly { id: number; text: string }[]>([]);
  private count = 0;

  readonly recent = this.items.asReadonly();

  constructor() {
    const sessionId = inject(SESSION_ID);
    const connection = inject(HUB_CONNECTION_FACTORY)();
    for (const [name, describe] of Object.entries(DESCRIPTIONS)) {
      connection.on(name, (notice: Notice) => this.add(`${name}: ${describe(notice)}`));
    }
    const watch = () => connection.invoke('WatchEvents', sessionId);
    const report = (error: unknown) => this.add(`Sin avisos: ${String(error)}`);
    connection.onreconnected(() => void watch().catch(report));
    connection.start().then(watch).catch(report);
    inject(DestroyRef).onDestroy(() => void connection.stop().catch(report));
  }

  private add(text: string): void {
    this.items.update((items) => [{ id: ++this.count, text }, ...items].slice(0, MAX_RECENT));
  }
}
