import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER } from 'rxjs';
import { vi } from 'vitest';

import { RaceStateSource } from '../../core/race-state-source';
import { RELOAD_PAGE } from '../../core/reload-page';
import { Broadcast, RELOAD_DELAY_MS } from './broadcast';

describe('Broadcast', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sin WebGL informa del problema y vuelve a intentarlo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const reload = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      imports: [Broadcast],
      providers: [
        { provide: RELOAD_PAGE, useValue: reload },
        {
          provide: RaceStateSource,
          useValue: {
            snapshots$: NEVER,
            arcade$: NEVER,
            stage: signal(null),
            connected: signal(false),
            denied: signal(false),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Broadcast);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).querySelector('[role=status]')?.textContent;
    expect(text).toContain('no puede mostrar el juego en 3D');
    expect(log).toHaveBeenCalled();
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledOnce();
  });
});
