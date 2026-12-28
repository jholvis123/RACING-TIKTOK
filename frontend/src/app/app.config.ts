import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { RaceStateSource } from './core/race-state-source';
import { SignalRRaceSource } from './core/signalr-race-source';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: RaceStateSource, useClass: SignalRRaceSource },
  ],
};
