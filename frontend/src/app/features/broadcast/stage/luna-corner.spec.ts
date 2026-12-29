import { TestBed } from '@angular/core/testing';

import { LunaCorner } from './luna-corner';

describe('LunaCorner', () => {
  it('pasa de la esquina al cuarto sin cambiar de página: recargarla le cortaría la voz', async () => {
    const fixture = TestBed.createComponent(LunaCorner);
    fixture.componentRef.setInput('url', 'http://localhost:9/escena?modo=esquina');
    await fixture.whenStable();
    const frame = (fixture.nativeElement as HTMLElement).querySelector('iframe')!;
    const corner = new URL(frame.src);
    fixture.componentRef.setInput('inRoom', true);
    await fixture.whenStable();
    const room = new URL(frame.src);

    expect((fixture.nativeElement as HTMLElement).querySelector('iframe')).toBe(frame);
    expect([corner.hash, room.hash]).toEqual(['#esquina', '#cuarto']);
    expect(room.href.split('#')[0]).toBe(corner.href.split('#')[0]);
  });
});
