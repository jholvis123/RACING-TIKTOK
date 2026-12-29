import { Color, Vector3 } from 'three';

import {
  ArcadeSnapshot,
  FighterState,
  SurvivorClass,
  ZombieKind,
  ZombieState,
} from '../../core/arcade-snapshot';
import { ActorMotion } from '../arcade/actor-motion';
import { LabelledActor } from '../arcade/actor-labels';
import { zombieKey } from '../arcade/arcade-interpolator';
import { ArcadeStage } from '../arcade/arcade-stage';
import { Outfit } from '../arcade/crowd';
import { Tracers } from '../arcade/tracers';
import { damp } from '../engine/math';
import { Theme } from '../theme/theme';
import { BaseProps } from './base-props';
import { buildTown } from './town';

const FIRE_SECONDS = 0.55;
const FALL_SECONDS = 0.9;
const MAX_DYING = 40;

const color = (hex: string) => new Color(hex);

const OUTFITS: Record<SurvivorClass, Outfit> = {
  SOLDIER: {
    coversHair: true,
    accessories: [
      { part: 'helmet', on: 'head', color: color('#56683c') },
      { part: 'backpack', on: 'body', color: color('#4a5638') },
      { part: 'rifle', on: 'hand', color: color('#ffffff') },
    ],
  },
  MEDIC: {
    accessories: [
      { part: 'cross', on: 'body', color: color('#ffffff') },
      { part: 'rifle', on: 'hand', color: color('#ffffff') },
    ],
  },
  ENGINEER: {
    coversHair: true,
    accessories: [
      { part: 'helmet', on: 'head', color: color('#ffb81e') },
      { part: 'backpack', on: 'body', color: color('#b06a24') },
      { part: 'rifle', on: 'hand', color: color('#ffffff') },
    ],
  },
  SCOUT: {
    coversHair: true,
    accessories: [
      { part: 'cap', on: 'head', color: color('#2f8a78') },
      { part: 'rifle', on: 'hand', color: color('#ffffff') },
    ],
  },
  SNIPER: {
    coversHair: true,
    accessories: [
      { part: 'cap', on: 'head', color: color('#3a3344') },
      { part: 'backpack', on: 'body', color: color('#3a3344') },
      { part: 'rifle', on: 'hand', color: color('#ffffff') },
    ],
  },
};

interface ZombieLook {
  readonly scale: number;
  readonly outfit: Outfit;
  readonly blood: Color;
}

const zombie = (scale: number, skin: string, shirt: string, eyes: string): ZombieLook => ({
  scale,
  outfit: {
    accessories: [],
    skin: color(skin),
    shirt: color(shirt),
    pants: color('#50506a'),
    glowingEyes: color(eyes).multiplyScalar(2.4),
  },
  blood: color(skin),
});

const ZOMBIES: Record<ZombieKind, ZombieLook> = {
  NORMAL: zombie(1.1, '#9ccf86', '#7a7890', '#ffd23a'),
  FAST: zombie(1, '#cbdc8a', '#c24a3e', '#ff5a2a'),
  TANK: zombie(1.85, '#78b088', '#56688a', '#ff8a2a'),
  SPITTER: zombie(1.25, '#84f068', '#6a50a0', '#b8ff3a'),
  BOSS: zombie(3.6, '#8aa89c', '#5a3a48', '#ff2418'),
};

/** Quien cae no desaparece de golpe. */
interface Dying {
  readonly actor: ActorMotion;
  readonly look: ZombieLook;
  left: number;
}

/** Zombie Apocalypse: la calle, la barrera y la horda. */
export class ZombieView extends ArcadeStage {
  private readonly base = new BaseProps();
  private readonly tracers = new Tracers();
  private readonly dying: Dying[] = [];
  private readonly kinds = new Map<string, ZombieKind>();
  private readonly nextShot = new Map<string, number>();
  private readonly muzzle = new Vector3();
  private readonly look = new Vector3(0, 0, -7);
  private closeness = 0;
  private lastBase = 100;

  constructor(theme: Theme) {
    super(theme, { capacity: 300, fov: 46, shadowRange: 30 });
    this.scene.add(buildTown(), this.base.group, this.tracers.mesh);
    this.aimSun(0, -8);
  }

  override dispose(): void {
    this.tracers.dispose();
    this.base.dispose();
    super.dispose();
  }

  protected draw(state: ArcadeSnapshot, dt: number): void {
    const world = state.zombies;
    if (!world) {
      return;
    }
    const zombies = new Map(world.zombies.map((z) => [z.id, z]));
    const present = new Set<string>();
    for (const z of world.zombies) {
      present.add(zombieKey(z));
      this.drawZombie(z, dt);
    }
    for (const fighter of state.fighters) {
      if (fighter.status !== 'OUT') {
        present.add(fighter.id);
        this.drawSurvivor(fighter, zombies, dt);
      }
    }
    this.bidFarewell(present, dt);
    this.base.update(world, this.time, dt);
    world.turrets.forEach((turret, i) => this.fireTurret(turret, world.zombies, i));
    for (const { x, health } of world.barricades) {
      if (health < 99 && health > 0) {
        this.bars.add(x, 2.5, 0, 2.6, health / 100);
      }
    }
    if (world.baseHealth < this.lastBase - 0.1) {
      this.shake = Math.max(this.shake, 0.06);
    }
    this.lastBase = world.baseHealth;
    this.tracers.update(dt);
    this.fog.density = damp(this.fog.density, world.foggy ? 0.03 : this.theme.fogDensity, 1.2, dt);
    this.closeness = damp(this.closeness, state.status === 'RUNNING' ? 0 : 1, 1.3, dt);
    if (Math.random() < dt * 14) {
      this.particles.emit({
        x: -6,
        y: 1.1,
        z: 9,
        color: FIRE,
        count: 2,
        speed: 0.5,
        rise: 2.4,
        gravity: -0.6,
        size: 0.5,
        life: 0.8,
        glow: true,
      });
    }
  }

  protected moveCamera(_: ArcadeSnapshot | null, dt: number): void {
    const near = this.closeness;
    const sway = Math.sin(this.time * 0.23);
    // Entre oleadas y en la espera baja hacia los supervivientes.
    this.camera.position.set(sway * 2.2, 14.5 - near * 4, 25 - near * 4);
    this.look.set(sway * 0.8, 0, damp(this.look.z, near > 0.5 ? 2.5 : -1.5, 2, dt));
    this.camera.lookAt(this.look);
  }

  protected labelled(state: ArcadeSnapshot): LabelledActor[] {
    const important = (f: FighterState) =>
      Number(f.status === 'DOWN') * 300 + Number(f.power) * 200 + (f.bot ? -100 : 0) - f.position;
    return state.fighters
      .filter((f) => f.status !== 'OUT')
      .sort((a, b) => important(b) - important(a))
      .map((f) => this.labelFor(f, 2.25))
      .filter((label) => label !== null);
  }

  private drawZombie(z: ZombieState, dt: number): void {
    const key = zombieKey(z);
    const look = ZOMBIES[z.kind];
    const actor = this.actors.get(key);
    const { pose } = actor;
    pose.scale = look.scale;
    pose.outfit = look.outfit;
    if (!actor.follow(this.motion, dt, true)) {
      return;
    }
    this.kinds.set(key, z.kind);
    if (z.attacking) {
      const facing = Math.sin(this.time * 7 + actor.offset);
      pose.aim = 0.75 + facing * 0.3;
      pose.strike = Math.max(0, facing);
      pose.stride = Math.max(pose.stride, 0.15);
      if (z.kind === 'BOSS' && facing > 0.97) {
        this.shake = Math.max(this.shake, 0.09);
      }
    } else {
      pose.aim = damp(pose.aim, z.kind === 'FAST' ? 0.45 : 0.85, 6, dt);
      pose.strike = 0;
    }
    pose.lying = -0.1; // Encorvado hacia delante.
    if (actor.react(z.health, dt)) {
      this.particles.emit({
        x: pose.position.x,
        y: 1.2 * look.scale,
        z: pose.position.z,
        color: look.blood,
        count: 3,
        size: 0.22,
        speed: 1.6,
        life: 0.4,
      });
    }
    this.crowd.add(pose);
    if (z.health < 100 || z.kind === 'BOSS') {
      const { x, z: depth } = pose.position;
      this.bars.add(x, 2.15 * look.scale, depth, z.kind === 'BOSS' ? 4.6 : 1.1, z.health / 100);
    }
  }

  private drawSurvivor(
    fighter: FighterState,
    zombies: ReadonlyMap<number, ZombieState>,
    dt: number,
  ): void {
    const actor = this.actors.get(fighter.id);
    if (!actor.follow(this.motion, dt)) {
      return;
    }
    const { pose } = actor;
    pose.look = fighter.look;
    pose.shirt.set(fighter.color);
    pose.outfit = OUTFITS[fighter.class ?? 'SOLDIER'];
    const isDown = fighter.status === 'DOWN';
    pose.lying = damp(pose.lying, isDown ? 1 : 0, 8, dt);
    pose.crouch = damp(pose.crouch, fighter.hidden || fighter.action === 'DEFEND' ? 1 : 0, 9, dt);
    const isHelping = ['HEAL', 'REPAIR', 'RESCUE', 'COLLECT'].includes(fighter.action ?? '');
    const target = fighter.target === null ? undefined : zombies.get(fighter.target);
    pose.aim = damp(pose.aim, target && !isDown ? 1 : isHelping ? 0.7 : 0.35, 12, dt);
    pose.strike = isHelping ? (this.time * 2.2 + actor.offset) % 1 : 0;
    actor.react(fighter.health, dt);
    if (target && !isDown) {
      this.shoot(fighter, actor, target);
    }
    this.celebrate(fighter, actor, dt);
    this.crowd.add(pose);
    const { x, z } = pose.position;
    if (fighter.shield > 0) {
      this.shields.add(pose.position, 1.05, 0.95);
    }
    if (isDown || fighter.health < 98 || fighter.shield > 0) {
      this.bars.add(x, 2.08, z, 1, fighter.health / 100, Math.min(1, fighter.shield / 60));
    }
  }

  /** Destellos de las órdenes y de los regalos. */
  private celebrate({ action, power }: FighterState, { pose }: ActorMotion, dt: number): void {
    const { x, z } = pose.position;
    const tint = action === 'HEAL' || action === 'RESCUE' ? HEALING : power ? GIFT : null;
    if (tint && Math.random() < dt * 16) {
      this.particles.emit({
        x,
        y: 0.6,
        z,
        color: tint,
        count: 2,
        speed: 0.6,
        rise: 2,
        gravity: -1,
        size: 0.26,
        life: 0.8,
        glow: true,
        spread: 0.45,
      });
    }
  }

  private shoot(fighter: FighterState, { pose, offset }: ActorMotion, target: ZombieState): void {
    if (this.time < (this.nextShot.get(fighter.id) ?? 0)) {
      return;
    }
    const pace = fighter.action === 'ATTACK' ? 0.4 : fighter.class === 'SNIPER' ? 1.9 : 1;
    this.nextShot.set(fighter.id, this.time + FIRE_SECONDS * pace * (1 + (offset % 0.5)));
    this.muzzle.set(
      pose.position.x + Math.sin(pose.heading) * 0.95 - Math.cos(pose.heading) * 0.38,
      1.05,
      pose.position.z + Math.cos(pose.heading) * 0.95 + Math.sin(pose.heading) * 0.38,
    );
    this.trace(target, fighter.class === 'SNIPER' ? PIERCING : BULLET);
  }

  private fireTurret(
    turret: { id: number; x: number; z: number },
    zombies: readonly ZombieState[],
    index: number,
  ): void {
    const key = `torreta-${turret.id}`;
    if (zombies.length === 0 || this.time < (this.nextShot.get(key) ?? 0)) {
      return;
    }
    this.nextShot.set(key, this.time + 0.14 + index * 0.02);
    const nearest = zombies.reduce((a, b) => (b.z > a.z ? b : a));
    this.muzzle.set(turret.x, 1.1, turret.z - 1.4);
    this.trace(nearest, BULLET);
  }

  private trace(target: ZombieState, tint: Color): void {
    const victim = this.actors.find(zombieKey(target));
    if (!victim) {
      return;
    }
    const { position, scale } = victim.pose;
    this.scratch.set(position.x, 1.05 * scale, position.z);
    this.tracers.fire(this.muzzle, this.scratch, tint);
    const { x, y, z } = this.muzzle;
    this.particles.emit({
      x,
      y,
      z,
      color: MUZZLE,
      count: 1,
      speed: 0.2,
      rise: 0.1,
      gravity: 0,
      size: 0.6,
      life: 0.07,
      glow: true,
      spread: 0.03,
    });
  }

  private bidFarewell(present: ReadonlySet<string>, dt: number): void {
    for (const actor of this.actors.prune(present)) {
      const kind = this.kinds.get(actor.key);
      this.kinds.delete(actor.key);
      this.nextShot.delete(actor.key);
      if (kind && this.dying.length < MAX_DYING) {
        const look = ZOMBIES[kind];
        this.dying.push({ actor, look, left: FALL_SECONDS });
        const { x, z } = actor.pose.position;
        this.particles.emit({
          x,
          y: look.scale,
          z,
          color: look.blood,
          count: kind === 'BOSS' ? 60 : 9,
          speed: 2.4 * look.scale,
          size: 0.4 * look.scale,
          life: 0.7,
        });
        if (kind === 'BOSS') {
          this.shake = 0.35;
        }
      }
    }
    for (const fallen of this.dying) {
      fallen.left -= dt;
      const progress = 1 - fallen.left / FALL_SECONDS;
      const { pose } = fallen.actor;
      pose.lying = Math.min(1, progress * 2.4);
      pose.stride = 0;
      pose.position.y = -Math.max(0, progress - 0.55) * 1.4 * fallen.look.scale;
      this.crowd.add(pose);
    }
    while (this.dying.length > 0 && this.dying[0].left <= 0) {
      this.dying.shift();
    }
  }
}

const BULLET = color('#ffd27a').multiplyScalar(1.5);
const PIERCING = color('#7adfff').multiplyScalar(2);
const MUZZLE = color('#ffc060').multiplyScalar(1.5);
const FIRE = color('#ff7a2a').multiplyScalar(1.2);
const HEALING = color('#4aff8a');
const GIFT = color('#ffd23a');
