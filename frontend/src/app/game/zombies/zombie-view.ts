import { Color, Vector3 } from 'three';

import {
  ArcadeSnapshot,
  BlastState,
  FighterState,
  SurvivorClass,
  Weapon,
  ZombieKind,
  ZombieState,
} from '../../core/arcade-snapshot';
import { ActorMotion } from '../arcade/actor-motion';
import { LabelledActor } from '../arcade/actor-labels';
import { zombieKey } from '../arcade/arcade-interpolator';
import { ArcadeStage } from '../arcade/arcade-stage';
import { PartName } from '../arcade/character-geometry';
import { Outfit } from '../arcade/crowd';
import { HeroPicker } from '../arcade/hero-picker';
import { Tracers } from '../arcade/tracers';
import { damp } from '../engine/math';
import { Theme } from '../theme/theme';
import { TownProps } from './town-props';
import { buildTown } from './town';

const TURRET_RANGE = 16;
const FALL_SECONDS = 0.9;
const MAX_DYING = 40;

const color = (hex: string) => new Color(hex);

const CLASSES: Record<SurvivorClass, Outfit> = {
  SOLDIER: {
    coversHair: true,
    accessories: [
      { part: 'helmet', on: 'head', color: color('#56683c') },
      { part: 'backpack', on: 'body', color: color('#4a5638') },
    ],
  },
  MEDIC: {
    accessories: [{ part: 'cross', on: 'body', color: color('#ffffff') }],
  },
  ENGINEER: {
    coversHair: true,
    accessories: [
      { part: 'helmet', on: 'head', color: color('#ffb81e') },
      { part: 'backpack', on: 'body', color: color('#b06a24') },
    ],
  },
  SCOUT: {
    coversHair: true,
    accessories: [{ part: 'cap', on: 'head', color: color('#2f8a78') }],
  },
  SNIPER: {
    coversHair: true,
    accessories: [
      { part: 'cap', on: 'head', color: color('#3a3344') },
      { part: 'backpack', on: 'body', color: color('#3a3344') },
    ],
  },
};

const WEAPONS: Record<Weapon, { part: PartName; tint: Color; seconds: number; heavy?: boolean }> = {
  PISTOL: { part: 'pistol', tint: color('#ffd27a').multiplyScalar(1.4), seconds: 0.62 },
  SMG: { part: 'rifle', tint: color('#ffd27a').multiplyScalar(1.5), seconds: 0.26 },
  SHOTGUN: { part: 'shotgun', tint: color('#ff9a4a').multiplyScalar(2), seconds: 1, heavy: true },
  RIFLE: { part: 'rifle', tint: color('#7adfff').multiplyScalar(2), seconds: 0.5 },
  CANNON: { part: 'cannon', tint: color('#ff6a3a').multiplyScalar(2.4), seconds: 1.5, heavy: true },
};

/** Cada oficio con cada arma; se crean una vez. */
const outfits = new Map<string, Outfit>();
function outfitOf({ class: job = 'SOLDIER', weapon = 'PISTOL' }: FighterState): Outfit {
  const key = `${job}${weapon}`;
  let outfit = outfits.get(key);
  if (!outfit) {
    const base = CLASSES[job];
    const held = { part: WEAPONS[weapon].part, on: 'hand', color: color('#ffffff') } as const;
    outfit = { ...base, accessories: [...base.accessories, held] };
    outfits.set(key, outfit);
  }
  return outfit;
}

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

/** Zombie Apocalypse: un pueblo abierto y la horda por todas partes. */
export class ZombieView extends ArcadeStage {
  private readonly props = new TownProps();
  private readonly tracers = new Tracers();
  private readonly dying: Dying[] = [];
  private readonly kinds = new Map<string, ZombieKind>();
  private readonly nextShot = new Map<string, number>();
  private readonly muzzle = new Vector3();
  private readonly hero = new HeroPicker(8);
  private readonly blasts = new Set<number>();
  private distance = 26;

  constructor(theme: Theme) {
    super(theme, { capacity: 620, fov: 46, shadowRange: 32 });
    this.scene.add(buildTown(), this.props.group, this.tracers.mesh);
  }

  override dispose(): void {
    this.tracers.dispose();
    this.props.dispose();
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
    this.props.update(world, this.time, dt);
    world.turrets.forEach((turret, i) => this.fireTurret(turret, world.zombies, i));
    for (const { x, z, health } of world.barricades) {
      if (health < 99) {
        this.bars.add(x, 2.4, z, 1.8, health / 100);
      }
    }
    this.explode(world.blasts);
    this.tracers.update(dt);
    this.fog.density = damp(this.fog.density, world.foggy ? 0.03 : this.theme.fogDensity, 1.2, dt);
    if (world.zombies.length > 0 && Math.random() < dt * 0.8) {
      this.sound('groan', world.zombies[Math.floor(Math.random() * world.zombies.length)]);
    }
  }

  protected moveCamera(state: ArcadeSnapshot | null, dt: number): void {
    const isRunning = state?.status === 'RUNNING';
    const boss = state?.zombies?.zombies.find((z) => z.kind === 'BOSS');
    const id = this.hero.choose(state?.fighters ?? [], this.arrivals, dt);
    const spot = (id ? this.actors.find(id)?.pose.position : null) ?? state?.zombies?.rally;
    if (spot) {
      // Con el jefe cerca, los dos en el encuadre.
      const isNear = boss && Math.hypot(boss.x - spot.x, boss.z - spot.z) < 20;
      const x = isNear ? spot.x * 0.6 + boss.x * 0.4 : spot.x;
      const z = isNear ? spot.z * 0.6 + boss.z * 0.4 : spot.z;
      this.focus.x = damp(this.focus.x, x, 2.2, dt);
      this.focus.z = damp(this.focus.z, z, 2.2, dt);
      this.distance = damp(this.distance, isRunning ? (isNear ? 34 : 29) : 27, 1.2, dt);
    }
    const { x, z } = this.focus;
    // Siempre desde el sur: IZQUIERDA y DERECHA son las de la pantalla.
    this.camera.position.set(x, this.distance * 0.82, z + this.distance * 0.68);
    this.camera.lookAt(x, 0, z + 0.6);
    this.aimSun(x, z);
  }

  /** Cada explosión llega en varios estados seguidos: se dibuja una vez. */
  private explode(blasts: readonly BlastState[]): void {
    for (const { id, x, z, radius } of blasts) {
      if (this.blasts.has(id)) {
        continue;
      }
      this.blasts.add(id);
      const shared = { x, y: 0.5, z, life: 0.7, spread: radius * 0.3 };
      this.waves.open(x, z, radius * 1.3, FIRE);
      this.particles.emit({
        ...shared,
        color: FIRE,
        count: 20,
        speed: radius * 2.4,
        rise: 5,
        size: 0.8,
        glow: true,
      });
      this.particles.emit({
        ...shared,
        color: SMOKE,
        count: 9,
        speed: radius,
        rise: 3,
        gravity: -0.5,
        size: 1.5,
        life: 1.2,
      });
      this.sound('blast', { x, z });
      const distance = Math.hypot(x - this.focus.x, z - this.focus.z);
      this.shake = Math.max(this.shake, 0.32 / (1 + distance / 7));
    }
    if (blasts.length === 0) {
      this.blasts.clear();
    }
  }

  protected labelled(state: ArcadeSnapshot): LabelledActor[] {
    const important = (f: FighterState) =>
      Number(this.arrivals.isFresh(f.id)) * 600 +
      Number(f.id === this.hero.id) * 500 +
      Number(f.power) * 300 +
      Number(f.active ?? false) * 200 +
      Number(f.status === 'DOWN') * 100 -
      Number(f.bot) * 300 -
      this.distanceTo(f) * 6;
    return state.fighters
      .filter((f) => f.status !== 'OUT' && this.distanceTo(f) < 20)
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
    // Sale de la tierra con los brazos en alto.
    const buried = z.rising ? -1.7 * look.scale : 0;
    pose.position.y = this.kinds.has(key) ? damp(pose.position.y, buried * 0.4, 3, dt) : buried;
    if (z.rising) {
      pose.aim = 1.6;
      if (Math.random() < dt * 9) {
        this.dirt(pose.position, look.scale);
      }
    }
    this.kinds.set(key, z.kind);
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
    pose.outfit = outfitOf(fighter);
    const isDown = fighter.status === 'DOWN';
    pose.lying = damp(pose.lying, isDown ? 1 : 0, 8, dt);
    pose.crouch = damp(pose.crouch, fighter.hidden || fighter.action === 'DEFEND' ? 1 : 0, 9, dt);
    const isHelping = ['HEAL', 'REPAIR', 'RESCUE', 'COLLECT'].includes(fighter.action ?? '');
    const target = fighter.target === undefined ? undefined : zombies.get(fighter.target);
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
    if (isDown && fighter.active && Math.random() < dt * 14) {
      this.glint(pose.position, HEALING);
    }
    if (isDown || fighter.health < 98 || fighter.shield > 0) {
      this.bars.add(x, 2.08, z, 1, fighter.health / 100, Math.min(1, fighter.shield / 60));
    }
  }

  /** Destellos de las órdenes y de los regalos. */
  private celebrate(
    { action, power, fury = 0 }: FighterState,
    { pose }: ActorMotion,
    dt: number,
  ): void {
    const { x, z } = pose.position;
    const tint = action === 'HEAL' || action === 'RESCUE' ? HEALING : power ? GIFT : null;
    if (tint && Math.random() < dt * 16) {
      this.glint(pose.position, tint);
    }
    if (fury > 30 && Math.random() < (dt * fury) / 6) {
      this.glint(pose.position, FIRE);
    }
  }

  private glint({ x, z }: Vector3, tint: Color): void {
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

  private dirt({ x, z }: Vector3, scale: number): void {
    this.particles.emit({ x, y: 0.1, z, color: EARTH, count: 3, rise: 2.4, size: 0.34 * scale });
  }

  private distanceTo({ x, z }: { x: number; z: number }): number {
    return Math.hypot(x - this.focus.x, z - this.focus.z);
  }

  private shoot(fighter: FighterState, { pose, offset }: ActorMotion, target: ZombieState): void {
    if (this.time < (this.nextShot.get(fighter.id) ?? 0)) {
      return;
    }
    const { seconds, tint, heavy } = WEAPONS[fighter.weapon ?? 'PISTOL'];
    const pace = 1 / (1 + (fighter.fury ?? 0) / 100);
    this.nextShot.set(fighter.id, this.time + seconds * pace * (0.9 + (offset % 0.3)));
    this.muzzle.set(
      pose.position.x + Math.sin(pose.heading) * 0.95 - Math.cos(pose.heading) * 0.38,
      1.05,
      pose.position.z + Math.cos(pose.heading) * 0.95 + Math.sin(pose.heading) * 0.38,
    );
    this.trace(target, tint);
    this.sound(heavy ? 'heavyShot' : 'shot', pose.position);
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
    const gap = (z: ZombieState) => Math.hypot(z.x - turret.x, z.z - turret.z);
    const nearest = zombies.reduce((a, b) => (gap(b) < gap(a) ? b : a));
    if (gap(nearest) > TURRET_RANGE) {
      return;
    }
    const heading = Math.atan2(nearest.x - turret.x, nearest.z - turret.z);
    this.props.aim(turret.id, heading);
    this.muzzle.set(turret.x + Math.sin(heading) * 1.4, 1.1, turret.z + Math.cos(heading) * 1.4);
    this.trace(nearest, WEAPONS.SMG.tint);
    this.sound('shot', turret);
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

const MUZZLE = color('#ffc060').multiplyScalar(1.5);
const FIRE = color('#ff7a2a').multiplyScalar(1.2);
const SMOKE = color('#4a4450');
const EARTH = color('#4a3a2a');
const HEALING = color('#4aff8a');
const GIFT = color('#ffd23a');
