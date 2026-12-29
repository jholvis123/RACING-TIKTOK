import {
  Color,
  CylinderGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';

import { ArcadeSnapshot, Blow, FighterState } from '../../core/arcade-snapshot';
import { ActorMotion } from '../arcade/actor-motion';
import { LabelledActor } from '../arcade/actor-labels';
import { ArcadeStage } from '../arcade/arcade-stage';
import { isHeavy } from '../arcade/combat-motion';
import { CharacterPose, Outfit } from '../arcade/crowd';
import { DamageNumbers } from '../arcade/damage-numbers';
import { HeroPicker } from '../arcade/hero-picker';
import { damp } from '../engine/math';
import { Theme } from '../theme/theme';
import { box, mergeAll } from '../track/geometry';
import { HazardsView } from './hazards-view';
import { buildIsland } from './island';
import { Zone } from './zone';

const FALL_SECONDS = 1.1;
const JUMP_SECONDS = 0.7;
const MAX_CRATES = 12;
/** Metros a la redonda en los que un golpe sacude la cámara. */
const SHAKE_RANGE = 6;

const GLOVES = ['#ff4438', '#3a8aff', '#ffc02e', '#4ee06a'].map((c) => new Color(c));
const ISLANDERS: Outfit[] = GLOVES.map((gloves) => ({ gloves, accessories: [] }));
const CHAMPION: Outfit = {
  gloves: new Color('#ffd23a'),
  accessories: [{ part: 'crown', on: 'head', color: new Color('#fff') }],
};

/** Survival Arena: la isla que se encoge. */
export class ArenaView extends ArcadeStage {
  private readonly zone = new Zone(this.uniforms.uTime);
  private readonly hazards = new HazardsView(this.particles);
  private readonly crates: InstancedMesh;
  private readonly beams: InstancedMesh;
  private readonly dummy = new Object3D();
  private readonly dying: { actor: ActorMotion; left: number }[] = [];
  private readonly jumps = new Map<string, number>();
  private readonly swings = new Map<string, number>();
  private readonly hearts = new Map<string, number>();
  private readonly damage = new DamageNumbers();
  private readonly hero = new HeroPicker(6.5);
  private readonly drops = new Map<number, number>();
  private distance = 40;

  constructor(theme: Theme) {
    super(theme, { capacity: 540, fov: 48, shadowRange: 30 });
    this.crates = new InstancedMesh(
      mergeAll([
        box([1.3, 1.05, 1.3], [0, 0.53, 0]),
        box([1.38, 0.18, 0.26], [0, 0.9, 0]),
        box([0.26, 0.18, 1.38], [0, 0.91, 0]),
      ]),
      new MeshStandardMaterial({ color: '#e0902a', roughness: 0.6, emissive: '#4a2400' }),
      MAX_CRATES,
    );
    this.beams = new InstancedMesh(
      new CylinderGeometry(0.32, 0.5, 26, 10, 1, true).translate(0, 13, 0),
      new MeshBasicMaterial({
        color: '#ffc04a',
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
      MAX_CRATES,
    );
    this.crates.castShadow = true;
    [this.crates, this.beams].forEach((mesh: Mesh) => (mesh.frustumCulled = false));
    this.scene.add(
      buildIsland(this.uniforms.uTime),
      this.zone.group,
      this.hazards.group,
      this.crates,
      this.beams,
    );
    this.overlay.add(this.damage.mesh);
  }

  override dispose(): void {
    this.damage.dispose();
    super.dispose();
  }

  protected draw(state: ArcadeSnapshot, dt: number): void {
    const world = state.arena;
    if (!world) {
      return;
    }
    this.zone.update(world, dt);
    this.shake = Math.max(
      this.shake,
      this.hazards.update(world.hazards, this.motion, this.time, dt),
    );
    this.placeCrates(world.crates, dt);
    const present = new Set<string>();
    for (const fighter of state.fighters) {
      if (fighter.status !== 'OUT') {
        present.add(fighter.id);
        this.drawIslander(fighter, state.status === 'FINISHED' && fighter.position === 1, dt);
      }
    }
    this.bidFarewell(present, dt);
    this.damage.update(dt);
  }

  protected moveCamera(state: ArcadeSnapshot | null, dt: number): void {
    const isRunning = state?.status === 'RUNNING';
    const zone = state?.arena?.zone ?? { x: 0, z: 0, radius: 44 };
    const fighters = state?.fighters.filter((f) => f.status !== 'OUT') ?? [];
    const near = (a: FighterState, reach: number) =>
      fighters.filter((b) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < reach);
    // Donde hay pelea: nadie quiere mirar a quien pasea solo.
    const id = this.hero.choose(fighters, this.arrivals, dt, (f) =>
      Math.min(4, near(f, 5).length * 1.5),
    );
    const hero = fighters.find((f) => f.id === id);
    // Encuadra también a sus rivales.
    const group = hero ? [hero, hero, ...near(hero, 4.5)] : [];
    const mean = (axis: 'x' | 'z') => group.reduce((sum, f) => sum + f[axis], 0) / group.length;
    const { x, z } = hero ? { x: mean('x'), z: mean('z') } : zone;
    this.focus.x = damp(this.focus.x, x, 2.4, dt);
    this.focus.z = damp(this.focus.z, z, 2.4, dt);
    // Plano general al esperar y de cerca en la pelea: los golpes tienen que verse.
    const wanted = isRunning ? Math.max(15, Math.min(20, 13 + zone.radius * 0.2)) : 27;
    this.distance = damp(this.distance, wanted, 1.2, dt);
    // Siempre desde el sur: IZQUIERDA y DERECHA son las de la pantalla.
    this.camera.position.set(
      this.focus.x,
      this.distance * 0.7,
      this.focus.z + this.distance * 0.82,
    );
    // Por debajo del protagonista: así queda en la parte alta, libre del chat.
    this.camera.lookAt(this.focus.x, 0, this.focus.z + 0.8);
    this.aimSun(this.focus.x, this.focus.z);
  }

  protected labelled(state: ArcadeSnapshot): LabelledActor[] {
    const { x, z } = this.focus;
    const bonus = (f: FighterState) =>
      Number(this.arrivals.isFresh(f.id)) * 40 +
      Number(f.id === this.hero.id) * 30 +
      Number(f.power) * 20 +
      Number(f.active ?? false) * 12 -
      Number(f.bot) * 8;
    return state.fighters
      .filter((f) => f.status !== 'OUT')
      .map((f) => ({ f, distance: Math.hypot(f.x - x, f.z - z) }))
      .filter(({ distance }) => distance < 20)
      .sort((a, b) => a.distance - bonus(a.f) - (b.distance - bonus(b.f)))
      .map(({ f }) => this.labelFor(f, 2.3))
      .filter((label) => label !== null);
  }

  private drawIslander(fighter: FighterState, isChampion: boolean, dt: number): void {
    const actor = this.actors.get(fighter.id);
    // Durante el contacto se queda clavado: al soltarse, el retroceso se siente más.
    if (!actor.combat.isStopped && !actor.follow(this.motion, dt)) {
      return;
    }
    const { pose, combat } = actor;
    const { action } = fighter;
    pose.look = fighter.look;
    pose.shirt.set(fighter.color);
    pose.outfit = isChampion ? CHAMPION : ISLANDERS[fighter.look % ISLANDERS.length];
    pose.position.y = this.jumpHeight(fighter, dt);
    pose.crouch = damp(pose.crouch, fighter.hidden || action === 'DEFEND' ? 1 : 0, 9, dt);
    const isUp = isChampion || fighter.airborne;
    pose.aim = damp(pose.aim, isUp ? 1.7 : action === 'DEFEND' ? 1.25 : 0.42, 8, dt);
    if (isChampion) {
      pose.position.y = Math.abs(Math.sin(this.time * 5)) * 0.55;
      pose.heading = 0;
    }
    const swings = fighter.swing ?? 0;
    if (swings > (this.swings.get(fighter.id) ?? swings)) {
      this.sound('swing', pose.position);
    }
    this.swings.set(fighter.id, swings);
    const blow = combat.observe(fighter);
    if (blow) {
      this.impact(fighter, pose, blow);
    }
    combat.pose(pose, fighter.floored ?? false, dt);
    actor.react(fighter.health, dt);
    this.hearts.set(fighter.id, fighter.health);
    if (fighter.power && Math.random() < dt * 14) {
      this.puff(pose.position, GIFT, 1, 0.5, true);
    }
    if (action === 'HEAL' && Math.random() < dt * 14) {
      this.puff(pose.position, HEALING, 1, 0.5, true);
    }
    if (this.speedOf(actor) > 4 && Math.random() < dt * 12) {
      this.puff(pose.position, DUST, 1, 0.5);
    }
    this.crowd.add(pose);
    if (fighter.shield > 0) {
      this.shields.add(pose.position, 1.25, 0.95);
    }
    const { x, y, z } = pose.position;
    this.bars.add(x, y + 2.12, z, 1, fighter.health / 100, Math.min(1, fighter.shield / 60));
  }

  /** Contacto: los dos se detienen un instante, saltan chispas y, si es fuerte, tiembla la cámara. */
  private impact(fighter: FighterState, { position, heading }: CharacterPose, blow: Blow): void {
    const rival = fighter.hurtBy ? this.actors.find(fighter.hurtBy) : undefined;
    rival?.combat.connect(blow);
    const from = rival?.pose.position;
    // A la altura de la cara, en el lado por el que llega.
    const angle = from ? Math.atan2(from.x - position.x, from.z - position.z) : heading;
    const x = position.x + Math.sin(angle) * 0.4;
    const z = position.z + Math.cos(angle) * 0.4;
    const heavy = isHeavy(blow);
    const y = position.y + (heavy ? 1.05 : 1.35);
    this.particles.emit({
      x,
      y,
      z,
      color: SPARK,
      count: heavy ? 16 : 7,
      speed: heavy ? 6 : 3.6,
      rise: 2,
      size: heavy ? 0.34 : 0.24,
      life: 0.32,
      glow: true,
      spread: 0.06,
    });
    // Destello breve en el punto exacto.
    this.particles.emit({
      x,
      y,
      z,
      color: FLASH,
      count: 1,
      speed: 0,
      rise: 0,
      gravity: 0,
      size: heavy ? 2 : 1.2,
      life: 0.09,
      glow: true,
      spread: 0,
    });
    const lost = Math.round((this.hearts.get(fighter.id) ?? 100) - fighter.health);
    if (lost > 0) {
      this.damage.show(position.x, position.y + 2.5, position.z, lost, heavy);
    }
    this.sound(heavy ? 'smash' : 'jab', position);
    if (heavy) {
      this.waves.open(position.x, position.z, 1.9, SPARK);
      this.puff(position, DUST, 6, 2.6);
      const distance = Math.hypot(position.x - this.focus.x, position.z - this.focus.z);
      this.shake = Math.max(this.shake, 0.13 * Math.max(0, 1 - distance / SHAKE_RANGE));
    }
  }

  private speedOf(actor: ActorMotion): number {
    return actor.speed;
  }

  /** El servidor dice que está en el aire; el arco lo dibuja la pantalla. */
  private jumpHeight({ id, airborne }: FighterState, dt: number): number {
    const elapsed = this.jumps.get(id) ?? 0;
    if (!airborne && elapsed === 0) {
      return 0;
    }
    const next = elapsed + dt;
    if (next >= JUMP_SECONDS) {
      this.jumps.set(id, airborne ? 0.0001 : 0);
      return 0;
    }
    this.jumps.set(id, next);
    return Math.sin((next / JUMP_SECONDS) * Math.PI) * 1.35;
  }

  private puff(at: Vector3, color: Color, count: number, speed: number, glow = false): void {
    this.particles.emit({
      x: at.x,
      y: at.y + (glow ? 0.8 : 0.5),
      z: at.z,
      color,
      count,
      speed,
      rise: glow ? 2 : 1,
      gravity: glow ? -1 : 2,
      size: glow ? 0.26 : 0.42,
      life: 0.7,
      glow,
      spread: 0.35,
    });
  }

  /** Las cajas llegan del cielo en paracaídas invisible: basta con verlas caer. */
  private placeCrates(crates: readonly { id: number; x: number; z: number }[], dt: number): void {
    const shown = crates.slice(0, MAX_CRATES);
    shown.forEach(({ id, x, z }, i) => {
      const height = Math.max(0, (this.drops.get(id) ?? 18) - dt * 14);
      this.drops.set(id, height);
      this.dummy.position.set(x, height, z);
      this.dummy.rotation.y = id + this.time * 0.6;
      this.dummy.updateMatrix();
      this.crates.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.y = 0;
      this.dummy.updateMatrix();
      this.beams.setMatrixAt(i, this.dummy.matrix);
    });
    if (crates.length === 0) {
      this.drops.clear();
    }
    for (const mesh of [this.crates, this.beams]) {
      mesh.count = shown.length;
      mesh.visible = shown.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private bidFarewell(present: ReadonlySet<string>, dt: number): void {
    for (const actor of this.actors.prune(present)) {
      this.jumps.delete(actor.key);
      this.swings.delete(actor.key);
      this.hearts.delete(actor.key);
      this.sound('knockout', actor.pose.position);
      this.dying.push({ actor, left: FALL_SECONDS });
      this.puff(actor.pose.position, GONE, 14, 2.6);
    }
    for (const fallen of this.dying) {
      fallen.left -= dt;
      const progress = 1 - fallen.left / FALL_SECONDS;
      const { pose } = fallen.actor;
      pose.lying = Math.min(1, progress * 2.6);
      pose.stride = 0;
      pose.scale = Math.max(0.01, 1 - Math.max(0, progress - 0.6) * 2.5);
      this.crowd.add(pose);
    }
    while (this.dying.length > 0 && this.dying[0].left <= 0) {
      this.dying.shift();
    }
  }
}

const SPARK = new Color('#ffd070').multiplyScalar(1.5);
const FLASH = new Color('#fff4d8');
const DUST = new Color('#cdb58a');
const GONE = new Color('#e8f4ff');
const HEALING = new Color('#4aff8a');
const GIFT = new Color('#ffd23a');
