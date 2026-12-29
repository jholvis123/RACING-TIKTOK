import { InstancedMesh, Vector3 } from 'three';
import { vi } from 'vitest';

import { ArcadeSnapshot } from '../../core/arcade-snapshot';
import { ArenaView } from '../arena/arena-view';
import { stubCanvas2d } from '../testing/canvas-stub';
import { arcadeSnapshot, arenaWorld, fighterState, zombieWorld } from '../testing/factories';
import { THEMES } from '../theme/theme';
import { ZombieView } from '../zombies/zombie-view';

const DT = 1 / 30;

describe('escenas por partidas', () => {
  let now: number;

  beforeEach(() => {
    stubCanvas2d();
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  const play = (
    view: ZombieView | ArenaView,
    state: Partial<ArcadeSnapshot>,
    seconds: number,
  ): void => {
    for (let t = 0; t < seconds; t += DT) {
      now += DT * 1000;
      view.push(arcadeSnapshot({ serverTimeMs: now, ...state }));
      view.update(now, DT);
    }
  };
  const fighters = Array.from({ length: 200 }, (_, i) =>
    fighterState({ id: `p${i}`, username: `p${i}`, x: (i % 20) - 10, z: 2 + i / 20, look: i * 5 }),
  );

  it('dibuja la horda y despide al zombi que cae', () => {
    const view = new ZombieView(THEMES.horda);
    const zombie = {
      id: 1,
      kind: 'BOSS',
      x: 0,
      z: -20,
      health: 50,
      attacking: false,
      rising: false,
    } as const;
    const base = { game: 'ZOMBIES', fighters } as const;
    play(view, { ...base, zombies: zombieWorld({ zombies: [zombie] }) }, 0.5);
    expect(view.actorCount).toBe(201);
    play(view, { ...base, zombies: zombieWorld() }, 0.4);
    expect(view.actorCount).toBe(201); // Aún se le ve caer.
    play(view, { ...base, zombies: zombieWorld() }, 1.5);
    expect(view.actorCount).toBe(200);
    view.dispose();
    expect(view.scene.children).toHaveLength(0);
  });

  it('pone nombre solo a unos pocos personajes', () => {
    const view = new ZombieView(THEMES.horda);
    play(view, { game: 'ZOMBIES', fighters, zombies: zombieWorld() }, 0.4);
    expect(view.overlay.children.length).toBeLessThan(20);
    view.dispose();
  });

  it('la isla muestra cada peligro y la cámara sigue a alguien en pie', () => {
    const view = new ArenaView(THEMES.isla);
    const kinds = ['LIGHTNING', 'TRAP', 'QUAKE', 'FLOOD', 'BEAST', 'POISON'] as const;
    const hazards = (warning: number) =>
      kinds.map((kind, id) => ({ id, kind, x: id * 3, z: 5, radius: 2, warning }));
    const people = [
      fighterState({ id: 'a', x: 20, z: 10 }),
      fighterState({ id: 'b', status: 'OUT' }),
    ];
    play(view, { fighters: people, arena: arenaWorld({ hazards: hazards(1) }) }, 1);
    play(view, { fighters: people, arena: arenaWorld({ hazards: hazards(0) }) }, 5);
    expect(view.actorCount).toBe(1);
    const looking = view.camera.getWorldDirection(new Vector3());
    const ground = view.camera.position
      .clone()
      .addScaledVector(looking, -view.camera.position.y / looking.y);
    expect(ground.distanceTo(new Vector3(20, 0, 10))).toBeLessThan(6);
    const layers = view.scene.getObjectByName('hazards')!.children as InstancedMesh[];
    expect(layers.filter((layer) => layer.visible).length).toBeGreaterThanOrEqual(4);
    view.dispose();
  });
});
