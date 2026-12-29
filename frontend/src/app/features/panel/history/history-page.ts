import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';

import { GAMES, nameOf } from '../game-names';
import { PanelApi } from '../panel-api';
import { GameKind, RoundStanding, RoundSummary, Stats } from '../panel-models';
import { PanelState } from '../panel-state';

@Component({
  selector: 'app-history-page',
  imports: [DatePipe, MatButton, MatButtonToggle, MatButtonToggleGroup],
  templateUrl: './history-page.html',
})
export class HistoryPage {
  private readonly api = inject(PanelApi);
  private readonly state = inject(PanelState);

  protected readonly games = GAMES;
  protected readonly nameOf = nameOf;
  protected readonly filter = signal<GameKind | null>(null);
  protected readonly rounds = signal<readonly RoundSummary[] | null>(null);
  protected readonly stats = signal<Stats | null>(null);
  protected readonly opened = signal<string | null>(null);
  protected readonly standings = signal<readonly RoundStanding[]>([]);
  protected readonly hasStats = computed(() => !!this.stats()?.games.some((g) => g.rounds > 0));

  constructor() {
    this.load(null);
  }

  protected load(filter: GameKind | null): void {
    this.filter.set(filter);
    this.opened.set(null);
    this.api.rounds(filter).subscribe({
      next: (rounds) => this.rounds.set(rounds),
      error: (error: Error) => this.state.tellError(error.message),
    });
    this.api.stats().subscribe({
      next: (stats) => this.stats.set(stats),
      error: (error: Error) => this.state.tellError(error.message),
    });
  }

  protected open(round: RoundSummary): void {
    if (this.opened() === round.id) {
      this.opened.set(null);
      return;
    }
    this.standings.set([]);
    this.opened.set(round.id);
    this.api.round(round.id).subscribe({
      next: (standings) => {
        if (this.opened() === round.id) {
          this.standings.set(standings);
        }
      },
      error: (error: Error) => this.state.tellError(error.message),
    });
  }

  protected resultOf(round: RoundSummary): string {
    if (round.won !== null) {
      return round.won ? 'El equipo resistió' : 'Ganó la horda';
    }
    return round.winner ? `Ganó ${round.winner}` : 'Sin ganador';
  }
}
