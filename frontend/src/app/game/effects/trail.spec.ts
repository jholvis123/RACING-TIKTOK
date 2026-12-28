import { MeshBasicMaterial, Vector3 } from 'three';

import { TURBO } from '../config/scene-config';
import { Trail } from './trail';

describe('Trail', () => {
  it('mide lo mismo con pocos FPS que con muchos', () => {
    const visibleLength = (metersPerFrame: number) => {
      const trail = new Trail('#ffffff', new MeshBasicMaterial());
      let head = 0;
      for (; head < 200; head += metersPerFrame) {
        trail.update(new Vector3(0, 0, head), new Vector3(-1, 0, 0), 1);
      }
      const { position, color } = trail.mesh.geometry.attributes;
      const lit = Array.from({ length: position.count }, (_, i) => i).filter(
        (i) => color.getX(i) > 0,
      );
      return head - metersPerFrame - Math.min(...lit.map((i) => position.getZ(i)));
    };
    expect(visibleLength(0.5)).toBeLessThanOrEqual(TURBO.trailLength);
    expect(visibleLength(6)).toBeLessThanOrEqual(TURBO.trailLength);
    expect(visibleLength(0.5)).toBeGreaterThan(TURBO.trailLength * 0.7);
  });
});
