import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

import { RaceSnapshot } from '../../core/race-snapshot';
import { RaceAudio, SoundState } from '../audio/race-audio';
import { RENDER } from '../config/scene-config';
import { PostProcessing } from '../rendering/post-processing';
import { SnapshotInterpolator } from '../state/snapshot-interpolator';
import { THEMES } from '../theme/theme';
import { createCircuit } from '../track/circuit';
import { createSky } from '../track/sky';
import { AdaptiveQuality } from './adaptive-quality';
import { disposeTree } from './dispose';
import { GameLoop } from './game-loop';
import { RaceWorld } from './race-world';
import { RenderOptions } from './render-options';

/** Lo que se dibuja de verdad, tras los ajustes de la calidad automática. */
export interface RenderOutput {
  readonly width: number;
  readonly height: number;
  readonly effects: boolean;
  readonly sound: SoundState;
}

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
  private readonly postProcessing: PostProcessing | null;
  private readonly reflections: WebGLRenderTarget;
  private readonly interpolator = new SnapshotInterpolator();
  private readonly quality: AdaptiveQuality;
  private readonly audio: RaceAudio;
  private size = { width: 0, height: 0 };
  private readonly loop = new GameLoop((dt, now) => this.renderFrame(dt, now));

  constructor(
    canvas: HTMLCanvasElement,
    private readonly options: RenderOptions,
  ) {
    const theme = THEMES[options.theme];
    this.quality = new AdaptiveQuality(options.quality === 'baja' ? 1 : 0);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: options.quality === 'baja', // Con efectos, el suavizado lo aplica su búfer.
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = theme.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false; // Un fotograma son varias pasadas.
    this.world = new RaceWorld(createCircuit(), theme);
    this.reflections = this.createReflections();
    this.world.scene.environment = this.reflections.texture;
    this.postProcessing =
      options.quality === 'alta'
        ? new PostProcessing(this.renderer, this.world.scene, this.world.chase.camera, theme)
        : null;
    this.audio = new RaceAudio(options.volume);
  }

  get output(): RenderOutput {
    const { width, height } = this.renderer.domElement;
    return { width, height, effects: this.quality.step.effects, sound: this.audio.state };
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
    this.world.spotlightId = snapshot.interaction.spotlight?.playerId ?? null;
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) {
      return;
    }
    this.size = { width, height };
    const maxRatio = this.options.quality === 'alta' ? RENDER.maxPixelRatio : 1;
    const pixelRatio =
      Math.min(globalThis.devicePixelRatio, maxRatio) * this.quality.step.resolution;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.postProcessing?.resize(width, height, pixelRatio);
    this.world.chase.setAspect(width / height);
  }

  dispose(): void {
    this.loop.stop();
    this.audio.dispose();
    this.postProcessing?.dispose();
    this.reflections.dispose();
    this.world.dispose();
    this.renderer.dispose();
  }

  private lowerQuality(): void {
    const { effects, resolution } = this.quality.step;
    console.warn(`Imagen poco fluida: efectos ${effects}, resolución ${resolution}`);
    this.postProcessing?.setEffects(effects);
    this.resize(this.size.width, this.size.height);
  }

  private renderFrame(dt: number, now: number): void {
    if (this.quality.observe(now)) {
      this.lowerQuality();
    }
    this.world.update(this.interpolator.sample(now), dt);
    this.audio.update(this.world.soundSources, dt);
    this.renderer.info.reset();
    if (this.postProcessing) {
      this.postProcessing.render(dt, this.world.boostLevel);
    } else {
      this.renderer.render(this.world.scene, this.world.chase.camera);
    }
    this.renderer.autoClear = false;
    this.renderer.render(this.world.overlay, this.world.chase.camera);
    this.renderer.autoClear = true;
  }

  /** Los coches reflejan el cielo del ambiente elegido. */
  private createReflections(): WebGLRenderTarget {
    const generator = new PMREMGenerator(this.renderer);
    const studio = new Scene();
    studio.add(createSky(this.world.uniforms, { studio: true }));
    const target = generator.fromScene(studio, 0.015, 1, 3000);
    disposeTree(studio);
    generator.dispose();
    return target;
  }
}
