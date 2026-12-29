import { TestBed } from '@angular/core/testing';
import { HubConnectionState } from '@microsoft/signalr';
import { vi } from 'vitest';

import { RaceSnapshot } from './race-snapshot';
import { HUB_CONNECTION_FACTORY, SignalRRaceSource } from './signalr-race-source';

class FakeConnection {
  state = HubConnectionState.Disconnected;
  start = vi.fn(async () => void (this.state = HubConnectionState.Connected));
  stop = vi.fn(async () => undefined);
  invoke = vi.fn(async () => ({ raceId: 'inicial' }));
  readonly handlers = new Map<string, (message: unknown) => void>();
  handler = (snapshot: unknown) => this.handlers.get('RaceUpdated')?.(snapshot);
  reconnecting = () => undefined as void;
  reconnected = () => undefined as void;
  closed = () => undefined as void;
  on = (name: string, handler: (message: unknown) => void) => this.handlers.set(name, handler);
  onreconnecting = (callback: () => void) => (this.reconnecting = callback);
  onreconnected = (callback: () => void) => (this.reconnected = callback);
  onclose = (callback: () => void) => (this.closed = callback);
}

describe('SignalRRaceSource', () => {
  let connection: FakeConnection;
  let source: SignalRRaceSource;
  let received: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    connection = new FakeConnection();
    TestBed.configureTestingModule({
      providers: [
        SignalRRaceSource,
        { provide: HUB_CONNECTION_FACTORY, useValue: () => connection },
      ],
    });
    source = TestBed.inject(SignalRRaceSource);
    received = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const subscribe = () =>
    source.snapshots$.subscribe(({ raceId }: RaceSnapshot) => received.push(raceId));

  it('pide el estado al conectar y emite cada actualización', async () => {
    subscribe();
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.invoke).toHaveBeenCalledWith('Watch', 'principal');
    connection.handler({ raceId: 'siguiente' });
    expect(received).toEqual(['inicial', 'siguiente']);
    expect(source.connected()).toBe(true);
  });

  it('reparte cada mensaje a su juego por una sola conexión', async () => {
    const rounds: string[] = [];
    source.arcade$.subscribe(({ roundId }) => rounds.push(roundId));
    subscribe();
    await vi.advanceTimersByTimeAsync(0);
    connection.handlers.get('StageUpdated')?.({ game: 'ZOMBIES' });
    connection.handlers.get('ArcadeUpdated')?.({ roundId: 'p1' });
    expect(source.stage()?.game).toBe('ZOMBIES');
    expect(rounds).toEqual(['p1']);
    expect(received).toEqual(['inicial']);
    expect(connection.start).toHaveBeenCalledOnce();
  });

  it('reintenta si el servidor aún no está disponible', async () => {
    connection.start.mockRejectedValueOnce(new Error('apagado'));
    subscribe();
    await vi.advanceTimersByTimeAsync(400);
    expect(source.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(received).toEqual(['inicial']);
    expect(source.connected()).toBe(true);
  });

  it('distingue una clave rechazada de una caída', async () => {
    connection.start.mockRejectedValueOnce(
      new Error("Failed to complete negotiation: Status code '401'"),
    );
    subscribe();
    await vi.advanceTimersByTimeAsync(100);
    expect(source.denied()).toBe(true);
    await vi.advanceTimersByTimeAsync(600);
    expect(source.denied()).toBe(false);
  });

  it('tras reconectar se suscribe de nuevo y recupera el estado', async () => {
    subscribe();
    await vi.advanceTimersByTimeAsync(0);
    connection.reconnecting();
    expect(source.connected()).toBe(false);
    connection.reconnected();
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.invoke).toHaveBeenCalledTimes(4);
    expect(received).toEqual(['inicial', 'inicial']);
    expect(source.connected()).toBe(true);
  });

  it('al quedarse sin suscriptores cierra la conexión y no reintenta', async () => {
    connection.start.mockRejectedValue(new Error('apagado'));
    const subscription = subscribe();
    await vi.advanceTimersByTimeAsync(0);
    subscription.unsubscribe();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(connection.stop).toHaveBeenCalledOnce();
    expect(connection.start).toHaveBeenCalledOnce();
  });
});
