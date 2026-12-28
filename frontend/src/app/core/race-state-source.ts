import { Signal } from '@angular/core';
import { Observable } from 'rxjs';

import { RaceSnapshot } from './race-snapshot';

/** Origen del estado de carrera, independiente del transporte. */
export abstract class RaceStateSource {
  /** La conexión vive mientras haya suscriptores. */
  abstract readonly snapshots$: Observable<RaceSnapshot>;
  abstract readonly connected: Signal<boolean>;

  /** El servidor rechazó la clave de acceso. */
  abstract readonly denied: Signal<boolean>;
}
