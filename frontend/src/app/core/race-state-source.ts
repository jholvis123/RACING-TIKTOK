import { Observable } from 'rxjs';

import { RaceSnapshot } from './race-snapshot';

/** Origen del estado de carrera. SignalR implementará esta misma clase en la Fase 6. */
export abstract class RaceStateSource {
  /** La conexión vive mientras haya suscriptores. */
  abstract readonly snapshots$: Observable<RaceSnapshot>;
}
