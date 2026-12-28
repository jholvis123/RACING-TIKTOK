/** Interpolación monótona entre 0 y 1. */
export function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** `count + 1` valores equidistantes, ambos extremos incluidos. */
export function range(from: number, to: number, count: number): number[] {
  return Array.from({ length: count + 1 }, (_, i) => mix(from, to, i / count));
}

export type Curve = (x: number) => number;

/** Curva cúbica suave que pasa por los puntos `[x, valor]`, ordenados por x. */
export function createCurve(points: readonly (readonly [number, number])[]): Curve {
  const last = points.length - 1;
  const slopes = points.map((_, i) => {
    const [x0, y0] = points[Math.max(0, i - 1)];
    const [x1, y1] = points[Math.min(last, i + 1)];
    return (y1 - y0) / (x1 - x0);
  });
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[last][0]) return points[last][1];
    const i = points.findIndex(([end]) => x <= end) - 1;
    const width = points[i + 1][0] - points[i][0];
    const t = (x - points[i][0]) / width;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * points[i][1] +
      (t3 - 2 * t2 + t) * width * slopes[i] +
      (3 * t2 - 2 * t3) * points[i + 1][1] +
      (t3 - t2) * width * slopes[i + 1]
    );
  };
}
