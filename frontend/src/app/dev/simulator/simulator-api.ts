import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, throwError } from 'rxjs';

export type SimulatorAction =
  | 'JOIN'
  | 'JOIN_AGAIN'
  | 'FOLLOW'
  | 'COMMENT'
  | 'LIKE'
  | 'GIFT'
  | 'STREAK'
  | 'LEAVE'
  | 'RECONNECT'
  | 'REPEAT_LAST'
  | 'START_RACE'
  | 'FINISH_RACE'
  | 'RESET_SESSION'
  | 'AUTO_ON'
  | 'AUTO_OFF';

export interface SimulatorRequest {
  readonly action: SimulatorAction;
  readonly count?: number;
  readonly giftId?: string;
}

export type EventOutcome = 'ACCEPTED' | 'DUPLICATE' | 'RACE_FULL' | 'IGNORED';

export interface SimulatorReport {
  readonly sent: number;
  readonly outcomes: Partial<Record<EventOutcome, number>>;
  readonly auto: boolean;
}

export interface GiftSample {
  readonly id: string;
  readonly name: string;
  readonly diamonds: number;
}

export interface SimulatorCatalog {
  readonly sessions: readonly string[];
  readonly gifts: readonly GiftSample[];
}

@Injectable()
export class SimulatorApi {
  private readonly http = inject(HttpClient);

  catalog(): Observable<SimulatorCatalog> {
    return this.http.get<SimulatorCatalog>('/api/dev/simulator').pipe(catchError(explain));
  }

  send(sessionId: string, request: SimulatorRequest): Observable<SimulatorReport> {
    const url = `/api/dev/sessions/${encodeURIComponent(sessionId)}/actions`;
    return this.http.post<SimulatorReport>(url, request).pipe(catchError(explain));
  }
}

/** Convierte un fallo HTTP en un mensaje para el panel. */
function explain(error: HttpErrorResponse): Observable<never> {
  const problem = error.error as { detail?: string } | null;
  return throwError(
    () => new Error(problem?.detail ?? `El backend no responde (código ${error.status}).`),
  );
}
