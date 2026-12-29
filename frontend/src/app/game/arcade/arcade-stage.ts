import {
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';

import { ArcadeSnapshot, FighterState } from '../../core/arcade-snapshot';
import { disposeTree } from '../engine/dispose';
import { GameView } from '../engine/game-view';
import { aimSunLight, createSunLight } from '../engine/sun-light';
import { Theme } from '../theme/theme';
import { createThemeUniforms, ThemeUniforms } from '../theme/theme-uniforms';
import { createSky } from '../track/sky';
import { Cue, SoundCue } from '../audio/cue-player';
import { ActorRegistry } from './actor-motion';
import { ActorLabels, LabelledActor } from './actor-labels';
import { ArcadeInterpolator } from './arcade-interpolator';
import { Arrivals } from './arrivals';
import { Crowd } from './crowd';
import { HealthBars } from './health-bars';
import { Particles } from './particles';
import { Shockwaves } from './shockwaves';
import { Shields } from '../effects/shields';

const MAX_LABELS = 14;
const SHADOW_MAP = 2048;

/** Lo común a zombis e isla: escena, cámara, personajes, efectos y nombres. */
export abstract class ArcadeStage implements GameView {
  readonly scene = new Scene();
  readonly overlay = new Scene();
  readonly camera: PerspectiveCamera;
  readonly uniforms: ThemeUniforms;
  readonly soundSources = [];
  readonly speedEffect = 0;
  readonly cues: SoundCue[] = [];
  protected readonly motion = new ArcadeInterpolator();
  protected readonly actors = new ActorRegistry();
  protected readonly particles = new Particles();
  protected readonly shields = new Shields('#58d8ff', 0.45);
  protected readonly bars = new HealthBars();
  protected readonly waves = new Shockwaves();
  protected readonly arrivals = new Arrivals();
  protected readonly crowd: Crowd;
  /** Punto del suelo que sigue la cámara. */
  protected readonly focus = new Vector3();
  protected readonly sun: DirectionalLight;
  protected readonly fog: FogExp2;
  protected time = 0;
  /** Sacudida de la cámara, en metros; se apaga sola. */
  protected shake = 0;
  private readonly labels = new ActorLabels(this.overlay, MAX_LABELS);
  private readonly sky: Mesh;

  protected constructor(
    readonly theme: Theme,
    { capacity, fov, shadowRange }: { capacity: number; fov: number; shadowRange: number },
  ) {
    this.uniforms = createThemeUniforms(theme);
    this.camera = new PerspectiveCamera(fov, 9 / 16, 0.3, 2500);
    this.crowd = new Crowd(capacity);
    this.sun = createSunLight(theme, shadowRange, SHADOW_MAP);
    this.sky = createSky(this.uniforms);
    this.fog = new FogExp2(theme.fog, theme.fogDensity);
    this.scene.fog = this.fog;
    this.scene.environmentIntensity = theme.reflections;
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      new HemisphereLight(theme.hemisphereSky, theme.hemisphereGround, theme.hemisphereIntensity),
      this.crowd.group,
      this.particles.points,
      this.shields.mesh,
      this.waves.mesh,
      this.arrivals.mesh,
    );
    this.overlay.add(this.bars.mesh);
  }

  get actorCount(): number {
    return this.crowd.count;
  }

  push(snapshot: ArcadeSnapshot): void {
    this.motion.push(snapshot, performance.now());
  }

  update(now: number, dt: number): void {
    this.time += dt;
    this.uniforms.uTime.value += dt;
    const state = this.motion.seek(now);
    this.crowd.begin();
    this.shields.begin();
    this.bars.begin();
    this.cues.length = 0;
    if (state) {
      this.arrivals.observe(state).forEach((id) => this.welcome(id));
      this.draw(state, dt);
    }
    this.arrivals.update((id) => this.actors.find(id)?.pose.position, dt);
    this.waves.update(dt);
    this.crowd.commit();
    this.shields.commit(dt);
    this.particles.update(dt);
    this.moveCamera(state, dt);
    this.shake *= Math.exp(-4 * dt);
    this.camera.position.x += Math.sin(this.time * 47) * this.shake;
    this.camera.position.y += Math.sin(this.time * 61) * this.shake * 0.7;
    this.camera.updateMatrixWorld();
    this.sky.position.copy(this.camera.position);
    this.bars.commit();
    this.labels.update(state ? this.labelled(state) : [], this.camera);
  }

  dispose(): void {
    this.labels.dispose();
    this.crowd.dispose();
    this.particles.dispose();
    this.shields.dispose();
    this.waves.dispose();
    this.arrivals.dispose();
    this.bars.dispose();
    this.sun.dispose();
    disposeTree(this.scene);
    this.scene.clear();
    this.overlay.clear();
  }

  protected abstract draw(state: ArcadeSnapshot, dt: number): void;
  protected abstract moveCamera(state: ArcadeSnapshot | null, dt: number): void;
  /** A quién nombrar, del más al menos importante. */
  protected abstract labelled(state: ArcadeSnapshot): LabelledActor[];

  protected sound(cue: Cue, { x, z }: { x: number; z: number }): void {
    this.cues.push({ cue, distance: Math.hypot(x - this.focus.x, z - this.focus.z) });
  }

  private welcome(id: string): void {
    const spot = this.motion.spotOf(id, { x: 0, z: 0, heading: 0 });
    if (spot) {
      this.waves.open(spot.x, spot.z, 2.6, ARRIVAL);
      this.sound('arrive', spot);
    }
  }

  protected aimSun(x: number, z: number): void {
    aimSunLight(this.sun, this.uniforms.uSun.value, x, z);
  }

  protected labelFor(fighter: FighterState, height: number): LabelledActor | null {
    const actor = this.actors.find(fighter.id);
    return actor
      ? {
          id: fighter.id,
          username: fighter.username,
          color: fighter.color,
          position: actor.pose.position,
          height,
          gold: fighter.power || this.arrivals.isFresh(fighter.id),
        }
      : null;
  }

  protected readonly scratch = new Vector3();
}

const ARRIVAL = new Color('#4ac8ff');
