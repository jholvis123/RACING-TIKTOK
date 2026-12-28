import { Group, Object3D, Vector3 } from 'three';

import { RacerState } from '../../core/race-snapshot';
import { TRAFFIC } from '../config/scene-config';
import { TurboAssets } from '../effects/turbo-assets';
import { TurboEffect } from '../effects/turbo-effect';
import { damp } from '../engine/math';
import { TrafficLayout, TrafficSlot } from '../state/traffic-layout';
import { createTrackFrame, TrackPath } from '../track/track-path';
import { NameLabel } from './name-label';
import { VehicleModel, VehicleModelFactory } from './vehicle-model';

const REAR_OFFSET = 2.3;
/** Un retroceso mayor que esto es una carrera nueva, no movimiento. */
const RESTART_DISTANCE = 30;

/** Representación en escena de un jugador: coche, etiqueta y turbo propios. */
export class RacerView {
  readonly root = new Group();
  readonly heading = new Vector3(0, 0, 1);
  readonly rear = new Vector3();
  readonly color: string;
  readonly username: string;
  private readonly model: VehicleModel;
  private readonly label: NameLabel;
  private readonly turbo: TurboEffect;
  private readonly frame = createTrackFrame();
  private lateral = 0;
  private backOff = 0;
  private lastDistance: number | null = null;
  private lastSpeed = 0;
  private pitch = 0;

  constructor(
    readonly state: Pick<RacerState, 'id' | 'username' | 'color'>,
    factory: VehicleModelFactory,
    turboAssets: TurboAssets,
    private readonly world: Object3D,
  ) {
    this.color = state.color;
    this.username = state.username;
    this.model = factory.create(state.color);
    this.label = new NameLabel(state.username, state.color);
    this.root.name = `racer:${state.id}`;
    this.root.add(this.model.root, this.label.sprite);
    this.turbo = new TurboEffect(turboAssets, state.color, this.model.root, world);
    world.add(this.root);
  }

  get boostLevel(): number {
    return this.turbo.level;
  }

  get speed(): number {
    return this.lastSpeed;
  }

  update(
    path: TrackPath,
    motion: { distance: number; speed: number; boosting: boolean },
    slot: TrafficSlot,
    dt: number,
  ): void {
    const lateralBefore = this.lateral;
    this.moveToSlot(slot, motion.distance, dt);

    const distance = motion.distance - this.backOff;
    path.frameAt(distance, this.frame);
    this.root.position
      .copy(this.frame.position)
      .addScaledVector(this.frame.right, this.lateral)
      .setY(0.03);

    const curvature = path.curvatureAt(distance);
    const drift = dt > 0 ? (this.lateral - lateralBefore) / dt : 0;
    const slide = Math.max(-0.22, Math.min(0.22, drift / Math.max(motion.speed, 12)));
    this.heading.copy(this.frame.tangent).addScaledVector(this.frame.right, slide).normalize();
    this.root.rotation.y = Math.atan2(this.heading.x, this.heading.z);
    this.leanBody(motion.speed, curvature, dt);

    this.rear.copy(this.root.position).addScaledVector(this.heading, -REAR_OFFSET);
    this.turbo.update(motion.boosting, this.rear, this.frame.right, dt);
    const steering = Math.max(-0.4, Math.min(0.4, curvature * 9 - slide));
    this.model.update({ speed: motion.speed, steering, boostLevel: this.turbo.level }, dt);
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
    this.turbo.setTrailVisible(visible);
  }

  get labelObject(): Object3D {
    return this.label.sprite;
  }

  placeLabel(cameraDistance: number): void {
    this.label.place(cameraDistance);
  }

  showLabel(visible: boolean): void {
    this.label.sprite.visible = visible;
  }

  dispose(): void {
    this.turbo.dispose();
    this.label.dispose();
    this.model.dispose();
    this.world.remove(this.root);
  }

  private moveToSlot(slot: TrafficSlot, distance: number, dt: number): void {
    const targetLateral = TrafficLayout.lateralOffset(slot.lane);
    const restarted = this.lastDistance === null || distance < this.lastDistance - RESTART_DISTANCE;
    this.lateral = restarted
      ? targetLateral
      : damp(this.lateral, targetLateral, TRAFFIC.lateralRate, dt);
    this.backOff = restarted
      ? slot.backOff
      : damp(this.backOff, slot.backOff, TRAFFIC.backOffRate, dt);
    this.lastDistance = distance;
  }

  /** Balanceo de la carrocería: cabecea al acelerar o frenar y se inclina en curva. */
  private leanBody(speed: number, curvature: number, dt: number): void {
    const acceleration = dt > 0 ? (speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = speed;
    const wantedPitch = Math.max(-0.025, Math.min(0.025, -acceleration * 0.0016));
    this.pitch = damp(this.pitch, wantedPitch, 6, dt);
    this.model.root.rotation.x = this.pitch;
    this.model.root.rotation.z = Math.max(
      -0.04,
      Math.min(0.04, -curvature * speed * speed * 0.0012),
    );
  }
}
