import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { Rehearsal } from './rehearsal';

describe('Rehearsal', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('mide los fotogramas por segundo y la resolución, y no deja temporizadores', async () => {
    const fixture = TestBed.createComponent(Rehearsal);
    const output = { width: 810, height: 1440, effects: false, sound: 'bloqueado' as const };
    fixture.componentRef.setInput('output', () => output);
    const text = () => (fixture.nativeElement as HTMLElement).querySelector('.stats')?.textContent;
    fixture.detectChanges();
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(text()).toBeUndefined();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(text()).toMatch(/6[0-3] FPS/);
    expect(text()).toContain('810×1440 · sin efectos');
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
