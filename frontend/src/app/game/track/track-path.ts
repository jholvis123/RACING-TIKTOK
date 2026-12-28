import { CatmullRomCurve3, Vector3 } from 'three';

import { modulo } from '../engine/math';

export interface TrackFrame {
  readonly position: Vector3;
  readonly tangent: Vector3;
  /** Vector horizontal hacia la derecha del sentido de marcha. */
  readonly right: Vector3;
}

export function createTrackFrame(): TrackFrame {
  return { position: new Vector3(), tangent: new Vector3(), right: new Vector3() };
}

/** Trazado cerrado, parametrizado en metros. Se muestrea una vez y luego solo se interpola. */
export class TrackPath {
  readonly length: number;
  readonly sampleCount: number;
  private readonly positions: Vector3[];
  private readonly tangents: Vector3[];
  private readonly curvatures: Float32Array;

  constructor(controlPoints: readonly Vector3[], sampleSpacing = 1) {
    const curve = new CatmullRomCurve3([...controlPoints], true, 'centripetal');
    curve.arcLengthDivisions = controlPoints.length * 200;
    this.length = curve.getLength();
    this.sampleCount = Math.round(this.length / sampleSpacing);

    this.positions = Array.from({ length: this.sampleCount }, (_, i) =>
      curve.getPointAt(i / this.sampleCount),
    );
    this.tangents = this.positions.map((_, i) =>
      new Vector3().subVectors(this.at(i + 1), this.at(i - 1)).normalize(),
    );
    const spacing = this.length / this.sampleCount;
    this.curvatures = Float32Array.from(this.tangents, (_, i) => {
      const before = this.tangents[modulo(i - 1, this.sampleCount)];
      const after = this.tangents[modulo(i + 1, this.sampleCount)];
      const turn = before.z * after.x - before.x * after.z;
      return Math.asin(Math.max(-1, Math.min(1, turn))) / (2 * spacing);
    });
  }

  /** Escribe en `out` la posición y orientación a `distance` metros de la salida. */
  frameAt(distance: number, out: TrackFrame): TrackFrame {
    const { index, next, alpha } = this.locate(distance);
    out.position.lerpVectors(this.positions[index], this.positions[next], alpha);
    out.tangent.lerpVectors(this.tangents[index], this.tangents[next], alpha).normalize();
    out.right.set(-out.tangent.z, 0, out.tangent.x);
    return out;
  }

  /** Curvatura con signo (1/m): positiva cuando gira a la izquierda. */
  curvatureAt(distance: number): number {
    const { index, next, alpha } = this.locate(distance);
    return this.curvatures[index] * (1 - alpha) + this.curvatures[next] * alpha;
  }

  distanceToCenterLine(x: number, z: number): number {
    let best = Infinity;
    for (const p of this.positions) {
      best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    }
    return Math.sqrt(best);
  }

  private at(index: number): Vector3 {
    return this.positions[modulo(index, this.sampleCount)];
  }

  private locate(distance: number): { index: number; next: number; alpha: number } {
    const scaled = (modulo(distance, this.length) / this.length) * this.sampleCount;
    const index = Math.floor(scaled) % this.sampleCount;
    return { index, next: (index + 1) % this.sampleCount, alpha: scaled - Math.floor(scaled) };
  }
}
