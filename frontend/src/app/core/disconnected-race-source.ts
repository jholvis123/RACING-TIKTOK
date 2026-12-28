import { Injectable } from '@angular/core';
import { NEVER } from 'rxjs';

import { RaceStateSource } from './race-state-source';

/** Producción hasta que exista SignalR: no hay datos, y no se inventan. */
@Injectable()
export class DisconnectedRaceSource extends RaceStateSource {
  override readonly snapshots$ = NEVER;
}
