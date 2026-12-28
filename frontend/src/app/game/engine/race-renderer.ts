import { ACESFilmicToneMapping, PCFShadowMap, PMREMGenerator, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { RaceSnapshot } from '../../core/race-snapshot';
import { RENDER } from '../config/scene-config';
import { SnapshotInterpolator } from '../state/snapshot-interpolator';
import { createCircuit } from '../track/circuit';
import { SportsCarFactory } from '../vehicles/sports-car-factory';
import { disposeTree } from './dispose';
import { GameLoop } from './game-loop';
import { RaceWorld } from './race-world';

export interface RenderStats {
  readonly racers: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
}

/** Une el estado recibido, la escena y WebGL. Lanza un error si no hay WebGL disponible. */
export class RaceRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly world: RaceWorld;
  private readonly interpolator = new SnapshotInterpolator();
  private readonly loop = new GameLoop((dt, now) => this.renderFrame(dt, now));

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.world = new RaceWorld(createCircuit(), new SportsCarFactory());
    this.addReflections();
  }

  get stats(): RenderStats {
    const { render, memory } = this.renderer.info;
    return {
      racers: this.world.racerCount,
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
    };
  }

  start(): void {
    this.loop.start();
  }

  push(snapshot: RaceSnapshot): void {
    this.interpolator.push(snapshot, performance.now());
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) {
      return;
    }
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio, RENDER.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this.world.chase.setAspect(width / height);
  }

  dispose(): void {
    this.loop.stop();
    this.world.scene.environment?.dispose();
    this.world.dispose();
    this.renderer.dispose();
  }

  private renderFrame(dt: number, now: number): void {
    this.world.update(this.interpolator.sample(now), dt);
    this.renderer.render(this.world.scene, this.world.chase.camera);
  }

  private addReflections(): void {
    const generator = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.world.scene.environment = generator.fromScene(room, 0.04).texture;
    this.world.scene.environmentIntensity = 0.4;
    disposeTree(room);
    generator.dispose();
  }
}
