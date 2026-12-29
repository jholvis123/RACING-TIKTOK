import { arcadeSnapshot, arenaWorld, zombieWorld } from '../../../../game/testing/factories';
import { ArcadeAlerts } from './arcade-alerts';

describe('ArcadeAlerts', () => {
  const horde = (world: Parameters<typeof zombieWorld>[0]) =>
    arcadeSnapshot({ game: 'ZOMBIES', zombies: zombieWorld(world) });
  const island = (world: Parameters<typeof arenaWorld>[0]) =>
    arcadeSnapshot({ arena: arenaWorld(world) });
  const zone = (radius: number) => ({ x: 0, z: 0, radius });

  it('al conectar no anuncia lo que ya pasó', () => {
    expect(new ArcadeAlerts().observe(horde({ wave: 3 }))).toBeNull();
  });

  it('anuncia el jefe, la oleada superada y la siguiente', () => {
    const alerts = new ArcadeAlerts();
    alerts.observe(horde({}));
    const boss = { id: 1, kind: 'BOSS', x: 0, z: 0, health: 100, attacking: false } as const;
    expect(alerts.observe(horde({ zombies: [boss] }))?.title).toContain('Jefe');
    expect(alerts.observe(horde({ zombies: [boss] }))).toBeNull();
    expect(alerts.observe(horde({ breakSeconds: 8 }))?.title).toBe('Oleada 1 superada');
    expect(alerts.observe(horde({ wave: 2 }))?.title).toBe('Oleada 2 de 5');
  });

  it('avisa una sola vez de cada cierre de la zona', () => {
    const alerts = new ArcadeAlerts();
    const titles = [44, 43, 42, 42, 41].map(
      (radius) => alerts.observe(island({ alive: 9, zone: zone(radius) }))?.title ?? null,
    );
    expect(titles).toEqual([null, 'La zona se cierra', null, null, 'La zona se cierra']);
  });

  it('avisa cuando quedan tres', () => {
    const alerts = new ArcadeAlerts();
    alerts.observe(island({ alive: 4 }));
    expect(alerts.observe(island({ alive: 3 }))?.title).toBe('Quedan 3');
  });
});
