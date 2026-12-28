import { Object3D, PerspectiveCamera, Vector3 } from 'three';

/** Rectángulo en coordenadas de pantalla normalizadas (-1 a 1). */
export interface ScreenBox {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/** Caja orientada a la cámara, en metros sobre la posición del coche. */
export interface WorldBox {
  readonly width: number;
  readonly bottom: number;
  readonly top: number;
}

export interface LabelCandidate {
  readonly car: ScreenBox;
  readonly label: ScreenBox;
}

export const CAR_BOX: WorldBox = { width: 2.1, bottom: 0, top: 1.25 };

const center = new Vector3();
const point = new Vector3();

export function labelBox(sprite: Object3D): WorldBox {
  const halfHeight = sprite.scale.y / 2;
  return {
    width: sprite.scale.x,
    bottom: sprite.position.y - halfHeight,
    top: sprite.position.y + halfHeight,
  };
}

export function projectBox(origin: Vector3, box: WorldBox, camera: PerspectiveCamera): ScreenBox {
  center.copy(origin).applyMatrix4(camera.matrixWorldInverse);
  if (center.z > -camera.near) {
    return { left: Infinity, right: Infinity, bottom: Infinity, top: Infinity }; // Tras la cámara.
  }
  const halfWidth = ((box.width / 2) * camera.projectionMatrix.elements[0]) / -center.z;
  const x = point.copy(center).applyMatrix4(camera.projectionMatrix).x;
  const heightAt = (y: number) =>
    point
      .copy(origin)
      .setY(origin.y + y)
      .project(camera).y;
  return {
    left: x - halfWidth,
    right: x + halfWidth,
    bottom: heightAt(box.bottom),
    top: heightAt(box.top),
  };
}

/**
 * Decide qué etiquetas se muestran. Recibe los coches del más cercano al más lejano:
 * los cercanos tienen prioridad y ninguna etiqueta tapa otro coche ni otra etiqueta.
 */
export function selectLabels(candidates: readonly LabelCandidate[]): boolean[] {
  const accepted: ScreenBox[] = [];
  return candidates.map(({ label }, index) => {
    const coversCar = candidates.some(
      (other, i) => i !== index && overlaps(label, other.car) && isLegibleCar(other.car),
    );
    if (isCutOff(label) || coversCar || accepted.some((box) => overlaps(label, box))) {
      return false;
    }
    accepted.push(label);
    return true;
  });
}

/** Un nombre a medias no se puede leer. */
function isCutOff(label: ScreenBox): boolean {
  return label.left < -1 || label.right > 1;
}

/** Los coches diminutos del fondo no bloquean etiquetas. */
function isLegibleCar(car: ScreenBox): boolean {
  return car.right - car.left > 0.12;
}

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
}
