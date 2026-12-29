import {
  DirectionalLight,
  FogExp2,
  Frustum,
  HemisphereLight,
  Matrix4,
  Mesh,
  Scene,
  Sphere,
  Vector3,
} from 'three';

import { TrackItemState } from '../../core/race-snapshot';
import { SoundSource } from '../audio/car-sound';
import { ChaseCamera } from '../camera/chase-camera';
import { RENDER, TRAFFIC, VEHICLE } from '../config/scene-config';
import { Shields } from '../effects/shields';
import { SparkEmitter } from '../effects/spark-emitter';
import { Trails } from '../effects/trails';
import { FocusSelector } from '../state/focus-selector';
import { CAR_BOX, projectBox, selectLabels } from '../state/label-layout';
import { VisualRacer } from '../state/snapshot-interpolator';
import { TrafficLayout } from '../state/traffic-layout';
import { Theme } from '../theme/theme';
import { createThemeUniforms, ThemeUniforms } from '../theme/theme-uniforms';
import { CircuitId } from '../track/circuit';
import { buildScenery } from '../track/scenery-builder';
import { createSky } from '../track/sky';
import { buildTrack } from '../track/track-builder';
import { TrackItemsView } from '../track/track-items';
import { createTrackFrame, TrackPath } from '../track/track-path';
import { RacerView } from '../vehicles/racer-view';
import { VehicleFleet } from '../vehicles/vehicle-fleet';
import { disposeTree } from './dispose';
import { aimSunLight, createSunLight } from './sun-light';

const IDLE_SPEED = 9;
/** Radio que incluye el coche y la sombra que proyecta al entrar en cuadro. */
const CAR_RADIUS = 5;

interface VisibleRacer {
  readonly view: RacerView;
  readonly distance: number;
}

/** Contenido de la escena. No depende de WebGL, por lo que se puede probar sin navegador. */
export class RaceWorld {
  readonly scene = new Scene();
  /** Etiquetas: se dibujan aparte, sin los efectos que les restarían nitidez. */
  readonly overlay = new Scene();
  readonly chase = new ChaseCamera();
  readonly uniforms: ThemeUniforms;
  private readonly sky: Mesh;
  private readonly fleet: VehicleFleet;
  private readonly trails: Trails;
  private readonly sparks = new SparkEmitter();
  private readonly views = new Map<string, RacerView>();
  private readonly traffic: TrafficLayout;
  private readonly focus = new FocusSelector();
  private readonly items: TrackItemsView;
  private readonly shields = new Shields();
  private readonly sun: DirectionalLight;
  private readonly idleFrame = createTrackFrame();
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly bounds = new Sphere(new Vector3(), CAR_RADIUS);
  /** Corredor al que debe seguir la cámara, por decisión del servidor. */
  spotlightId: string | null = null;
  private readonly projected = new Vector3();
  private focusedId: string | null = null;
  private idleDistance = 0;
  private focusedBoost = 0;

  constructor(
    private readonly path: TrackPath,
    theme: Theme,
    circuit: CircuitId = 'nocturno',
  ) {
    this.uniforms = createThemeUniforms(theme);
    this.sky = createSky(this.uniforms);
    this.fleet = new VehicleFleet(this.uniforms);
    this.trails = new Trails(path);
    this.traffic = new TrafficLayout(path.length, TRAFFIC.carGap);
    this.items = new TrackItemsView(path, this.uniforms);
    this.sun = createSunLight(theme, RENDER.shadowRange, RENDER.shadowMapSize);
    this.scene.fog = new FogExp2(theme.fog, theme.fogDensity);
    this.scene.environmentIntensity = theme.reflections;
    this.scene.add(
      this.sky,
      buildTrack(path, this.uniforms),
      buildScenery(path, this.uniforms, circuit),
      this.items.group,
      this.shields.mesh,
      this.fleet.group,
      this.trails.mesh,
      this.sparks.points,
      this.sun,
      this.sun.target,
      new HemisphereLight(theme.hemisphereSky, theme.hemisphereGround, theme.hemisphereIntensity),
    );
  }

  get racerCount(): number {
    return this.views.size;
  }

  /** Coches dibujados en el último fotograma, por nivel de detalle. */
  get drawnVehicles(): { near: number; far: number } {
    return this.fleet.drawn;
  }

  /** Turbo del coche que sigue la cámara, entre 0 y 1. */
  get boostLevel(): number {
    return this.focusedBoost;
  }

  /** Coches que suenan: primero el que sigue la cámara y luego los más cercanos a ella. */
  get soundSources(): SoundSource[] {
    const { camera } = this.chase;
    return [...this.views.values()]
      .map((view) => ({
        id: view.identity.id,
        speed: view.speed,
        boost: view.boost,
        skid: view.skid,
        distance: view.position.distanceTo(camera.position),
        // Coordenadas de la cámara: sirven también para los coches que quedan detrás.
        pan: this.projected.copy(view.position).applyMatrix4(camera.matrixWorldInverse).x / 12,
      }))
      .sort(
        (a, b) =>
          Number(b.id === this.focusedId) - Number(a.id === this.focusedId) ||
          a.distance - b.distance,
      );
  }

  update(racers: readonly VisualRacer[], dt: number, items: readonly TrackItemState[] = []): void {
    this.uniforms.uTime.value += dt;
    this.items.update(items, dt);
    this.syncViews(racers);
    this.moveRacers(racers, dt);
    this.followFocus(racers, dt);
    this.sky.position.copy(this.chase.camera.position);
    const visible = this.findVisible();
    this.drawVehicles(visible, dt);
    this.shields.begin();
    for (const { state } of racers) {
      const view = state.shield ? this.views.get(state.id) : undefined;
      if (view) {
        this.shields.add(view.position, 2.7, 0.7);
      }
    }
    this.shields.commit(dt);
    this.placeLabels(visible);
    this.sparks.update(this.views.values(), dt);
  }

  dispose(): void {
    this.views.forEach((view) => view.dispose());
    this.views.clear();
    this.sparks.dispose();
    this.trails.dispose();
    this.fleet.dispose();
    this.items.dispose();
    this.shields.dispose();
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
      const view = existing?.matches(state) ? existing : new RacerView(state);
      const isNew = view !== existing;
      if (isNew) {
        existing?.dispose();
        this.views.set(state.id, view);
      }
      if (view.gold !== Number(state.gold)) {
        view.setGold(state.gold);
      } else if (!isNew) {
        continue;
      }
      this.overlay.add(view.label.sprite);
    }
  }

  private moveRacers(racers: readonly VisualRacer[], dt: number): void {
    const ranked = [...racers].sort((a, b) => b.distance - a.distance);
    const slots = this.traffic.arrange(
      ranked.map(({ state, distance }) => ({ id: state.id, distance, lane: state.lane })),
    );
    for (const { state, distance, speed } of racers) {
      const slot = slots.get(state.id);
      if (slot) {
        const motion = {
          distance,
          speed,
          boosting: state.boosting,
          airborne: state.airborne,
          spinning: state.spinning,
        };
        this.views.get(state.id)?.update(this.path, motion, slot, dt);
      }
    }
  }

  private followFocus(racers: readonly VisualRacer[], dt: number): void {
    const focusId = this.focus.update(
      racers.map((racer) => racer.state),
      dt,
      this.spotlightId,
    );
    this.focusedId = focusId;
    const view = focusId === null ? undefined : this.views.get(focusId);
    if (!view) {
      this.glideAlongTrack(dt);
      return;
    }
    this.focusedBoost = view.boost;
    this.chase.update(
      {
        id: view.identity.id,
        position: view.position,
        heading: view.heading,
        speed: view.speed,
        boostLevel: view.boost,
      },
      dt,
    );
    this.aimSun(view.position, view.heading);
  }

  /** Sin corredores, recorre la pista despacio en lugar de mostrar una imagen fija. */
  private glideAlongTrack(dt: number): void {
    this.focusedBoost = 0;
    this.idleDistance += IDLE_SPEED * dt;
    const { position, tangent } = this.path.frameAt(this.idleDistance, this.idleFrame);
    this.chase.update(
      { id: 'idle', position, heading: tangent, speed: IDLE_SPEED, boostLevel: 0 },
      dt,
    );
    this.aimSun(position, tangent);
  }

  /** Coches dentro de cámara, del más cercano al más lejano. */
  private findVisible(): VisibleRacer[] {
    const { camera } = this.chase;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    return [...this.views.values()]
      .map((view) => ({ view, distance: view.position.distanceTo(camera.position) }))
      .filter(({ view, distance }) => {
        this.bounds.center.copy(view.position);
        return distance > VEHICLE.hideDistance && this.frustum.intersectsSphere(this.bounds);
      })
      .sort((a, b) => a.distance - b.distance);
  }

  private drawVehicles(visible: readonly VisibleRacer[], dt: number): void {
    this.fleet.begin();
    this.trails.begin();
    for (const { view, distance } of visible) {
      this.fleet.add(view, distance < VEHICLE.lowDetailDistance);
      this.trails.add(view);
    }
    this.fleet.commit(dt);
    this.trails.commit();
  }

  /** Muestra solo las etiquetas que caben enteras y no pisan otro coche ni otra etiqueta. */
  private placeLabels(visible: readonly VisibleRacer[]): void {
    this.views.forEach(({ label }) => (label.sprite.visible = false));
    const { camera } = this.chase;
    const candidates = visible.filter(({ distance }) => distance < VEHICLE.labelDistance);
    candidates.forEach(({ view, distance }) => view.label.place(view.position, distance));
    const shown = selectLabels(
      candidates.map(({ view }) => ({
        car: projectBox(view.position, CAR_BOX, camera),
        label: projectBox(view.position, view.label.box, camera),
      })),
    );
    candidates.forEach(({ view, distance }, i) => {
      view.label.sprite.visible = shown[i] && distance > VEHICLE.labelMinDistance;
    });
  }

  private aimSun({ x, z }: Vector3, heading: Vector3): void {
    aimSunLight(this.sun, this.uniforms.uSun.value, x + heading.x * 12, z + heading.z * 12);
  }
}
