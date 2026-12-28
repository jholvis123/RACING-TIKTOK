import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PointLight,
  Scene,
  Vector3,
} from 'three';

import { ChaseCamera } from '../camera/chase-camera';
import { RENDER, TRACK, TRAFFIC, TURBO, VEHICLE } from '../config/scene-config';
import { SparkParticles } from '../effects/spark-particles';
import { TurboAssets } from '../effects/turbo-assets';
import { FocusSelector } from '../state/focus-selector';
import { VisualRacer } from '../state/snapshot-interpolator';
import { CAR_BOX, labelBox, projectBox, selectLabels } from '../state/label-layout';
import { TrafficLayout } from '../state/traffic-layout';
import { buildScenery, HORIZON_COLOR, SUN_DIRECTION } from '../track/scenery-builder';
import { buildTrack } from '../track/track-builder';
import { createTrackFrame, TrackPath } from '../track/track-path';
import { RacerView } from '../vehicles/racer-view';
import { VehicleModelFactory } from '../vehicles/vehicle-model';
import { disposeTree } from './dispose';

const IDLE_SPEED = 9;

/** Contenido de la escena. No depende de WebGL, por lo que se puede probar sin navegador. */
export class RaceWorld {
  readonly scene = new Scene();
  readonly chase = new ChaseCamera();
  private readonly turboAssets = new TurboAssets();
  private readonly sparks = new SparkParticles(this.turboAssets.glowTexture);
  private readonly views = new Map<string, RacerView>();
  private readonly traffic: TrafficLayout;
  private readonly focus = new FocusSelector();
  private readonly sun = new DirectionalLight('#ffd0a0', 1.9);
  private readonly boostLight = new PointLight('#5cc4ff', 0, 16);
  private readonly idleFrame = createTrackFrame();
  private readonly sparkVelocity = new Vector3();
  private readonly sparkColor = new Color('#7fd4ff');
  private readonly sparkOrigin = new Vector3();
  private sparkDebt = 0;
  private idleDistance = 0;

  constructor(
    private readonly path: TrackPath,
    private readonly factory: VehicleModelFactory,
  ) {
    this.traffic = new TrafficLayout(path.length, TRAFFIC.carGap);
    this.scene.fog = new Fog(HORIZON_COLOR, 140, 1000);
    this.scene.add(buildTrack(path), buildScenery(path), this.sparks.points, this.boostLight);
    this.addLights();
  }

  get racerCount(): number {
    return this.views.size;
  }

  update(racers: readonly VisualRacer[], dt: number): void {
    this.syncViews(racers);
    const ranked = [...racers].sort((a, b) => b.distance - a.distance);
    const slots = this.traffic.arrange(
      ranked.map((racer) => ({ id: racer.state.id, distance: racer.distance })),
    );
    for (const { state, distance, speed } of racers) {
      const view = this.views.get(state.id);
      const slot = slots.get(state.id);
      if (view && slot) {
        view.update(this.path, { distance, speed, boosting: state.boosting }, slot, dt);
      }
    }
    this.emitSparks(dt);
    this.sparks.update(dt);
    this.followFocus(racers, dt);
    this.updateVisibility();
  }

  dispose(): void {
    this.views.forEach((view) => view.dispose());
    this.views.clear();
    this.sparks.dispose();
    this.turboAssets.dispose();
    this.factory.dispose();
    this.sun.dispose();
    disposeTree(this.scene);
    this.scene.clear();
  }

  private syncViews(racers: readonly VisualRacer[]): void {
    const present = new Set(racers.map((racer) => racer.state.id));
    for (const [id, view] of this.views) {
      if (!present.has(id)) {
        view.dispose();
        this.views.delete(id);
      }
    }
    for (const { state } of racers) {
      const existing = this.views.get(state.id);
      if (existing?.color === state.color && existing.username === state.username) {
        continue;
      }
      existing?.dispose();
      this.views.set(state.id, new RacerView(state, this.factory, this.turboAssets, this.scene));
    }
  }

  private followFocus(racers: readonly VisualRacer[], dt: number): void {
    const focusId = this.focus.update(
      racers.map((racer) => racer.state),
      dt,
    );
    const racer = racers.find((candidate) => candidate.state.id === focusId);
    const view = racer && this.views.get(racer.state.id);
    if (!racer || !view) {
      this.glideAlongTrack(dt);
      return;
    }
    this.chase.update(
      {
        id: racer.state.id,
        position: view.root.position,
        heading: view.heading,
        speed: racer.speed,
        boostLevel: view.boostLevel,
      },
      dt,
    );
    this.boostLight.position.copy(view.rear).setY(1.1);
    this.boostLight.intensity = view.boostLevel * 45;
    this.aimSun(view.root.position);
  }

  /** Sin corredores, recorre la pista despacio en lugar de mostrar una imagen fija. */
  private glideAlongTrack(dt: number): void {
    this.idleDistance += IDLE_SPEED * dt;
    this.path.frameAt(this.idleDistance, this.idleFrame);
    this.boostLight.intensity = 0;
    this.chase.update(
      {
        id: 'idle',
        position: this.idleFrame.position,
        heading: this.idleFrame.tangent,
        speed: IDLE_SPEED,
        boostLevel: 0,
      },
      dt,
    );
    this.aimSun(this.idleFrame.position);
  }

  private emitSparks(dt: number): void {
    this.sparkDebt += TURBO.particlesPerSecond * dt;
    const count = Math.floor(this.sparkDebt);
    this.sparkDebt -= count;
    if (count === 0) {
      return;
    }
    for (const view of this.views.values()) {
      if (view.boostLevel < 0.3) {
        continue;
      }
      this.sparkOrigin.copy(view.rear).setY(0.4);
      this.sparkVelocity.copy(view.heading).multiplyScalar(view.speed * TURBO.sparkInertia);
      for (let i = 0; i < count; i++) {
        this.sparks.emit(this.sparkOrigin, this.sparkVelocity, this.sparkColor);
      }
    }
  }

  /** Oculta lo que taparía la cámara y las etiquetas que pisarían a otro coche o etiqueta. */
  private updateVisibility(): void {
    const camera = this.chase.camera;
    camera.updateMatrixWorld();
    const visible: { view: RacerView; distance: number }[] = [];
    for (const view of this.views.values()) {
      const distance = view.root.position.distanceTo(camera.position);
      view.setVisible(distance > VEHICLE.hideDistance);
      view.showLabel(false);
      if (view.root.visible && distance < VEHICLE.labelDistance) {
        view.placeLabel(distance);
        visible.push({ view, distance });
      }
    }
    visible.sort((a, b) => a.distance - b.distance);
    const shown = selectLabels(
      visible.map(({ view }) => ({
        car: projectBox(view.root.position, CAR_BOX, camera),
        label: projectBox(view.root.position, labelBox(view.labelObject), camera),
      })),
    );
    visible.forEach(({ view, distance }, i) =>
      view.showLabel(shown[i] && distance > VEHICLE.labelMinDistance),
    );
  }

  private addLights(): void {
    const { shadowRange, shadowMapSize } = RENDER;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(shadowMapSize);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -shadowRange;
    shadowCamera.right = shadowCamera.top = shadowRange;
    shadowCamera.near = 1;
    shadowCamera.far = 220;
    this.scene.add(
      this.sun,
      this.sun.target,
      new HemisphereLight('#b9a6ff', '#4a3a48', 0.75),
      new AmbientLight('#ffffff', 0.15),
    );
  }

  private aimSun(center: Vector3): void {
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(SUN_DIRECTION, TRACK.barrierOffset * 9);
  }
}
