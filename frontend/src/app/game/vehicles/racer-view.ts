import { Color, Matrix4, Vector3 } from 'three';

import { RacerState } from '../../core/race-snapshot';
import { skidLevel } from '../audio/car-sound';
import { TRAFFIC, TURBO } from '../config/scene-config';
import { TrailSource } from '../effects/trails';
import { damp } from '../engine/math';
import { TrafficLayout, TrafficSlot } from '../state/traffic-layout';
import { createTrackFrame, TrackPath } from '../track/track-path';
import { NameLabel } from './name-label';
import { accentFor, GOLD_ACCENT, GOLD_PAINT, VehiclePose } from './vehicle-pose';

const REAR_OFFSET = 2.3;
/** Un retroceso mayor que esto es una carrera nueva, no movimiento. */
const RESTART_DISTANCE = 30;
/** Deceleración (m/s²) a partir de la que se encienden las luces de freno. */
const BRAKING_THRESHOLD = 4;
/** Radianes que el coche cruza la trasera al derrapar. */
const DRIFT_ANGLE = 0.2;
const JUMP_HEIGHT = 1.7;
/** Radianes por segundo de un trompo. */
const SPIN_RATE = 9;
const TURN = Math.PI * 2;
const UP = new Vector3(0, 1, 0);

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export interface RacerMotion {
  readonly distance: number;
  readonly speed: number;
  readonly boosting: boolean;
  readonly airborne?: boolean;
  readonly spinning?: boolean;
}

/** Movimiento suavizado de un jugador. No contiene mallas: de dibujarlo se ocupa la flota. */
export class RacerView implements VehiclePose, TrailSource {
  readonly base = new Matrix4();
  readonly position = new Vector3();
  readonly heading = new Vector3(0, 0, 1);
  readonly rear = new Vector3();
  readonly paint = new Color();
  readonly accent = new Color();
  label!: NameLabel;
  gold = 0;
  rolled = 0;
  steering = 0;
  roll = 0;
  pitch = 0;
  boost = 0;
  brake = 0;
  /** Derrape, entre 0 y 1. */
  skid = 0;
  speed = 0;
  rearDistance = 0;

  private readonly frame = createTrackFrame();
  private readonly left = new Vector3();
  private readonly nose = new Vector3();
  private yaw = 0;
  /** Metros sobre la pista durante un salto. */
  private lift = 0;
  private spin = 0;
  /** Separación lateral en cada uno de los últimos metros. */
  private readonly lateralHistory = new Float32Array(TURBO.trailLength + 2);
  private lateral = 0;
  private backOff = 0;
  private lastDistance: number | null = null;
  private historyDebt = 0;

  constructor(readonly identity: Pick<RacerState, 'id' | 'username' | 'color'>) {
    this.setGold(false);
  }

  /** Cambia la pintura y la etiqueta sin alterar el movimiento. */
  setGold(gold: boolean): void {
    const { username, color } = this.identity;
    this.gold = gold ? 1 : 0;
    this.paint.set(gold ? GOLD_PAINT : color);
    this.accent.copy(gold ? GOLD_ACCENT : accentFor(this.paint));
    this.label?.dispose();
    this.label = new NameLabel(username, color, gold);
  }

  get color(): Color {
    return this.paint;
  }

  matches({ username, color }: Pick<RacerState, 'username' | 'color'>): boolean {
    return this.identity.username === username && this.identity.color === color;
  }

  lateralAt(meters: number): number {
    return this.lateralHistory[Math.min(this.lateralHistory.length - 1, Math.floor(meters))];
  }

  update(path: TrackPath, motion: RacerMotion, slot: TrafficSlot, dt: number): void {
    const previousLateral = this.lateral;
    this.moveToSlot(slot, motion.distance, dt);
    const distance = motion.distance - this.backOff;
    path.frameAt(distance, this.frame);
    this.rearDistance = distance - REAR_OFFSET;
    this.rolled += motion.speed * dt;
    this.recordLateral(motion.speed * dt);

    const drift = dt > 0 ? (this.lateral - previousLateral) / dt : 0;
    const slide = clamp(drift / Math.max(motion.speed, 12), 0.22);
    const curvature = path.curvatureAt(distance);
    this.skid = damp(this.skid, skidLevel(motion.speed, curvature), 7, dt);
    this.yaw = damp(this.yaw, Math.sign(curvature) * this.skid * DRIFT_ANGLE, 5, dt);
    this.lift = damp(this.lift, motion.airborne ? JUMP_HEIGHT : 0, motion.airborne ? 6 : 9, dt);
    this.spin = motion.spinning ? this.spin + SPIN_RATE * dt : damp(this.spin % TURN, 0, 6, dt);
    this.place(slide);
    // Al derrapar se contravolantea.
    this.steering = clamp(curvature * 6 - slide * 2 - this.yaw * 1.5, 0.4);
    this.updateBody(motion, curvature, slide, dt);
  }

  dispose(): void {
    this.label.dispose();
  }

  private place(slide: number): void {
    const { position, tangent, right } = this.frame;
    this.position.copy(position).addScaledVector(right, this.lateral);
    this.position.y += this.lift;
    this.heading.copy(tangent).addScaledVector(right, slide).normalize();
    // La cámara sigue el rumbo; el morro apunta al interior de la curva.
    this.nose.copy(this.heading).applyAxisAngle(UP, this.yaw + this.spin);
    this.left.crossVectors(UP, this.nose);
    this.base.makeBasis(this.left, UP, this.nose).setPosition(this.position);
    this.rear.copy(this.position).addScaledVector(this.nose, -REAR_OFFSET);
  }

  private updateBody(motion: RacerMotion, curvature: number, slide: number, dt: number): void {
    const acceleration = dt > 0 ? (motion.speed - this.speed) / dt : 0;
    this.speed = motion.speed;
    this.boost = damp(this.boost, motion.boosting ? 1 : 0, motion.boosting ? 8 : 4, dt);
    this.brake = damp(this.brake, acceleration < -BRAKING_THRESHOLD ? 1 : 0, 9, dt);
    const lean = clamp(curvature * motion.speed ** 2 * 0.0011 + slide * 0.35, 0.05);
    this.roll = damp(this.roll, -lean, 5, dt);
    this.pitch = damp(this.pitch, this.brake * 0.012 - this.boost * 0.016, 5, dt);
  }

  private moveToSlot(slot: TrafficSlot, distance: number, dt: number): void {
    const target = TrafficLayout.lateralOffset(slot.lane);
    const restarted = this.lastDistance === null || distance < this.lastDistance - RESTART_DISTANCE;
    this.lastDistance = distance;
    if (restarted) {
      this.lateral = target;
      this.backOff = slot.backOff;
      this.lateralHistory.fill(target);
      return;
    }
    this.lateral = damp(this.lateral, target, TRAFFIC.lateralRate, dt);
    this.backOff = damp(this.backOff, slot.backOff, TRAFFIC.backOffRate, dt);
  }

  private recordLateral(traveled: number): void {
    this.historyDebt += traveled;
    const steps = Math.min(this.lateralHistory.length, Math.floor(this.historyDebt));
    this.historyDebt -= Math.floor(this.historyDebt);
    this.lateralHistory.copyWithin(steps, 0);
    this.lateralHistory.fill(this.lateral, 0, Math.max(1, steps));
  }
}
