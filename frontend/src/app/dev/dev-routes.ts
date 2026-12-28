import { provideHttpClient } from '@angular/common/http';
import { Routes } from '@angular/router';

/** SOLO DESARROLLO. Panel que envía sucesos ficticios al backend. */
export const devRoutes: Routes = [
  {
    path: 'simulador',
    providers: [provideHttpClient()],
    loadComponent: () => import('./simulator/simulator').then((m) => m.Simulator),
  },
];
