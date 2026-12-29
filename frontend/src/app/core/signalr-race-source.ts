import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { Observable, share, Subject } from 'rxjs';

import { ACCESS_KEY } from './access-key';
import { ArcadeSnapshot, StageState } from './arcade-snapshot';
import { RaceSnapshot } from './race-snapshot';
import { RaceStateSource } from './race-state-source';
import { SESSION_ID } from './session-id';

/** Espera creciente entre intentos, sin límite de intentos: un LIVE puede durar horas. */
const RETRY_DELAYS_MS = [500, 1000, 2000, 5000];

/** El estado llega 10 veces por segundo: unos segundos sin nada ya son un corte, no una espera. */
const SILENCE_LIMIT_MS = 5000;

const retryDelay = (attempt: number) =>
  RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];

export const HUB_CONNECTION_FACTORY = new InjectionToken<() => HubConnection>(
  'HUB_CONNECTION_FACTORY',
  {
    providedIn: 'root',
    factory: () => {
      const accessKey = inject(ACCESS_KEY);
      return () =>
        new HubConnectionBuilder()
          .withUrl('/hubs/racing', { accessTokenFactory: () => accessKey })
          .withAutomaticReconnect({
            nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
              retryDelay(previousRetryCount),
          })
          .withServerTimeout(SILENCE_LIMIT_MS)
          .configureLogging(LogLevel.Warning)
          .build();
    },
  },
);

/** SignalR no expone el código HTTP cuando falla la negociación, solo el texto. */
const isUnauthorized = (error: unknown) =>
  error instanceof Error && /status code '?401/i.test(error.message);

/** Recibe el estado por SignalR. Tras cada reconexión pide uno completo para ponerse al día. */
@Injectable()
export class SignalRRaceSource extends RaceStateSource {
  private readonly sessionId = inject(SESSION_ID);
  private readonly createConnection = inject(HUB_CONNECTION_FACTORY);
  private readonly isConnected = signal(false);

  private readonly isDenied = signal(false);
  private readonly arcade = new Subject<ArcadeSnapshot>();
  private readonly currentStage = signal<StageState | null>(null);

  override readonly arcade$ = this.arcade.asObservable();
  override readonly stage = this.currentStage.asReadonly();

  override readonly denied = this.isDenied.asReadonly();
  override readonly connected = this.isConnected.asReadonly();

  override readonly snapshots$ = new Observable<RaceSnapshot>((subscriber) => {
    const connection = this.createConnection();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const retry = (attempt: number) => {
      if (!subscriber.closed) {
        retryTimer = setTimeout(() => void open(attempt + 1), retryDelay(attempt));
      }
    };
    const watch = async () => {
      const stage = await connection.invoke<StageState>('WatchStage', this.sessionId);
      this.currentStage.set(stage);
      const current = await connection.invoke<RaceSnapshot>('Watch', this.sessionId);
      this.isConnected.set(!subscriber.closed);
      this.isDenied.set(false);
      subscriber.next(current);
    };
    const open = async (attempt: number): Promise<void> => {
      try {
        if (connection.state === HubConnectionState.Disconnected) {
          await connection.start();
        }
        await watch();
      } catch (error) {
        if (!subscriber.closed) {
          this.isDenied.set(isUnauthorized(error));
          console.warn('Sin conexión con el servidor de carreras; se reintentará', error);
        }
        retry(attempt);
      }
    };

    connection.on('StageUpdated', (stage: StageState) => this.currentStage.set(stage));
    connection.on('ArcadeUpdated', (snapshot: ArcadeSnapshot) => this.arcade.next(snapshot));
    connection.on('RaceUpdated', (snapshot: RaceSnapshot) => subscriber.next(snapshot));
    connection.onreconnecting(() => this.isConnected.set(false));
    connection.onreconnected(() => void open(0));
    connection.onclose(() => {
      this.isConnected.set(false);
      retry(0);
    });
    void open(0);

    return () => {
      clearTimeout(retryTimer);
      this.isConnected.set(false);
      connection
        .stop()
        .catch((error: unknown) => console.warn('No se pudo cerrar la conexión', error));
    };
  }).pipe(share());
}
