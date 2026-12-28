import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { LiveEvent, RaceSnapshot } from '../../../core/race-snapshot';
import { racerState, snapshot } from '../../../game/testing/factories';
import { formatClock, toKilometersPerHour } from './format';
import { GiftQueue } from './gift-queue';
import { HUD } from './hud-config';
import { RaceHud } from './race-hud';

const gift = (id: string, username = 'ana'): LiveEvent => ({
  id,
  type: 'GIFT',
  username,
  gift: { name: 'Rosa', count: 3 },
});

describe('RaceHud', () => {
  let fixture: ComponentFixture<RaceHud>;
  const racers = [4, 2, 7, 1, 3, 6, 5].map((position) =>
    racerState({ id: `p${position}`, username: `user${position}`, position, speed: 50 }),
  );

  const show = async (overrides: Partial<RaceSnapshot>) => {
    fixture.componentRef.setInput('snapshot', { ...snapshot(0, racers), ...overrides });
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  };
  const all = (selector: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(RaceHud);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('muestra nombre, tiempo restante y número de jugadores recibidos', async () => {
    await show({ raceName: 'Gran Premio 7', remainingSeconds: 95.2 });
    const header = all('app-race-header')[0].textContent;
    expect(header).toContain('Gran Premio 7');
    expect(header).toContain('1:36');
    expect(header).toContain('7');
  });

  it('coloca a cada corredor en el puesto que dice el servidor', async () => {
    await show({});
    const rows = all('app-leaderboard li');
    expect(rows).toHaveLength(HUD.leaderboardSize);
    for (const row of rows) {
      const position = row.querySelector('.position')?.textContent;
      expect(row.querySelector('.username')?.textContent).toBe(`user${position}`);
      expect(row.style.getPropertyValue('--index')).toBe(String(Number(position) - 1));
    }
  });

  it('al terminar sustituye la clasificación por el podio', async () => {
    await show({ status: 'FINISHED' });
    expect(all('app-leaderboard')).toHaveLength(0);
    expect(all('app-podium .username').map((e) => e.textContent)).toEqual([
      'user1',
      'user2',
      'user3',
    ]);
  });

  it('muestra la cuenta atrás solo antes de la salida', async () => {
    await show({ status: 'COUNTDOWN', remainingSeconds: 2.4 });
    expect(all('app-countdown')[0].textContent?.trim()).toBe('3');
    await show({ status: 'RUNNING' });
    expect(all('app-countdown')).toHaveLength(0);
  });

  it('lista los últimos eventos, con el más reciente primero', async () => {
    const recentEvents = ['a', 'b', 'c', 'd'].map((id) => gift(id, id));
    await show({ recentEvents });
    expect(all('app-event-feed .username').map((e) => e.textContent)).toEqual(['d', 'c', 'b']);
  });

  it('anuncia cada regalo nuevo una sola vez y después lo retira', async () => {
    await show({ recentEvents: [gift('viejo')] });
    expect(all('.banner')).toHaveLength(0);
    const recentEvents = [gift('viejo'), gift('nuevo', 'leo')];
    await show({ recentEvents });
    await show({ recentEvents: [...recentEvents] });
    expect(all('.banner')[0].textContent).toContain('leo');
    vi.advanceTimersByTime(HUD.giftBannerMs + 1);
    await show({ recentEvents: [...recentEvents] });
    expect(all('.banner')).toHaveLength(0);
  });

  it('muestra los nombres como texto, sin interpretar HTML', async () => {
    await show({ racers: [racerState({ username: '<img src=x>' })] });
    expect(all('img')).toHaveLength(0);
    expect(all('app-leaderboard .username')[0].textContent).toBe('<img src=x>');
  });
});

describe('GiftQueue', () => {
  it('ante una avalancha conserva los regalos más recientes', () => {
    const queue = new GiftQueue(2);
    queue.ingest([]);
    queue.ingest(['1', '2', '3', '4'].map((id) => gift(id)));
    expect([queue.next()?.id, queue.next()?.id, queue.next()]).toEqual(['3', '4', null]);
  });

  it('una racha que crece actualiza su anuncio en espera en vez de añadir otro', () => {
    const queue = new GiftQueue(4);
    const streak = (count: number) => ({ ...gift('racha'), gift: { name: 'Rosa', count } });
    queue.ingest([]);
    queue.ingest([streak(1)]);
    queue.ingest([streak(3)]);
    queue.ingest([streak(3)]);
    expect([queue.next()?.gift?.count, queue.next()]).toEqual([3, null]);
    queue.ingest([streak(5)]);
    expect(queue.next()?.gift?.count).toBe(5);
  });
});

describe('formato', () => {
  it('muestra el reloj y la velocidad', () => {
    expect([180, 59.1, 9, 0, -3].map(formatClock)).toEqual([
      '3:00',
      '1:00',
      '0:09',
      '0:00',
      '0:00',
    ]);
    expect(toKilometersPerHour(50)).toBe(180);
  });
});
