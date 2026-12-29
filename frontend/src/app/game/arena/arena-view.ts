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

import { ArcadeSnapshot, FighterState } from '../../core/arcade-snapshot';
import { ActorMotion } from '../arcade/actor-motion';
import { LabelledActor } from '../arcade/actor-labels';
import { ArcadeStage } from '../arcade/arcade-stage';
import { Outfit } from '../arcade/crowd';
import { damp } from '../engine/math';
import { Theme } from '../theme/theme';
import { box, mergeAll } from '../track/geometry';
import { HazardsView } from './hazards-view';
import { buildIsland } from './island';
import { Zone } from './zone';

const FALL_SECONDS = 1.1;
const JUMP_SECONDS = 0.7;
const MAX_CRATES = 12;
/** Segundos con el mismo protagonista. */
const HOLD_SECONDS = 6.5;

const ISLANDER: Outfit = { accessories: [{ part: 'club', on: 'hand', color: new Color('#fff') }] };
const CHAMPION: Outfit = {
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
  private readonly target = new Vector3();
  private readonly eye = new Vector3(0, 40, 60);
  private readonly drops = new Map<number, number>();
  private angle = 0.4;
  private distance = 40;
  private focusId: string | null = null;
  private focusLeft = 0;

  constructor(theme: Theme) {
    super(theme, { capacity: 230, fov: 48, shadowRange: 30 });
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
  }

  protected moveCamera(state: ArcadeSnapshot | null, dt: number): void {
    const isRunning = state?.status === 'RUNNING';
    const zone = state?.arena?.zone ?? { x: 0, z: 0, radius: 44 };
    this.chooseFocus(state, dt);
    const hero = this.focusId === null ? undefined : this.actors.find(this.focusId);
    const { x, z } = hero?.pose.position ?? zone;
    this.target.x = damp(this.target.x, x, 2.4, dt);
    this.target.z = damp(this.target.z, z, 2.4, dt);
    // Plano general al esperar y de cerca cuando quedan pocos.
    const wanted = isRunning ? Math.max(13, Math.min(23, 11 + zone.radius * 0.36)) : 27;
    this.distance = damp(this.distance, wanted, 1.2, dt);
    this.angle += dt * (isRunning ? 0.05 : 0.12);
    this.eye.set(
      this.target.x + Math.sin(this.angle) * this.distance,
      this.distance * 0.72,
      this.target.z + Math.cos(this.angle) * this.distance,
    );
    this.camera.position.copy(this.eye);
    // Por debajo del protagonista: así queda en la parte alta, libre del chat.
    this.camera.lookAt(
      this.target.x + Math.sin(this.angle) * 2.5,
      0,
      this.target.z + Math.cos(this.angle) * 2.5,
    );
    this.aimSun(this.target.x, this.target.z);
  }

  protected labelled(state: ArcadeSnapshot): LabelledActor[] {
    const { x, z } = this.target;
    return state.fighters
      .filter((f) => f.status !== 'OUT')
      .map((f) => ({ f, distance: Math.hypot(f.x - x, f.z - z) }))
      .sort((a, b) => a.distance - b.distance + (Number(b.f.power) - Number(a.f.power)) * 20)
      .map(({ f }) => this.labelFor(f, 2.3))
      .filter((label) => label !== null);
  }

  private chooseFocus(state: ArcadeSnapshot | null, dt: number): void {
    this.focusLeft -= dt;
    const alive = state?.fighters.filter((f) => f.status === 'ALIVE') ?? [];
    const isPresent = alive.some((f) => f.id === this.focusId);
    if (isPresent && this.focusLeft > 0) {
      return;
    }
    this.focusLeft = HOLD_SECONDS;
    // Primero quien acaba de recibir un regalo; después, quien está en acción. Nunca dos veces igual.
    const interest = (f: FighterState) =>
      Number(f.power) * 6 +
      Number(!f.bot) * 3 +
      Number(f.action === 'ATTACK') * 2 +
      Number(f.health < 45) * 1.5 +
      Math.random() * 2 -
      Number(f.id === this.focusId && alive.length > 1) * 8;
    this.focusId = alive.length
      ? alive.reduce((a, b) => (interest(b) > interest(a) ? b : a)).id
      : null;
  }

  private drawIslander(fighter: FighterState, isChampion: boolean, dt: number): void {
    const actor = this.actors.get(fighter.id);
    if (!actor.follow(this.motion, dt)) {
      return;
    }
    const { pose } = actor;
    const { action } = fighter;
    pose.look = fighter.look;
    pose.shirt.set(fighter.color);
    pose.outfit = isChampion ? CHAMPION : ISLANDER;
    pose.position.y = this.jumpHeight(fighter, dt);
    pose.crouch = damp(pose.crouch, fighter.hidden || action === 'DEFEND' ? 1 : 0, 9, dt);
    pose.strike = action === 'ATTACK' ? (this.time * 2.4 + actor.offset) % 1 : 0;
    const isUp = isChampion || fighter.airborne;
    pose.aim = damp(pose.aim, isUp ? 1.7 : action === 'ATTACK' ? 0.5 : 0, 8, dt);
    if (isChampion) {
      pose.position.y = Math.abs(Math.sin(this.time * 5)) * 0.55;
      pose.heading = this.angle;
    }
    if (actor.react(fighter.health, dt)) {
      this.puff(pose.position, HIT, 5, 2.4);
    }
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

const HIT = new Color('#ffe08a');
const DUST = new Color('#cdb58a');
const GONE = new Color('#e8f4ff');
const HEALING = new Color('#4aff8a');
const GIFT = new Color('#ffd23a');
