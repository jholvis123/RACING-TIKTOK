import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export interface CanvasTextureOptions {
  readonly width: number;
  readonly height: number;
  readonly repeat?: boolean;
  readonly anisotropy?: number;
}

/** Textura dibujada en memoria: la escena no depende de descargar imágenes. */
export function createCanvasTexture(
  { width, height, repeat = false, anisotropy = 1 }: CanvasTextureOptions,
  draw: (context: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('El navegador no permite dibujar texturas en canvas 2D.');
  }
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
  }
  return texture;
}

/** Halo circular blanco que se desvanece; se tiñe con el color del material. */
export function createGlowTexture(): CanvasTexture {
  return createCanvasTexture({ width: 64, height: 64 }, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  });
}
