import { InjectionToken } from '@angular/core';

/**
 * Clave para ver la carrera: `#clave=...` en el enlace de la pantalla. Va en el fragmento porque
 * el navegador no lo envía al pedir la página, y así no queda en los registros del servidor web.
 */
export const ACCESS_KEY = new InjectionToken<string>('ACCESS_KEY', {
  providedIn: 'root',
  factory: () => new URLSearchParams(globalThis.location.hash.slice(1)).get('clave') ?? '',
});
