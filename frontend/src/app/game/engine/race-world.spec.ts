import { BufferGeometry, Color, InstancedMesh, Material, Mesh, Sprite, Texture } from 'three';
import { vi } from 'vitest';

import { TURBO, VEHICLE } from '../config/scene-config';
import { stubCanvas2d } from '../testing/canvas-stub';
import { visualRacer } from '../testing/factories';
import { THEMES } from '../theme/theme';
import { createCircuit } from '../track/circuit';
import { RaceWorld } from './race-world';

const DT = 1 / 60;

describe('RaceWorld', () => {
  const path = createCircuit();
  let world: RaceWorld;

  const viewOf = (id: string) => world['views'].get(id)!;
  const bodies = () => world.scene.getObjectByName('vehicle-bodies') as InstancedMesh;
  const drawnColors = () => {
    const colors = bodies().geometry.getAttribute('iColor');
    return Array.from({ length: bodies().count }, (_, i) =>
      new Color().fromBufferAttribute(colors, i).getHexString(),
    );
  };

  beforeEach(() => {
    stubCanvas2d();
    world = new RaceWorld(path, THEMES.atardecer);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('inicializa la pista, la salida/meta, las señales y el entorno', () => {
    for (const name of ['track', 'start-finish', 'signs-left', 'signs-right', 'scenery', 'sky']) {
      expect(world.scene.getObjectByName(name), name).toBeDefined();
    }
  });

  it('dibuja un coche por jugador, con su color', () => {
    world.update([visualRacer({ id: 'a' }), visualRacer({ id: 'b', color: '#00ff00' })], DT);
    expect(world.racerCount).toBe(2);
    expect(drawnColors().sort()).toEqual(['00ff00', 'ff0000']);
  });

  it('conserva el estado visual del jugador entre fotogramas', () => {
    world.update([visualRacer()], DT);
    const before = viewOf('a');
    world.update([visualRacer({ distance: 5, score: 5 })], DT);
    expect(viewOf('a')).toBe(before);
  });

  it('vuelve dorado un coche, y su etiqueta, sin interrumpir su movimiento', () => {
    world.update([visualRacer()], DT);
    const before = viewOf('a');
    world.update([visualRacer({ gold: true })], DT);
    expect(viewOf('a')).toBe(before);
    expect(drawnColors()).toEqual(['ffa800']);
    expect(world.overlay.children).toEqual([before.label.sprite]);
    world.update([visualRacer()], DT);
    expect(drawnColors()).toEqual(['ff0000']);
    expect(world.overlay.children).toEqual([before.label.sprite]);
  });

  it('hace sonar primero al coche que sigue la cámara, con su derrape', () => {
    const corner = Array.from({ length: Math.floor(path.length) }, (_, d) => d).reduce((a, b) =>
      Math.abs(path.curvatureAt(b)) > Math.abs(path.curvatureAt(a)) ? b : a,
    );
    const drive = (speed: number) => {
      for (let t = 0; t < 1; t += DT) {
        const lead = visualRacer({ id: 'a', position: 1, distance: corner, speed });
        world.update([visualRacer({ id: 'b', position: 2, distance: corner - 20 }), lead], DT);
      }
      return world.soundSources;
    };
    expect(drive(5)[0]).toMatchObject({ id: 'a', speed: 5, skid: 0 });
    const sources = drive(80);
    expect(sources.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(sources[0].skid).toBeGreaterThan(0.9);
  });

  it('coloca el coche sobre la pista en la distancia recibida', () => {
    world.update([visualRacer({ distance: 333 })], DT);
    const { x, z } = viewOf('a').position;
    expect(path.distanceToCenterLine(x, z)).toBeLessThan(0.6);
  });

  it('elimina a quien se va, con su etiqueta, sin afectar al resto', () => {
    world.update([visualRacer({ id: 'a' }), visualRacer({ id: 'b', color: '#00ff00' })], DT);
    world.update([visualRacer({ id: 'b', color: '#00ff00' })], DT);
    expect(world.racerCount).toBe(1);
    expect(world.overlay.children).toEqual([viewOf('b').label.sprite]);
    expect(drawnColors()).toEqual(['00ff00']);
  });

  it('activa el turbo solo cuando el estado lo indica y lo apaga después', () => {
    const run = (boosting: boolean, seconds: number) => {
      for (let t = 0; t < seconds; t += DT) {
        world.update([visualRacer({ speed: 60, boosting })], DT);
      }
      return bodies().geometry.getAttribute('iState').getX(0);
    };
    expect(run(false, 0.5)).toBe(0);
    expect(run(true, 1)).toBeGreaterThan(0.9);
    expect(world.boostLevel).toBeGreaterThan(0.9);
    expect(world.chase.camera.fov).toBeGreaterThan(62);
    expect(run(false, 3)).toBeLessThan(0.01);
  });

  it('con 200 jugadores reparte el detalle sin superar el tope ni crear mallas', () => {
    const countNodes = () => {
      let nodes = 0;
      world.scene.traverse(() => nodes++);
      return nodes;
    };
    world.update([visualRacer()], DT);
    const before = countNodes();
    const racers = Array.from({ length: 200 }, (_, i) =>
      visualRacer({ id: `p${i}`, position: i + 1, distance: 400 - i }),
    );
    world.update(racers, DT);
    expect(world.racerCount).toBe(200);
    expect(world.drawnVehicles.near).toBeLessThanOrEqual(VEHICLE.maxDetailed);
    expect(world.drawnVehicles.near).toBeGreaterThan(0);
    expect(countNodes()).toBe(before);
  });

  it('acota las partículas aunque todos usen turbo a la vez', () => {
    const racers = Array.from({ length: 60 }, (_, i) =>
      visualRacer({ id: `p${i}`, position: i + 1, speed: 60, boosting: true }),
    );
    for (let i = 0; i < 60; i++) {
      world.update(racers, DT);
    }
    const sparks = world['sparks'];
    expect(sparks.alive).toBeGreaterThan(0);
    expect(sparks.alive).toBeLessThanOrEqual(TURBO.maxParticles);
  });

  it('libera todos los recursos al destruirse, incluidos los de quien ya se fue', () => {
    const live = new Set<unknown>();
    const track = (resource: BufferGeometry | Material | Texture) => {
      live.add(resource);
      resource.addEventListener('dispose', () => live.delete(resource));
    };
    const collect = () =>
      [world.scene, world.overlay].forEach((scene) =>
        scene.traverse((node) => {
          const { geometry, material } = node as Partial<Mesh>;
          // Three.js comparte una única geometría entre todos los sprites: no es nuestra.
          if (geometry && !(node instanceof Sprite) && !live.has(geometry)) track(geometry);
          for (const item of [material ?? []].flat()) {
            if (!live.has(item)) track(item);
            for (const value of [...Object.values(item), ...Object.values(item.userData)]) {
              if (value instanceof Texture && !live.has(value)) track(value);
            }
          }
        }),
      );
    world.update([visualRacer({ id: 'a' }), visualRacer({ id: 'b', boosting: true })], DT);
    collect();
    world.update([visualRacer({ id: 'a' })], DT);
    collect();
    expect(live.size).toBeGreaterThan(40);
    world.dispose();
    expect([...live]).toEqual([]);
  });
});
