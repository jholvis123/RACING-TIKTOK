import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, throwError } from 'rxjs';

import { SESSION_ID } from '../../core/session-id';
import { AdminKey } from './admin-key';
import {
  GameKind,
  GameSettings,
  LogLine,
  Order,
  PanelInfo,
  Player,
  RoundStanding,
  RoundSummary,
  ServerState,
  SessionState,
  SettingsOfGame,
  SimulatorCatalog,
  SimulatorReport,
  SimulatorRequest,
  Stats,
} from './panel-models';

export class PanelError extends Error {
  constructor(
    message: string,
    readonly isKeyProblem: boolean,
  ) {
    super(message);
  }
}

export const withAdminKey: HttpInterceptorFn = (request, next) => {
  const key = inject(AdminKey).value();
  return next(key ? request.clone({ setHeaders: { Authorization: `Bearer ${key}` } }) : request);
};

@Injectable()
export class PanelApi {
  private readonly http = inject(HttpClient);
  private readonly session = `/sessions/${encodeURIComponent(inject(SESSION_ID))}`;

  readonly info = () => this.get<PanelInfo>('/sessions');
  readonly server = () => this.get<ServerState>('/server');
  readonly logs = () => this.get<readonly LogLine[]>('/logs');
  readonly state = () => this.get<SessionState>(this.session);
  readonly players = () => this.get<readonly Player[]>(`${this.session}/players`);
  readonly stats = () => this.get<Stats>(`${this.session}/stats`);
  readonly round = (id: string) => this.get<readonly RoundStanding[]>(`/rounds/${id}`);
  readonly settings = (game: GameKind) =>
    this.get<SettingsOfGame>(`${this.session}/settings/${game}`);

  rounds(game: GameKind | null): Observable<readonly RoundSummary[]> {
    return this.get(`${this.session}/rounds?take=50${game ? `&kind=${game}` : ''}`);
  }

  order(order: Order): Observable<void> {
    return this.post(`${this.session}/${order}`);
  }

  select(game: GameKind): Observable<void> {
    return this.post(`${this.session}/select`, { game });
  }

  trigger(event: 'SUPPLIES' | 'DANGER'): Observable<void> {
    return this.post(`${this.session}/event`, { event });
  }

  setOptions(options: { lunaEvents: boolean; circuit: string | null }): Observable<void> {
    return this.http
      .put<void>(`/api/admin${this.session}/options`, options)
      .pipe(catchError(explain));
  }

  save(game: GameKind, settings: GameSettings): Observable<void> {
    return this.http
      .put<void>(`/api/admin${this.session}/settings/${game}`, settings)
      .pipe(catchError(explain));
  }

  simulator(): Observable<SimulatorCatalog> {
    return this.http.get<SimulatorCatalog>('/api/dev/simulator').pipe(catchError(explain));
  }

  simulate(request: SimulatorRequest): Observable<SimulatorReport> {
    return this.http
      .post<SimulatorReport>(`/api/dev${this.session}/actions`, request)
      .pipe(catchError(explain));
  }

  private get<T>(path: string): Observable<T> {
    return this.http.get<T>(`/api/admin${path}`).pipe(catchError(explain));
  }

  private post(path: string, body: unknown = null): Observable<void> {
    return this.http.post<void>(`/api/admin${path}`, body).pipe(catchError(explain));
  }
}

/** Convierte un fallo HTTP en un mensaje para quien usa el panel. */
function explain(error: HttpErrorResponse): Observable<never> {
  const isKeyProblem = error.status === 401 || error.status === 403;
  const problem = error.error as { detail?: string } | null;
  const message = isKeyProblem
    ? 'La clave de administración no es correcta.'
    : error.status === 0
      ? 'El servidor de los juegos no responde.'
      : error.status === 429
        ? 'Demasiadas órdenes seguidas. Espera un momento.'
        : (problem?.detail ?? `El servidor no aceptó la orden (código ${error.status}).`);
  return throwError(() => new PanelError(message, isKeyProblem));
}
