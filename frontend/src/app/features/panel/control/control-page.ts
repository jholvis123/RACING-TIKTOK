import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import {
  LucideFlag,
  LucideListChecks,
  LucidePackageOpen,
  LucidePause,
  LucidePlay,
  LucideRotateCcw,
  LucideTriangleAlert,
  LucideHouse,
} from '@lucide/angular';
import { catchError, EMPTY, exhaustMap, timer } from 'rxjs';

import { GAMES, nameOf } from '../game-names';
import { PanelApi } from '../panel-api';
import { GameKind, Order, Player } from '../panel-models';
import { PanelState } from '../panel-state';

const PLAYERS_MS = 2000;

const STATUS: Record<string, string> = {
  WAITING: 'Esperando participantes',
  COUNTDOWN: 'Cuenta atrás',
  RUNNING: 'En juego',
  FINISHED: 'Resultados',
};

const ORDER_DONE: Record<Order, string> = {
  start: 'Partida en marcha',
  pause: 'Juego en pausa',
  resume: 'Seguimos',
  finish: 'Partida terminada',
  restart: 'Partida reiniciada',
  vote: 'Votación abierta',
  luna: 'Luna está en su cuarto',
};

const PLAYER_STATUS: Record<string, string> = {
  ALIVE: 'En pie',
  DOWN: 'Caído',
  OUT: 'Eliminado',
  READY: 'En la salida',
  RACING: 'En carrera',
  FINISHED: 'En meta',
  DISCONNECTED: 'Ausente',
};

@Component({
  selector: 'app-control-page',
  imports: [
    LucideFlag,
    LucideListChecks,
    LucidePackageOpen,
    LucidePause,
    LucidePlay,
    LucideRotateCcw,
    LucideTriangleAlert,
    LucideHouse,
    MatButton,
    MatFormField,
    MatLabel,
    MatOption,
    MatSelect,
    MatSlideToggle,
  ],
  templateUrl: './control-page.html',
})
export class ControlPage {
  private readonly api = inject(PanelApi);
  protected readonly state = inject(PanelState);
  protected readonly games = GAMES;

  protected readonly players = toSignal(
    timer(0, PLAYERS_MS).pipe(
      exhaustMap(() => this.api.players().pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(),
    ),
    { initialValue: [] as readonly Player[] },
  );

  protected readonly view = computed(() => {
    const session = this.state.session()!;
    return {
      ...session,
      game: session.stage.game,
      gameName: nameOf(session.stage.game),
      paused: session.stage.paused,
      isRunning: session.status === 'RUNNING',
      isArcade: session.stage.game !== 'RACING',
      statusName: session.stage.paused ? 'En pausa' : STATUS[session.status],
      clock: clock(session.remainingSeconds),
    };
  });

  protected readonly figures = computed(() => {
    const server = this.state.server();
    if (!server) {
      return [];
    }
    const { live } = server;
    return [
      { name: 'Sucesos por segundo', value: live.eventsPerSecond.toLocaleString('es') },
      { name: 'Sucesos recibidos', value: live.received.toLocaleString('es') },
      { name: 'Repetidos ignorados', value: live.duplicates.toLocaleString('es') },
      { name: 'Paso del motor', value: `${live.stepMs.toLocaleString('es')} ms` },
      { name: 'Memoria', value: `${server.memoryMb.toLocaleString('es')} MB` },
      { name: 'Encendido', value: clock(server.uptimeSeconds) },
    ];
  });

  protected order(order: Order): void {
    this.state.run(this.api.order(order), ORDER_DONE[order]);
  }

  protected select(game: GameKind): void {
    if (game !== this.view().game || this.view().stage.lunaRoom) {
      this.state.run(this.api.select(game), `Ahora se juega ${nameOf(game)}`);
    }
  }

  protected trigger(event: 'SUPPLIES' | 'DANGER'): void {
    this.state.run(
      this.api.trigger(event),
      event === 'SUPPLIES' ? 'Suministros en camino' : 'Peligro en camino',
    );
  }

  protected setOptions(change: { lunaEvents?: boolean; circuit?: string | null }): void {
    const { lunaEvents, circuit } = this.view();
    this.state.run(this.api.setOptions({ lunaEvents, circuit, ...change }), 'Guardado');
  }

  protected statusOf(player: Player): string {
    return PLAYER_STATUS[player.status] ?? player.status;
  }
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const parts = [Math.floor(whole / 60) % 60, whole % 60].map((n) => `${n}`.padStart(2, '0'));
  const hours = Math.floor(whole / 3600);
  return [...(hours ? [hours] : []), ...parts].join(':');
}
