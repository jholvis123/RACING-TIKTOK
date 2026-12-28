import { Group, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three';

import { damp } from '../engine/math';
import { EXHAUST_POSITIONS } from '../vehicles/sports-car-geometry';
import { Trail } from './trail';
import { TurboAssets } from './turbo-assets';

const FLASH_SECONDS = 0.55;
/** La onda no debe invadir los carriles vecinos. */
const MAX_RING_GROWTH = 1;

/** Llamas, resplandor bajo el coche, onda de activación y estela de un vehículo. */
export class TurboEffect {
  private readonly attached = new Group();
  private readonly flames: Mesh[] = [];
  private readonly glow: MeshBasicMaterial;
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly ring: Mesh;
  private readonly trail: Trail;
  private active = false;
  private flash = 0;
  private time = 0;
  private currentLevel = 0;

  constructor(assets: TurboAssets, color: string, vehicle: Object3D, world: Object3D) {
    for (const { x, y, z } of EXHAUST_POSITIONS) {
      const flame = new Mesh(assets.flameGeometry, assets.flameMaterial);
      const core = new Mesh(assets.flameGeometry, assets.coreMaterial);
      core.scale.set(0.5, 0.5, 0.55);
      flame.add(core);
      flame.position.set(x, y, z);
      this.flames.push(flame);
    }
    this.glow = assets.additive(color, 0);
    this.glow.map = assets.glowTexture;
    const glowMesh = new Mesh(assets.glowGeometry, this.glow);
    glowMesh.position.y = 0.07;
    this.ringMaterial = assets.additive('#bfeaff', 0);
    this.ring = new Mesh(assets.ringGeometry, this.ringMaterial);
    this.ring.position.set(0, 0.8, -2.4);
    this.attached.add(...this.flames, glowMesh, this.ring);
    this.attached.visible = false;
    vehicle.add(this.attached);
    this.trail = new Trail(color, assets.additive('#ffffff', 1));
    world.add(this.trail.mesh);
  }

  /** Intensidad visual entre 0 y 1, suavizada. */
  get level(): number {
    return this.currentLevel;
  }

  update(boosting: boolean, rear: Vector3, right: Vector3, dt: number): void {
    if (boosting && !this.active) {
      this.flash = FLASH_SECONDS;
    }
    this.active = boosting;
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.currentLevel = damp(this.currentLevel, boosting ? 1 : 0, boosting ? 10 : 4, dt);
    this.attached.visible = this.currentLevel > 0.01;
    if (this.attached.visible) {
      this.animate();
    }
    this.trail.update(rear, right, this.currentLevel);
  }

  /** La estela vive fuera del coche, así que hay que ocultarla aparte. */
  setTrailVisible(visible: boolean): void {
    this.trail.mesh.visible &&= visible;
  }

  dispose(): void {
    this.trail.dispose();
    this.glow.dispose();
    this.ringMaterial.dispose();
    this.attached.removeFromParent();
  }

  private animate(): void {
    this.flames.forEach((flame, i) => {
      const flicker = 0.85 + 0.15 * Math.sin(this.time * 55 + i * 2);
      const width = 0.8 + 1.1 * this.currentLevel;
      flame.scale.set(width, width, 2.6 * this.currentLevel * flicker + 0.01);
    });
    this.glow.opacity = this.currentLevel;
    const progress = 1 - this.flash / FLASH_SECONDS;
    this.ring.scale.setScalar(0.4 + progress * MAX_RING_GROWTH);
    this.ringMaterial.opacity = (1 - progress) * 0.85;
  }
}
