import { BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute } from 'three';

import { VehiclePose } from './vehicle-pose';

/** Color y estado de cada instancia, compartibles entre las mallas de una misma flota. */
export class InstanceAttributes {
  private readonly color: InstancedBufferAttribute;
  private readonly accent: InstancedBufferAttribute;
  private readonly state: InstancedBufferAttribute;

  constructor(capacity: number) {
    const create = (size: number) =>
      new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(
        DynamicDrawUsage,
      );
    this.color = create(3);
    this.accent = create(3);
    this.state = create(3);
  }

  attachTo(geometry: BufferGeometry): void {
    geometry.setAttribute('iColor', this.color);
    geometry.setAttribute('iAccent', this.accent);
    geometry.setAttribute('iState', this.state);
  }

  write(index: number, { paint, accent, boost, brake, gold }: VehiclePose): void {
    this.color.setXYZ(index, paint.r, paint.g, paint.b);
    this.accent.setXYZ(index, accent.r, accent.g, accent.b);
    this.state.setXYZ(index, boost, brake, gold);
  }

  commit(): void {
    this.color.needsUpdate = this.accent.needsUpdate = this.state.needsUpdate = true;
  }
}
