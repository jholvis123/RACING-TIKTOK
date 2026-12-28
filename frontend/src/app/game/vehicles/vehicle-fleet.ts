import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';

import { DRAW_ORDER, VEHICLE } from '../config/scene-config';
import { createFlames } from '../effects/flames';
import { createGroundGlow } from '../effects/ground-glow';
import { ThemeUniforms } from '../theme/theme-uniforms';
import { createCarGeometry } from './car/car-geometry';
import { WHEELS } from './car/wheel';
import { createCarMaterial } from './car-material';
import { InstanceAttributes } from './instance-attributes';
import { VehiclePose } from './vehicle-pose';

/**
 * Dibuja todos los coches con unas pocas mallas instanciadas. En cada fotograma se
 * vuelcan solo los visibles: entrar o salir de la carrera no crea ni destruye recursos.
 */
export class VehicleFleet {
  readonly group = new Group();
  private readonly nearAttributes = new InstanceAttributes(VEHICLE.maxDetailed);
  private readonly wheelAttributes = new InstanceAttributes(VEHICLE.maxDetailed * WHEELS.length);
  private readonly farAttributes = new InstanceAttributes(VEHICLE.maxVisible);
  private readonly bodies: InstancedMesh;
  private readonly wheels: InstancedMesh;
  private readonly far: InstancedMesh;
  private readonly glow: InstancedMesh;
  private readonly flames: InstancedMesh;
  private readonly flameTime = { value: 0 };
  private readonly matrix = new Matrix4();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private nearCount = 0;
  private farCount = 0;

  constructor(uniforms: ThemeUniforms) {
    const geometry = createCarGeometry();
    const { maxDetailed, maxVisible } = VEHICLE;
    this.bodies = instanced(
      geometry.body,
      createCarMaterial('body', uniforms),
      this.nearAttributes,
      maxDetailed,
    );
    this.wheels = instanced(
      geometry.wheel,
      createCarMaterial('wheel', uniforms),
      this.wheelAttributes,
      maxDetailed * WHEELS.length,
    );
    this.far = instanced(
      geometry.far,
      createCarMaterial('far', uniforms),
      this.farAttributes,
      maxVisible,
    );
    const glow = createGroundGlow(uniforms);
    const flames = createFlames(this.flameTime);
    this.glow = instanced(glow.geometry, glow.material, this.nearAttributes, maxDetailed);
    this.flames = instanced(flames.geometry, flames.material, this.nearAttributes, maxDetailed);
    this.flames.instanceMatrix = this.glow.instanceMatrix; // Ambos usan la base del coche.
    this.bodies.name = 'vehicle-bodies';
    this.far.name = 'vehicle-far';
    [this.bodies, this.wheels, this.far].forEach((mesh) => (mesh.renderOrder = DRAW_ORDER.cars));
    this.glow.renderOrder = 2;
    this.flames.renderOrder = 6;
    this.bodies.castShadow = this.wheels.castShadow = true;
    this.bodies.receiveShadow = this.wheels.receiveShadow = true;
    this.group.add(...this.meshes);
  }

  get drawn(): { near: number; far: number } {
    return { near: this.nearCount, far: this.farCount };
  }

  begin(): void {
    this.nearCount = this.farCount = 0;
  }

  /** Conviene añadir primero los más cercanos: las plazas con detalle son limitadas. */
  add(pose: VehiclePose, detailed: boolean): void {
    if (detailed && this.nearCount < VEHICLE.maxDetailed) {
      this.addDetailed(this.nearCount++, pose);
    } else if (this.farCount < VEHICLE.maxVisible) {
      this.farAttributes.write(this.farCount, pose);
      this.far.setMatrixAt(this.farCount++, pose.base);
    }
  }

  commit(dt: number): void {
    this.flameTime.value += dt;
    setCount(this.bodies, this.nearCount);
    setCount(this.wheels, this.nearCount * WHEELS.length);
    setCount(this.glow, this.nearCount);
    setCount(this.flames, this.nearCount);
    setCount(this.far, this.farCount);
    [this.nearAttributes, this.wheelAttributes, this.farAttributes].forEach((a) => a.commit());
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }

  private get meshes(): InstancedMesh[] {
    return [this.bodies, this.wheels, this.far, this.glow, this.flames];
  }

  private addDetailed(index: number, pose: VehiclePose): void {
    this.nearAttributes.write(index, pose);
    this.glow.setMatrixAt(index, pose.base);
    // Solo la carrocería se balancea; las ruedas siguen en el suelo.
    this.euler.set(pose.pitch, 0, pose.roll);
    this.matrix.makeRotationFromEuler(this.euler).premultiply(pose.base);
    this.bodies.setMatrixAt(index, this.matrix);

    WHEELS.forEach((wheel, i) => {
      const slot = index * WHEELS.length + i;
      const mirrored = wheel.x < 0;
      const spin = (mirrored ? -pose.rolled : pose.rolled) / wheel.radius;
      this.euler.set(spin, (wheel.front ? pose.steering : 0) + (mirrored ? Math.PI : 0), 0);
      this.matrix
        .compose(
          this.position.set(wheel.x, wheel.y, wheel.z),
          this.rotation.setFromEuler(this.euler),
          this.scale.set(wheel.width, wheel.radius, wheel.radius),
        )
        .premultiply(pose.base);
      this.wheels.setMatrixAt(slot, this.matrix);
      this.wheelAttributes.write(slot, pose);
    });
  }
}

function instanced(
  geometry: BufferGeometry,
  material: Material,
  attributes: InstanceAttributes,
  capacity: number,
): InstancedMesh {
  attributes.attachTo(geometry);
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false; // La escena ya descarta los coches fuera de cámara.
  setCount(mesh, 0);
  return mesh;
}

function setCount(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
}
