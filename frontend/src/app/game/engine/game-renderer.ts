import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

import { ArcadeSnapshot } from '../../core/arcade-snapshot';
import { RaceSnapshot } from '../../core/race-snapshot';
import { ArenaView } from '../arena/arena-view';
import { RaceAudio, SoundState } from '../audio/race-audio';
import { RENDER } from '../config/scene-config';
import { PostProcessing } from '../rendering/post-processing';
import { THEMES } from '../theme/theme';
import { findCircuit } from '../track/circuit';
import { createSky } from '../track/sky';
import { ZombieView } from '../zombies/zombie-view';
import { AdaptiveQuality } from './adaptive-quality';
import { disposeTree } from './dispose';
import { GameLoop } from './game-loop';
import { GameView } from './game-view';
import { RacingView } from './racing-view';
import { RenderOptions } from './render-options';

/** Lo que se dibuja de verdad, tras los ajustes de la calidad automática. */
export interface RenderOutput {
  readonly width: number;
  readonly height: number;
  readonly effects: boolean;
  readonly sound: SoundState;
}

export interface RenderStats {
  readonly actors: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
}

/** Lo que cambia con cada escena; WebGL y el sonido son siempre los mismos. */
interface ActiveView {
  readonly key: string;
  readonly view: GameView;
  readonly reflections: WebGLRenderTarget;
  readonly postProcessing: PostProcessing | null;
}

/** Une el estado recibido, la escena de cada juego y WebGL. Lanza un error si no hay WebGL. */
export class GameRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly quality: AdaptiveQuality;
  private readonly audio: RaceAudio;
  private active: ActiveView | null = null;
  private size = { width: 0, height: 0 };
  private readonly loop = new GameLoop((dt, now) => this.renderFrame(dt, now));

  constructor(
    canvas: HTMLCanvasElement,
    private readonly options: RenderOptions,
  ) {
    this.quality = new AdaptiveQuality(options.quality === 'baja' ? 1 : 0);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: options.quality === 'baja', // Con efectos, el suavizado lo aplica su búfer.
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false; // Un fotograma son varias pasadas.
    this.audio = new RaceAudio(options.volume);
  }

  get output(): RenderOutput {
    const { width, height } = this.renderer.domElement;
    return { width, height, effects: this.quality.step.effects, sound: this.audio.state };
  }

  get stats(): RenderStats {
    const { render, memory } = this.renderer.info;
    return {
      actors: this.active?.view.actorCount ?? 0,
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
    };
  }

  start(): void {
    this.loop.start();
  }

  /** Deja de dibujar y de sonar. `start` sigue donde estaba. */
  stop(): void {
    this.loop.stop();
    this.audio.update([], [], 0);
  }

  showRace(snapshot: RaceSnapshot): void {
    const circuit = findCircuit(snapshot.circuit);
    const view = this.activate(
      `carrera-${circuit.id}`,
      () => new RacingView(circuit.id, THEMES[this.options.theme ?? circuit.theme]),
    );
    (view as RacingView).push(snapshot);
  }

  showArcade(snapshot: ArcadeSnapshot): void {
    if (snapshot.game === 'ZOMBIES') {
      const view = this.activate('zombis', () => new ZombieView(THEMES.horda));
      (view as ZombieView).push(snapshot);
    } else if (snapshot.game === 'ARENA') {
      const view = this.activate('isla', () => new ArenaView(THEMES.isla));
      (view as ArenaView).push(snapshot);
    }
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
    if (this.active) {
      this.active.postProcessing?.resize(width, height, pixelRatio);
      const { camera } = this.active.view;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    this.loop.stop();
    this.audio.dispose();
    this.release();
    this.renderer.dispose();
  }

  /** Cambia de escena solo si hace falta, y libera la anterior: un LIVE dura horas. */
  private activate(key: string, create: () => GameView): GameView {
    if (this.active?.key === key) {
      return this.active.view;
    }
    this.release();
    const view = create();
    this.renderer.toneMappingExposure = view.theme.exposure;
    const reflections = this.createReflections(view);
    view.scene.environment = reflections.texture;
    const postProcessing =
      this.options.quality === 'alta'
        ? new PostProcessing(this.renderer, view.scene, view.camera, view.theme)
        : null;
    postProcessing?.setEffects(this.quality.step.effects);
    this.active = { key, view, reflections, postProcessing };
    this.resize(this.size.width, this.size.height);
    return view;
  }

  private release(): void {
    this.active?.postProcessing?.dispose();
    this.active?.reflections.dispose();
    this.active?.view.dispose();
    this.active = null;
  }

  private lowerQuality(): void {
    const { effects, resolution } = this.quality.step;
    console.warn(`Imagen poco fluida: efectos ${effects}, resolución ${resolution}`);
    this.active?.postProcessing?.setEffects(effects);
    this.resize(this.size.width, this.size.height);
  }

  private renderFrame(dt: number, now: number): void {
    if (this.quality.observe(now)) {
      this.lowerQuality();
    }
    if (!this.active) {
      return;
    }
    const { view, postProcessing } = this.active;
    view.update(now, dt);
    this.audio.update(view.soundSources, view.cues, dt);
    this.renderer.info.reset();
    if (postProcessing) {
      postProcessing.render(dt, view.speedEffect);
    } else {
      this.renderer.render(view.scene, view.camera);
    }
    this.renderer.autoClear = false;
    this.renderer.render(view.overlay, view.camera);
    this.renderer.autoClear = true;
  }

  /** Los objetos brillantes reflejan el cielo del ambiente elegido. */
  private createReflections(view: GameView): WebGLRenderTarget {
    const generator = new PMREMGenerator(this.renderer);
    const studio = new Scene();
    studio.add(createSky(view.uniforms, { studio: true }));
    const target = generator.fromScene(studio, 0.015, 1, 3000);
    disposeTree(studio);
    generator.dispose();
    return target;
  }
}
