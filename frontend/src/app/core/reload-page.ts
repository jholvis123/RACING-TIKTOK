import { InjectionToken } from '@angular/core';

export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => () => globalThis.location.reload(),
});
