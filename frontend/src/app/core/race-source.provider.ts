import { Provider } from '@angular/core';

import { DisconnectedRaceSource } from './disconnected-race-source';
import { RaceStateSource } from './race-state-source';

/** En desarrollo, angular.json sustituye este archivo por `dev/race-source.provider.dev.ts`. */
export function provideRaceSource(): Provider {
  return { provide: RaceStateSource, useClass: DisconnectedRaceSource };
}
