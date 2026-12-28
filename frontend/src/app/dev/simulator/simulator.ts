import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  LucideCopy,
  LucideFlag,
  LucideGift,
  LucideHeart,
  LucideMessageCircle,
  LucidePlay,
  LucideRotateCcw,
  LucideUserPlus,
  LucideWifi,
  LucideWifiOff,
  LucideZap,
} from '@lucide/angular';

import { RaceStateSource } from '../../core/race-state-source';
import { SESSION_ID } from '../../core/session-id';
import { RaceNotices } from './race-notices';
import {
  EventOutcome,
  SimulatorAction,
  SimulatorApi,
  SimulatorCatalog,
  SimulatorReport,
} from './simulator-api';

const OUTCOMES: Record<EventOutcome, string> = {
  ACCEPTED: 'aceptados',
  DUPLICATE: 'duplicados ignorados',
  RACE_FULL: 'sin plaza',
  IGNORED: 'sin efecto',
};

/** SOLO DESARROLLO. Controles del simulador; las reglas las aplica el backend. */
@Component({
  selector: 'app-simulator',
  imports: [
    LucideCopy,
    LucideFlag,
    LucideGift,
    LucideHeart,
    LucideMessageCircle,
    LucidePlay,
    LucideRotateCcw,
    LucideUserPlus,
    LucideWifi,
    LucideWifiOff,
    LucideZap,
  ],
  providers: [SimulatorApi, RaceNotices],
  templateUrl: './simulator.html',
  styleUrl: './simulator.css',
})
export class Simulator {
  protected readonly sessionId = inject(SESSION_ID);
  protected readonly joinCounts = [1, 10, 50, 100];
  protected readonly catalog = signal<SimulatorCatalog>({ sessions: [], gifts: [] });
  protected readonly auto = signal(false);
  protected readonly result = signal('');
  protected readonly failed = signal(false);

  private readonly api = inject(SimulatorApi);
  private readonly source = inject(RaceStateSource);
  protected readonly connected = this.source.connected;
  protected readonly notices = inject(RaceNotices).recent;
  protected readonly snapshot = toSignal(this.source.snapshots$);
  protected readonly leaders = computed(() => this.snapshot()?.racers.slice(0, 5) ?? []);

  constructor() {
    this.api.catalog().subscribe({
      next: (catalog) => this.catalog.set(catalog),
      error: (error: Error) => this.show(error.message, true),
    });
  }

  protected run(action: SimulatorAction, count = 1, giftId?: string): void {
    this.api.send(this.sessionId, { action, count, giftId }).subscribe({
      next: (report) => {
        this.auto.set(report.auto);
        this.show(describe(report), false);
      },
      error: (error: Error) => this.show(error.message, true),
    });
  }

  protected openSession(id: string): void {
    globalThis.location.search = `?sesion=${encodeURIComponent(id)}`;
  }

  private show(message: string, failed: boolean): void {
    this.result.set(message);
    this.failed.set(failed);
  }
}

function describe({ sent, outcomes }: SimulatorReport): string {
  if (sent === 0) {
    return 'Hecho. No se envió ningún suceso.';
  }
  const parts = Object.entries(outcomes).map(
    ([outcome, count]) => `${count} ${OUTCOMES[outcome as EventOutcome]}`,
  );
  return `Sucesos enviados: ${sent} (${parts.join(', ')}).`;
}
