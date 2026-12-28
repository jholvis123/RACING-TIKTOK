import {
  AdditiveBlending,
  ConeGeometry,
  DoubleSide,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
} from 'three';

import { createGlowTexture } from '../engine/canvas-texture';

/** Recursos comunes a todos los turbos. */
export class TurboAssets {
  readonly glowTexture = createGlowTexture();
  readonly flameGeometry = new ConeGeometry(0.13, 1, 10, 1, true)
    .translate(0, 0.5, 0)
    .rotateX(-Math.PI / 2);
  readonly glowGeometry = new PlaneGeometry(4.6, 7.4).rotateX(-Math.PI / 2);
  readonly ringGeometry = new RingGeometry(0.86, 1, 40);
  readonly flameMaterial = this.additive('#49b8ff', 0.9);
  readonly coreMaterial = this.additive('#ffffff', 0.9);

  additive(color: string, opacity: number): MeshBasicMaterial {
    return new MeshBasicMaterial({
      color,
      opacity,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      fog: false,
    });
  }

  dispose(): void {
    [this.flameGeometry, this.glowGeometry, this.ringGeometry].forEach((g) => g.dispose());
    [this.flameMaterial, this.coreMaterial].forEach((m) => m.dispose());
    this.glowTexture.dispose();
  }
}
