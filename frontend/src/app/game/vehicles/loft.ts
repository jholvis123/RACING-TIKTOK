import { BufferGeometry, Float32BufferAttribute } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Sección transversal de la carrocería en un punto de su longitud. */
export interface LoftSection {
  readonly z: number;
  readonly halfWidth: number;
  readonly bottom: number;
  readonly top: number;
  /** Anchura del techo de la sección respecto a la máxima. */
  readonly taper: number;
}

const CREASE_ANGLE = Math.PI / 5;

/** Une secciones consecutivas en un volumen cerrado con aristas definidas. */
export function createLoft(sections: readonly LoftSection[]): BufferGeometry {
  const rings = sections.map(ringOf);
  const size = rings[0].length;
  const positions = rings.flat(2);
  const indices: number[] = [];
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < size; i++) {
      const j = (i + 1) % size;
      const a = s * size + i;
      const b = s * size + j;
      indices.push(a, b, a + size, b, b + size, a + size);
    }
  }
  const last = (rings.length - 1) * size;
  for (let i = 1; i < size - 1; i++) {
    indices.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return toCreasedNormals(geometry, CREASE_ANGLE);
}

/** Recorre la sección en sentido antihorario visto desde delante (+Z). */
function ringOf({ z, halfWidth: w, bottom, top, taper }: LoftSection): number[][] {
  const h = top - bottom;
  const right = [
    [w * 0.9, bottom],
    [w, bottom + h * 0.3],
    [w * 0.98, bottom + h * 0.68],
    [w * taper, bottom + h * 0.95],
    [w * taper * 0.6, top],
  ];
  const left = right.map(([x, y]) => [-x, y]).reverse();
  return [...right, ...left].map(([x, y]) => [x, y, z]);
}
