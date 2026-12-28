import { Provider } from '@angular/core';

import { RaceStateSource } from '../core/race-state-source';
import { DevRaceSource } from './dev-race-source';

export function provideRaceSource(): Provider {
  return { provide: RaceStateSource, useClass: DevRaceSource };
}
