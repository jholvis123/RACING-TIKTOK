import { PerspectiveCamera, Vector3 } from 'three';

import { CAR_BOX, projectBox, ScreenBox, selectLabels } from './label-layout';

const box = (left: number, bottom: number, width = 0.4, height = 0.1): ScreenBox => ({
  left,
  right: left + width,
  bottom,
  top: bottom + height,
});

describe('selectLabels', () => {
  it('muestra todas las que no se estorban', () => {
    const shown = selectLabels([
      { car: box(-0.9, -0.5), label: box(-0.9, -0.3) },
      { car: box(0.3, -0.5), label: box(0.3, -0.3) },
    ]);
    expect(shown).toEqual([true, true]);
  });

  it('entre dos superpuestas gana la del coche más cercano', () => {
    const shown = selectLabels([
      { car: box(0, -0.8), label: box(0, -0.3) },
      { car: box(0.1, -0.1), label: box(0.1, -0.25) },
    ]);
    expect(shown).toEqual([true, false]);
  });

  it('oculta la que taparía a otro coche', () => {
    const shown = selectLabels([
      { car: box(0, -0.5), label: box(0, -0.3) },
      { car: box(0.1, -0.3), label: box(0.1, 0.4) },
    ]);
    expect(shown).toEqual([false, true]);
  });
});

describe('bordes de pantalla', () => {
  it('oculta los nombres que quedarían cortados', () => {
    const shown = selectLabels([
      { car: box(0.8, -0.5), label: box(0.8, -0.3) },
      { car: box(-0.2, -0.5), label: box(-0.2, -0.3) },
    ]);
    expect(shown).toEqual([false, true]);
  });
});

describe('projectBox', () => {
  it('sitúa la caja en pantalla y descarta lo que está tras la cámara', () => {
    const camera = new PerspectiveCamera(60, 9 / 16, 0.1, 100);
    camera.updateMatrixWorld();
    const ahead = projectBox(new Vector3(0, 0, -10), CAR_BOX, camera);
    expect(ahead.left).toBeCloseTo(-ahead.right);
    expect(ahead.top).toBeGreaterThan(ahead.bottom);
    expect(projectBox(new Vector3(0, 0, 10), CAR_BOX, camera).left).toBe(Infinity);
  });
});
