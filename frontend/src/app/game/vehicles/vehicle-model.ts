import { Object3D } from 'three';

/** Aspecto de un coche. Permite sustituir el modelo procedural por uno GLTF/GLB. */
export interface VehicleModel {
  readonly root: Object3D;
  update(state: VehicleModelState, dt: number): void;
  /** Libera solo lo propio de este coche; lo compartido pertenece a la fábrica. */
  dispose(): void;
}

export interface VehicleModelState {
  readonly speed: number;
  /** Radianes; positivo a la izquierda. */
  readonly steering: number;
  readonly boostLevel: number;
}

export interface VehicleModelFactory {
  create(color: string): VehicleModel;
  dispose(): void;
}
