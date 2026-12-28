import { Sprite, SpriteMaterial } from 'three';

import { createCanvasTexture } from '../engine/canvas-texture';

const MAX_CHARACTERS = 16;
const WIDTH = 320;
const HEIGHT = 72;

/** Etiqueta con el nombre del jugador, siempre orientada a la cámara. */
export class NameLabel {
  readonly sprite: Sprite;

  constructor(username: string, color: string) {
    const texture = createCanvasTexture({ width: WIDTH, height: HEIGHT }, (ctx) => {
      ctx.fillStyle = 'rgba(8,9,18,0.74)';
      ctx.beginPath();
      ctx.roundRect(2, 2, WIDTH - 4, HEIGHT - 4, 20);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(14, 18, 10, HEIGHT - 36, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shorten(username), WIDTH / 2 + 10, HEIGHT / 2 + 2, WIDTH - 60);
    });
    this.sprite = new Sprite(
      new SpriteMaterial({ map: texture, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.sprite.scale.set(2.3, (2.3 * HEIGHT) / WIDTH, 1);
    this.sprite.position.y = 1.85;
  }

  dispose(): void {
    this.sprite.material.map?.dispose();
    this.sprite.material.dispose();
    this.sprite.removeFromParent();
  }
}

export function shorten(username: string): string {
  const characters = Array.from(username.trim()); // Respeta caracteres fuera del BMP.
  return characters.length > MAX_CHARACTERS
    ? `${characters.slice(0, MAX_CHARACTERS - 1).join('')}…`
    : characters.join('');
}
