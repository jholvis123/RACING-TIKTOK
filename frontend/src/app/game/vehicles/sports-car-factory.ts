import { Color, Group, LOD, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';

import { VEHICLE } from '../config/scene-config';
import { createSportsCarGeometry, WHEEL_POSITIONS } from './sports-car-geometry';
import { VehicleModel, VehicleModelFactory, VehicleModelState } from './vehicle-model';

/** Comparte geometrías y materiales; cada coche solo añade sus mallas y su pintura. */
export class SportsCarFactory implements VehicleModelFactory {
  private readonly geometry = createSportsCarGeometry();
  private readonly glass = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.08,
    metalness: 0.9,
  });
  private readonly trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  private readonly lights = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly far = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

  create(color: string): VehicleModel {
    const paint = new MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.25 });
    const near = new Group();
    const body = new Mesh(this.geometry.paint, paint);
    body.castShadow = true;
    near.add(
      body,
      new Mesh(this.geometry.glass, this.glass),
      new Mesh(this.geometry.trim, this.trim),
      new Mesh(this.geometry.lights, this.lights),
    );
    const wheels = WHEEL_POSITIONS.map(({ x, z, front }) => {
      const mesh = new Mesh(this.geometry.wheel, this.trim);
      mesh.position.set(x, VEHICLE.wheelRadius, z);
      mesh.rotation.order = 'YXZ';
      near.add(mesh);
      return { mesh, front };
    });
    const far = new Group();
    far.add(new Mesh(this.geometry.paint, paint), new Mesh(this.geometry.farDetails, this.far));

    const root = new LOD();
    root.addLevel(near, 0);
    root.addLevel(far, VEHICLE.lowDetailDistance);
    return new SportsCar(root, paint, wheels);
  }

  dispose(): void {
    Object.values(this.geometry).forEach((geometry) => geometry.dispose());
    [this.glass, this.trim, this.lights, this.far].forEach((material) => material.dispose());
  }
}

class SportsCar implements VehicleModel {
  constructor(
    readonly root: LOD,
    private readonly paint: MeshStandardMaterial,
    private readonly wheels: readonly { readonly mesh: Mesh; readonly front: boolean }[],
  ) {
    paint.emissive = new Color(paint.color);
    paint.emissiveIntensity = 0;
  }

  update({ speed, steering, boostLevel }: VehicleModelState, dt: number): void {
    const spin = (speed / VEHICLE.wheelRadius) * dt;
    for (const { mesh, front } of this.wheels) {
      mesh.rotation.x = (mesh.rotation.x + spin) % (Math.PI * 2);
      mesh.rotation.y = front ? steering : 0;
    }
    this.paint.emissiveIntensity = boostLevel * 0.3;
  }

  dispose(): void {
    this.paint.dispose();
    this.root.removeFromParent();
  }
}
