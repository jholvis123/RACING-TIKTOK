import { InjectionToken } from '@angular/core';

const STORAGE_KEY = 'racing.clave';

/**
 * Clave para ver la carrera: `#clave=...` en el enlace de la pantalla. Va en el fragmento porque
 * el navegador no lo envía al pedir la página, y así no queda en los registros del servidor web.
 */
export const ACCESS_KEY = new InjectionToken<string>('ACCESS_KEY', {
  providedIn: 'root',
  factory: readAccessKey,
});

/**
 * Retira la clave de la barra de direcciones, que podría verse en el LIVE. La guarda solo para esta
 * pestaña, de modo que recargar la página no la pierde.
 */
export function readAccessKey(): string {
  const { hash, pathname, search } = globalThis.location;
  const sent = new URLSearchParams(hash.slice(1)).get('clave');
  if (sent === null) {
    return sessionStorage.getItem(STORAGE_KEY) ?? '';
  }
  sessionStorage.setItem(STORAGE_KEY, sent);
  history.replaceState(history.state, '', pathname + search);
  return sent;
}
