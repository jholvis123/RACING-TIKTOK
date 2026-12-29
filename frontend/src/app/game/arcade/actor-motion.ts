import { damp } from '../engine/math';
import { CombatMotion } from './combat-motion';
import { ArcadeInterpolator, Spot } from './arcade-interpolator';
import { CharacterPose, createPose } from './crowd';

const STEP_RATE = 3.4;

/** Movimiento suavizado de un personaje: de su avance salen los pasos. */
export class ActorMotion {
  readonly pose: CharacterPose = createPose();
  /** Lo que marca el ritmo de sus gestos; distinto en cada uno para que no vayan a la vez. */
  readonly offset: number;
  speed = 0;
  lastHealth = 100;
  readonly combat = new CombatMotion();
  private readonly spot: Spot = { x: 0, z: 0, heading: 0 };
  private placed = false;

  constructor(readonly key: string) {
    this.offset = [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 628, 7) / 100;
    this.pose.phase = this.offset;
  }

  /** @returns `false` si en ese instante no está en la escena. */
  follow(source: ArcadeInterpolator, dt: number, facesMovement = false): boolean {
    const { pose, spot } = this;
    if (!source.spotOf(this.key, spot)) {
      return false;
    }
    const dx = this.placed ? spot.x - pose.position.x : 0;
    const dz = this.placed ? spot.z - pose.position.z : 0;
    const moved = Math.hypot(dx, dz);
    const speed = dt > 0 && moved < 3 ? moved / dt : 0;
    this.speed = damp(this.speed, speed, 10, dt);
    pose.stride = damp(pose.stride, Math.min(1, this.speed / 2.6), 10, dt);
    pose.phase += (STEP_RATE * Math.min(this.speed, 5) * dt) / Math.sqrt(pose.scale);
    const heading =
      facesMovement && this.speed > 0.4 && moved > 1e-4 ? Math.atan2(dx, dz) : spot.heading;
    if (!facesMovement || moved > 1e-4 || !this.placed) {
      const turn = Math.atan2(Math.sin(heading - pose.heading), Math.cos(heading - pose.heading));
      pose.heading += this.placed ? turn * (1 - Math.exp(-12 * dt)) : turn;
    }
    pose.position.x = spot.x;
    pose.position.z = spot.z;
    this.placed = true;
    return true;
  }

  /** Destello al perder vida. */
  react(health: number, dt: number): boolean {
    const isHurt = health < this.lastHealth - 0.5;
    this.lastHealth = health;
    this.pose.flash = isHurt ? 1 : damp(this.pose.flash, 0, 9, dt);
    return isHurt;
  }
}

/** Un movimiento por identificador; olvida a quien ya no está. */
export class ActorRegistry {
  private readonly actors = new Map<string, ActorMotion>();

  get(key: string): ActorMotion {
    let actor = this.actors.get(key);
    if (!actor) {
      actor = new ActorMotion(key);
      this.actors.set(key, actor);
    }
    return actor;
  }

  find(key: string): ActorMotion | undefined {
    return this.actors.get(key);
  }

  /** Retira a los ausentes y los devuelve, para despedirlos. */
  prune(present: ReadonlySet<string>): ActorMotion[] {
    const gone = [...this.actors.values()].filter(({ key }) => !present.has(key));
    gone.forEach(({ key }) => this.actors.delete(key));
    return gone;
  }
}
