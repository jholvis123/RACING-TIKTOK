import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { Rehearsal } from './rehearsal';

describe('Rehearsal', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('mide los fotogramas por segundo y la resolución, y no deja temporizadores', async () => {
    const fixture = TestBed.createComponent(Rehearsal);
    const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
    fixture.componentRef.setInput('canvas', canvas);
    const text = () => (fixture.nativeElement as HTMLElement).querySelector('.stats')?.textContent;
    fixture.detectChanges();
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(text()).toBeUndefined();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(text()).toMatch(/6[0-3] FPS/);
    expect(text()).toContain('1080×1920');
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
