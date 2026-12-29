import { PerspectiveCamera, Scene } from 'three';

import { RaceSnapshot } from '../../core/race-snapshot';
import { SoundSource } from '../audio/car-sound';
import { SnapshotInterpolator } from '../state/snapshot-interpolator';
import { Theme } from '../theme/theme';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { CircuitId, createCircuit } from '../track/circuit';
import { GameView } from './game-view';
import { RaceWorld } from './race-world';

/** Racing Chaos en un circuito. */
export class RacingView implements GameView {
  private readonly world: RaceWorld;
  private readonly interpolator = new SnapshotInterpolator();

  constructor(
    circuit: CircuitId,
    readonly theme: Theme,
  ) {
    this.world = new RaceWorld(createCircuit(circuit), theme, circuit);
  }

  get scene(): Scene {
    return this.world.scene;
  }

  get overlay(): Scene {
    return this.world.overlay;
  }

  get camera(): PerspectiveCamera {
    return this.world.chase.camera;
  }

  get uniforms(): ThemeUniforms {
    return this.world.uniforms;
  }

  get actorCount(): number {
    return this.world.racerCount;
  }

  get speedEffect(): number {
    return this.world.boostLevel;
  }

  readonly cues = [];

  get soundSources(): readonly SoundSource[] {
    return this.world.soundSources;
  }

  push(snapshot: RaceSnapshot): void {
    this.interpolator.push(snapshot, performance.now());
    this.world.spotlightId = snapshot.interaction.spotlight?.playerId ?? null;
  }

  update(now: number, dt: number): void {
    this.world.update(
      this.interpolator.sample(now),
      dt,
      this.interpolator.latest?.items ?? undefined,
    );
  }

  dispose(): void {
    this.world.dispose();
  }
}
