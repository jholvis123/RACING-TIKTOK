import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, EMPTY, exhaustMap, forkJoin, Observable, Subject, merge, timer } from 'rxjs';

import { AdminKey } from './admin-key';
import { PanelApi, PanelError } from './panel-api';
import { PanelInfo, ServerState, SessionState } from './panel-models';

const POLL_MS = 1000;

/** Sin señal en este tiempo, el Bridge está parado o fuera del LIVE. */
const BRIDGE_SILENCE_SECONDS = 30;

export type Health = 'good' | 'warn' | 'off';

/** Lo que comparten todas las pestañas: el estado al día y el resultado de cada orden. */
@Injectable()
export class PanelState {
  private readonly api = inject(PanelApi);
  private readonly key = inject(AdminKey);
  private readonly notices = inject(MatSnackBar);
  private readonly refresh = new Subject<void>();

  readonly info = signal<PanelInfo | null>(null);
  readonly session = signal<SessionState | null>(null);
  readonly server = signal<ServerState | null>(null);
  /** Fallo que impide mostrar datos al día. */
  readonly problem = signal('');

  readonly bridge = computed<{ health: Health; text: string }>(() => {
    const seconds = this.server()?.live.bridgeSeconds ?? null;
    if (seconds === null) {
      return { health: 'off', text: 'TikTok sin conectar' };
    }
    return seconds <= BRIDGE_SILENCE_SECONDS
      ? { health: 'good', text: 'TikTok conectado' }
      : { health: 'warn', text: 'TikTok sin señal' };
  });

  readonly luna = computed<{ health: Health; text: string }>(() => {
    switch (this.session()?.stage.luna) {
      case 'CONNECTED':
        return { health: 'good', text: 'Luna narra' };
      case 'UNREACHABLE':
        return { health: 'warn', text: 'Luna no responde' };
      default:
        return { health: 'off', text: 'Luna sin configurar' };
    }
  });

  constructor() {
    merge(timer(0, POLL_MS), this.refresh)
      .pipe(
        exhaustMap(() =>
          this.key.value() && !document.hidden
            ? forkJoin({
                info: this.api.info(),
                session: this.api.state(),
                server: this.api.server(),
              }).pipe(catchError((error: PanelError) => this.failed(error)))
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ info, session, server }) => {
        this.info.set(info);
        this.session.set(session);
        this.server.set(server);
        this.problem.set('');
      });
  }

  /** Envía una orden, avisa de cómo fue y actualiza el estado sin esperar al siguiente turno. */
  run<T>(action: Observable<T>, done: string | ((result: T) => string)): void {
    action.subscribe({
      next: (result) => {
        this.tell(typeof done === 'string' ? done : done(result));
        this.refresh.next();
      },
      error: (error: PanelError) => this.tellError(error.message),
    });
  }

  tell(text: string): void {
    this.notices.open(text, undefined, { duration: 2500 });
  }

  tellError(text: string): void {
    this.notices.open(text, 'Cerrar', { duration: 8000, panelClass: 'notice-error' });
  }

  private failed(error: PanelError): Observable<never> {
    if (error.isKeyProblem) {
      this.key.forget();
      this.session.set(null);
    }
    this.problem.set(error.message);
    return EMPTY;
  }
}
