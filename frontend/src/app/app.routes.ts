import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    // Carga diferida: Three.js queda fuera del paquete inicial.
    path: '',
    loadComponent: () => import('./features/broadcast/broadcast').then((m) => m.Broadcast),
  },
  { path: '**', redirectTo: '' },
];
