import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER } from 'rxjs';
import { vi } from 'vitest';

import { RaceStateSource } from '../../core/race-state-source';
import { Broadcast } from './broadcast';

describe('Broadcast', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sin WebGL informa del problema en lugar de quedarse en negro', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      imports: [Broadcast],
      providers: [
        {
          provide: RaceStateSource,
          useValue: { snapshots$: NEVER, connected: signal(false), denied: signal(false) },
        },
      ],
    });
    const fixture = TestBed.createComponent(Broadcast);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).querySelector('[role=status]')?.textContent;
    expect(text).toContain('no puede mostrar la carrera en 3D');
    expect(log).toHaveBeenCalled();
  });
});
