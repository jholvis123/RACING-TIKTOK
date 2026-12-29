import { Signal } from '@angular/core';
import { Observable } from 'rxjs';

import { ArcadeSnapshot, StageState } from './arcade-snapshot';
import { RaceSnapshot } from './race-snapshot';

/** Origen del estado de los juegos, independiente del transporte. */
export abstract class RaceStateSource {
  /** La conexión vive mientras haya suscriptores. */
  abstract readonly snapshots$: Observable<RaceSnapshot>;
  /** Zombis e isla. Comparte la conexión con las carreras. */
  abstract readonly arcade$: Observable<ArcadeSnapshot>;
  /** Qué juego se emite; `null` hasta conectar. */
  abstract readonly stage: Signal<StageState | null>;
  abstract readonly connected: Signal<boolean>;

  /** El servidor rechazó la clave de acceso. */
  abstract readonly denied: Signal<boolean>;
}
