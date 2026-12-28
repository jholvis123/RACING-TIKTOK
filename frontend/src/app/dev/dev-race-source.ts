import { Injectable } from '@angular/core';
import { Observable, interval, map, defer } from 'rxjs';

import { RaceSnapshot } from '../core/race-snapshot';
import { RaceStateSource } from '../core/race-state-source';
import { createCircuit } from '../game/track/circuit';
import { DevRace } from './dev-race';

const TICK_MS = 100;

/**
 * SOLO DESARROLLO. Emite una carrera de demostración al ritmo previsto para SignalR.
 * Parámetros de URL: `?players=12` y `?skip=60` (segundos ya transcurridos).
 */
@Injectable()
export class DevRaceSource extends RaceStateSource {
  override readonly snapshots$: Observable<RaceSnapshot> = defer(() => {
    const params = new URLSearchParams(globalThis.location.search);
    const race = new DevRace(createCircuit(), readNumber(params, 'players', 12, 200));
    race.advance(readNumber(params, 'skip', 0, 190));
    let last = performance.now();
    return interval(TICK_MS).pipe(
      map(() => {
        const now = performance.now();
        race.advance((now - last) / 1000);
        last = now;
        return race.snapshot();
      }),
    );
  });
}

function readNumber(params: URLSearchParams, name: string, fallback: number, max: number): number {
  const raw = params.get(name);
  const value = raw === null ? NaN : Number(raw);
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;
}
