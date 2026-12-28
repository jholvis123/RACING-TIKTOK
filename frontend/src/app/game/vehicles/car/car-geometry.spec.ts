import { Box3, BufferGeometry, Vector3 } from 'three';

import { createBodyShell, FULL_SHELL } from './body-shell';
import { createCarGeometry } from './car-geometry';

const triangles = (geometry: BufferGeometry) =>
  (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

describe('createCarGeometry', () => {
  const { body, wheel, far } = createCarGeometry();

  it('mantiene un presupuesto de triángulos por coche', () => {
    expect(triangles(body) + 4 * triangles(wheel)).toBeLessThan(8500);
    expect(triangles(far)).toBeLessThan(1000);
  });

  it('produce geometría válida en cada nivel, con el acabado en los vértices', () => {
    for (const geometry of [body, wheel, far]) {
      for (const name of ['position', 'normal', 'aTint', 'aFinish']) {
        const { array } = geometry.getAttribute(name);
        expect(array.length).toBeGreaterThan(0);
        expect(array.every(Number.isFinite), name).toBe(true);
      }
    }
  });

  it('el modelo lejano ocupa lo mismo que el detallado', () => {
    const size = (geometry: BufferGeometry) =>
      new Box3()
        .setFromBufferAttribute(geometry.getAttribute('position') as never)
        .getSize(new Vector3());
    expect(size(far).distanceTo(size(body))).toBeLessThan(0.45);
  });

  it('las caras de la carrocería miran hacia su normal', () => {
    const shell = createBodyShell(FULL_SHELL);
    const position = shell.getAttribute('position');
    const normal = shell.getAttribute('normal');
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let inverted = 0;
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i);
      b.fromBufferAttribute(position, i + 1).sub(a);
      c.fromBufferAttribute(position, i + 2).sub(a);
      n.fromBufferAttribute(normal, i);
      if (b.cross(c).dot(n) < 0) inverted++;
    }
    expect(inverted).toBe(0);
  });
});
