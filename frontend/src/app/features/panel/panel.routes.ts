import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Routes } from '@angular/router';

import { Panel } from './panel';
import { PanelApi, withAdminKey } from './panel-api';
import { PanelState } from './panel-state';

export const panelRoutes: Routes = [
  {
    path: '',
    component: Panel,
    providers: [provideHttpClient(withInterceptors([withAdminKey])), PanelApi, PanelState],
    children: [
      {
        path: '',
        loadComponent: () => import('./control/control-page').then((m) => m.ControlPage),
      },
      {
        path: 'ajustes',
        loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
      },
      {
        path: 'historial',
        loadComponent: () => import('./history/history-page').then((m) => m.HistoryPage),
      },
      {
        path: 'simulador',
        loadComponent: () => import('./simulator/simulator-page').then((m) => m.SimulatorPage),
      },
      {
        path: 'registro',
        loadComponent: () => import('./logs/logs-page').then((m) => m.LogsPage),
      },
    ],
  },
];
