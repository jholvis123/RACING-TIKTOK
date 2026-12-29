import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'racing.admin';

/** Clave de administración: `#clave=...` o escrita en el panel. Dura lo que dure la pestaña. */
@Injectable({ providedIn: 'root' })
export class AdminKey {
  private readonly stored = signal(this.read());
  readonly value = this.stored.asReadonly();

  set(key: string): void {
    sessionStorage.setItem(STORAGE_KEY, key);
    this.stored.set(key);
  }

  forget(): void {
    sessionStorage.removeItem(STORAGE_KEY);
    this.stored.set('');
  }

  private read(): string {
    const { hash, pathname, search } = globalThis.location;
    const sent = new URLSearchParams(hash.slice(1)).get('clave');
    if (sent === null) {
      return sessionStorage.getItem(STORAGE_KEY) ?? '';
    }
    // Fuera de la barra de direcciones: podría verse al compartir la pantalla.
    history.replaceState(history.state, '', pathname + search);
    sessionStorage.setItem(STORAGE_KEY, sent);
    return sent;
  }
}
