import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { GiftTier, LiveEvent, RaceSnapshot } from '../../../core/race-snapshot';
import { interaction, racerState, snapshot } from '../../../game/testing/factories';
import { formatClock, toKilometersPerHour } from './format';
import { GiftQueue } from './gift-queue';
import { HUD } from './hud-config';
import { RaceHud } from './race-hud';

const gift = (id: string, username = 'ana'): LiveEvent => ({
  id,
  type: 'GIFT',
  username,
  gift: { name: 'Rosa', count: 3, tier: 'NORMAL' },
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

  it('separa los espectadores del LIVE de los coches cuando TikTok da el dato', async () => {
    await show({ racers: [racerState()] });
    expect(all('app-race-header .audience')).toHaveLength(0);
    await show({ racers: [racerState()], viewers: 153 });
    expect(all('app-race-header dd').map((e) => e.textContent)).toEqual(['153', '1']);
  });

  it('muestra los likes hacia la meta y lo celebra al alcanzarla', async () => {
    await show({ interaction: interaction({ likes: 125 }) });
    expect(all('app-crowd-meter')[0].textContent).toContain('125/500');
    expect(all('app-crowd-meter .fill')[0].style.width).toBe('25%');
    await show({ interaction: interaction({ crowdBoost: true }) });
    expect(all('app-crowd-meter')[0].textContent).toContain('Turbo para todos');
  });

  it('explica cómo participar con las cifras del servidor y destaca la recta final', async () => {
    const guide = {
      likesPerBoost: 77,
      bigGiftDiamonds: 33,
      legendaryGiftDiamonds: 555,
      finalSprintFactor: 3,
    };
    let seen = '';
    for (let turn = 0; turn < 13; turn++) {
      await show({ interaction: interaction({ guide }) });
      seen += all('app-how-to-play')[0].textContent;
      vi.advanceTimersByTime(HUD.tipMs);
    }
    for (const text of ['Tap, tap', 'Comenta', '77 likes', '33 monedas', '555 monedas']) {
      expect(seen).toContain(text);
    }
    await show({ interaction: interaction({ guide, finalSprint: true }) });
    expect(all('app-how-to-play')[0].textContent).toContain('turbo x3');
  });

  it('agradece en el podio a quienes más apoyaron, solo si los hay', async () => {
    await show({ status: 'FINISHED' });
    expect(all('app-podium .supporters')).toHaveLength(0);
    const supporters = [{ username: 'eva', diamonds: 600 }];
    await show({ status: 'FINISHED', interaction: interaction({ supporters }) });
    expect(all('app-podium .supporter').map((e) => e.textContent)).toEqual(['eva']);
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
    expect(all('app-event-feed .username').map((e) => e.textContent)).toEqual(['d', 'c']);
  });

  it('anuncia cada regalo nuevo una sola vez y después lo retira', async () => {
    await show({ recentEvents: [gift('viejo')] });
    expect(all('.banner')).toHaveLength(0);
    const recentEvents = [gift('viejo'), gift('nuevo', 'leo')];
    await show({ recentEvents });
    await show({ recentEvents: [...recentEvents] });
    expect(all('.banner')[0].textContent).toContain('leo');
    vi.advanceTimersByTime(HUD.giftBannerMs.NORMAL + 1);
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

  it('anuncia antes los regalos mayores y nunca los descarta por otros menores', () => {
    const queue = new GiftQueue(2);
    const big = (id: string, tier: GiftTier): LiveEvent => ({
      ...gift(id),
      gift: { name: 'León', count: 1, tier },
    });
    queue.ingest([]);
    queue.ingest([big('grande', 'BIG'), big('leyenda', 'LEGENDARY'), gift('1'), gift('2')]);
    expect([queue.next()?.id, queue.next()?.id, queue.next()]).toEqual(['leyenda', 'grande', null]);
  });

  it('una racha que crece actualiza su anuncio en espera en vez de añadir otro', () => {
    const queue = new GiftQueue(4);
    const streak = (count: number): LiveEvent => ({
      ...gift('racha'),
      gift: { name: 'Rosa', count, tier: 'NORMAL' },
    });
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
