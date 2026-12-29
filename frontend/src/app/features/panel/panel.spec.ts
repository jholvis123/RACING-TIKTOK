import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdminKey } from './admin-key';
import { ControlPage } from './control/control-page';
import { PanelApi, PanelError, withAdminKey } from './panel-api';
import { GameSettings, ServerState, SessionState } from './panel-models';
import { PanelState } from './panel-state';
import { SettingsPage } from './settings/settings-page';

const SESSION: SessionState = {
  stage: {
    sessionId: 'principal',
    game: 'ZOMBIES',
    paused: false,
    vote: null,
    luna: 'CONNECTED',
    lunaScreen: null,
    lunaRoom: false,
  },
  status: 'RUNNING',
  participants: 3,
  remainingSeconds: 125,
  viewers: 9,
  lunaEvents: true,
  circuit: null,
  circuits: [],
};

const SERVER: ServerState = {
  live: {
    bridgeSeconds: 4,
    received: 10,
    duplicates: 1,
    rejected: 0,
    eventsPerSecond: 2,
    stepMs: 0.5,
    worstStepMs: 2,
  },
  memoryMb: 100,
  cpuSeconds: 1,
  uptimeSeconds: 60,
};

const SETTINGS: GameSettings = {
  countdownSeconds: 15,
  roundSeconds: 420,
  resultsSeconds: 14,
  autoStart: true,
  maxPlayers: 200,
  minFighters: 8,
  inactiveSeconds: 300,
  commandsEnabled: true,
  disabledCommands: [],
  commandIntervalSeconds: 1,
  cooldowns: { HEAL: 9 },
  giftsEnabled: true,
  maxGiftPowers: 5,
  giftPowerSeconds: 10,
  bigGiftDiamonds: 30,
  legendaryGiftDiamonds: 500,
  waves: 5,
};

const BASE = '/api/admin/sessions/principal';

function setUp(): HttpTestingController {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([withAdminKey])),
      provideHttpClientTesting(),
      PanelApi,
      PanelState,
    ],
  });
  TestBed.inject(PanelState).session.set(SESSION);
  return TestBed.inject(HttpTestingController);
}

const textOf = (fixture: ComponentFixture<unknown>) =>
  (fixture.nativeElement as HTMLElement).textContent;

function button(fixture: ComponentFixture<unknown>, name: string): HTMLButtonElement {
  const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
  return [...buttons].find((b) => b.textContent.includes(name))!;
}

describe('Panel', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => history.replaceState(null, '', '/'));

  it('la clave del enlace sale de la barra de direcciones y viaja en la cabecera', () => {
    history.replaceState(null, '', '/panel#clave=secreta');
    const http = setUp();
    TestBed.inject(PanelApi).order('pause').subscribe();
    const request = http.expectOne(`${BASE}/pause`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer secreta');
    expect(location.href).not.toContain('secreta');
  });

  it('explica una orden rechazada y distingue una clave incorrecta', () => {
    const http = setUp();
    const errors: PanelError[] = [];
    const api = TestBed.inject(PanelApi);
    api.order('start').subscribe({ error: (e: PanelError) => errors.push(e) });
    http
      .expectOne(`${BASE}/start`)
      .flush({ detail: 'Ya empezó.' }, { status: 409, statusText: 'Conflict' });
    api.state().subscribe({ error: (e: PanelError) => errors.push(e) });
    http.expectOne(BASE).flush(null, { status: 403, statusText: 'Forbidden' });
    expect(errors.map((e) => [e.message, e.isKeyProblem])).toEqual([
      ['Ya empezó.', false],
      ['La clave de administración no es correcta.', true],
    ]);
  });

  it('sin señal reciente del Bridge no dice que TikTok esté conectado', () => {
    setUp();
    const state = TestBed.inject(PanelState);
    expect(state.bridge().health).toBe('off');
    state.server.set(SERVER);
    expect(state.bridge().health).toBe('good');
    state.server.set({ ...SERVER, live: { ...SERVER.live, bridgeSeconds: 90 } });
    expect(state.bridge().health).toBe('warn');
  });

  it('el control ofrece solo lo que se puede hacer ahora', async () => {
    setUp();
    const fixture = TestBed.createComponent(ControlPage);
    await fixture.whenStable();
    expect(textOf(fixture)).toContain('En juego');
    expect(textOf(fixture)).toContain('02:05');
    expect(button(fixture, 'Iniciar ya')).toBeUndefined();
    expect(button(fixture, 'Terminar').disabled).toBe(false);
    TestBed.inject(PanelState).session.set({ ...SESSION, status: 'WAITING' });
    await fixture.whenStable();
    expect(button(fixture, 'Iniciar ya')).toBeDefined();
    expect(button(fixture, 'Suministros').disabled).toBe(true);
    fixture.destroy();
  });

  it('los ajustes salen del servidor y se guardan completos', async () => {
    const http = setUp();
    TestBed.inject(AdminKey).set('k');
    const fixture = TestBed.createComponent(SettingsPage);
    http
      .expectOne(`${BASE}/settings/ZOMBIES`)
      .flush({ settings: SETTINGS, commands: ['JOIN', 'ATTACK', 'HEAL'] });
    await fixture.whenStable();
    expect(textOf(fixture)).toContain('Oleadas');
    expect(textOf(fixture)).not.toContain('JUGAR');
    expect(button(fixture, 'Guardar').disabled).toBe(true);

    const toggles = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'li button[role="switch"]',
    );
    toggles[0].click();
    await fixture.whenStable();
    button(fixture, 'Guardar').click();
    const saved = http.expectOne({ method: 'PUT', url: `${BASE}/settings/ZOMBIES` });
    expect(saved.request.body).toEqual({ ...SETTINGS, disabledCommands: ['ATTACK'] });
  });
});
