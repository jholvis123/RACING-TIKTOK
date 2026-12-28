import {
  BufferGeometry,
  LOD,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Sprite,
  Texture,
} from 'three';
import { vi } from 'vitest';

import { TURBO } from '../config/scene-config';
import { stubCanvas2d } from '../testing/canvas-stub';
import { visualRacer } from '../testing/factories';
import { createCircuit } from '../track/circuit';
import { SportsCarFactory } from '../vehicles/sports-car-factory';
import { RaceWorld } from './race-world';

const DT = 1 / 60;

/** Pintura del coche: su material es exclusivo de cada jugador. */
function paintOf(world: RaceWorld, id: string): MeshStandardMaterial {
  const lod = racer(world, id).children.find((child) => child instanceof LOD) as LOD;
  return (lod.levels[0].object.children[0] as Mesh).material as MeshStandardMaterial;
}

function racer(world: RaceWorld, id: string): Object3D {
  return world.scene.getObjectByName(`racer:${id}`)!;
}

describe('RaceWorld', () => {
  const path = createCircuit();
  let world: RaceWorld;

  beforeEach(() => {
    stubCanvas2d();
    world = new RaceWorld(path, new SportsCarFactory());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('inicializa la pista, la salida/meta, las señales y el entorno', () => {
    for (const name of ['track', 'start-finish', 'corner-signs', 'scenery', 'sky']) {
      expect(world.scene.getObjectByName(name), name).toBeDefined();
    }
  });

  it('crea un vehículo independiente por jugador, con su color', () => {
    const racers = [visualRacer({ id: 'a' }), visualRacer({ id: 'b', color: '#00ff00' })];
    world.update(racers, DT);
    expect(world.racerCount).toBe(2);
    expect(racer(world, 'a')).not.toBe(racer(world, 'b'));
    expect(paintOf(world, 'a')).not.toBe(paintOf(world, 'b'));
    expect(paintOf(world, 'b').color.getHexString()).toBe('00ff00');
  });

  it('no recrea los vehículos entre fotogramas', () => {
    world.update([visualRacer()], DT);
    const before = racer(world, 'a');
    world.update([visualRacer({ distance: 5, score: 5 })], DT);
    expect(racer(world, 'a')).toBe(before);
  });

  it('coloca el coche sobre la pista en la distancia recibida', () => {
    world.update([visualRacer({ distance: 333 })], DT);
    const { x, z } = racer(world, 'a').position;
    expect(path.distanceToCenterLine(x, z)).toBeLessThan(0.6);
  });

  it('elimina a quien se va, sin afectar al resto', () => {
    world.update([visualRacer({ id: 'a' }), visualRacer({ id: 'b' })], DT);
    world.update([visualRacer({ id: 'b' })], DT);
    expect(world.racerCount).toBe(1);
    expect(racer(world, 'a')).toBeUndefined();
    expect(racer(world, 'b')).toBeDefined();
  });

  it('activa el turbo solo cuando el estado lo indica y lo apaga después', () => {
    const run = (boosting: boolean, seconds: number) => {
      for (let t = 0; t < seconds; t += DT) {
        world.update([visualRacer({ speed: 60, boosting })], DT);
      }
      return paintOf(world, 'a').emissiveIntensity;
    };
    expect(run(false, 0.5)).toBe(0);
    expect(run(true, 1)).toBeGreaterThan(0.25);
    expect(world.chase.camera.fov).toBeGreaterThan(62);
    expect(run(false, 3)).toBeLessThan(0.01);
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
      world.scene.traverse((node) => {
        const { geometry, material } = node as Partial<Mesh>;
        // Three.js comparte una única geometría entre todos los sprites: no es nuestra.
        if (geometry && !(node instanceof Sprite) && !live.has(geometry)) track(geometry);
        for (const item of [material ?? []].flat()) {
          if (!live.has(item)) track(item);
          for (const value of Object.values(item)) {
            if (value instanceof Texture && !live.has(value)) track(value);
          }
        }
      });
    world.update([visualRacer({ id: 'a' }), visualRacer({ id: 'b', boosting: true })], DT);
    collect();
    world.update([visualRacer({ id: 'a' })], DT);
    collect();
    expect(live.size).toBeGreaterThan(40);
    world.dispose();
    expect([...live]).toEqual([]);
  });
});
