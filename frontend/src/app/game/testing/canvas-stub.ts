import { vi } from 'vitest';

/** jsdom no implementa canvas 2D: aquí solo importa que las texturas se creen y se liberen. */
export function stubCanvas2d(): void {
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      key in target ? target[key] : () => ({ addColorStop: () => undefined }),
    set: (target, key: string, value: unknown) => {
      target[key] = value;
      return true;
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as RenderingContext,
  );
}
