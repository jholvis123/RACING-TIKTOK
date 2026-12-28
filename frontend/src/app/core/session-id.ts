import { InjectionToken } from '@angular/core';

/** Sesión que se muestra: `?sesion=principal`. El servidor decide cuáles existen. */
export const SESSION_ID = new InjectionToken<string>('SESSION_ID', {
  providedIn: 'root',
  factory: () => new URLSearchParams(globalThis.location.search).get('sesion') ?? 'principal',
});
