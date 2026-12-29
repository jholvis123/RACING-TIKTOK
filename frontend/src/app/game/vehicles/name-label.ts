import { Sprite, SpriteMaterial, Vector3 } from 'three';

import { VEHICLE } from '../config/scene-config';
import { WorldBox } from '../state/label-layout';
import { createCanvasTexture } from '../engine/canvas-texture';

const MAX_CHARACTERS = 16;
const WIDTH = 320;
const HEIGHT = 72;
/** Tamaño en metros. */
const LABEL_WIDTH = 2;
const LABEL_HEIGHT = (LABEL_WIDTH * HEIGHT) / WIDTH;
const ROOF_CLEARANCE = 1.42;

/** Etiqueta con el nombre del jugador, siempre orientada a la cámara. */
export class NameLabel {
  readonly sprite: Sprite;
  /** Espacio que ocupa sobre el coche, en metros. */
  box: WorldBox = { width: LABEL_WIDTH, bottom: 0, top: LABEL_HEIGHT };

  constructor(username: string, color: string, gold = false) {
    const texture = createCanvasTexture({ width: WIDTH, height: HEIGHT }, (ctx) => {
      ctx.fillStyle = gold ? '#ffc533' : 'rgba(8,9,18,0.74)';
      ctx.beginPath();
      ctx.roundRect(2, 2, WIDTH - 4, HEIGHT - 4, 20);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(14, 18, 10, HEIGHT - 36, 5);
      ctx.fill();
      ctx.fillStyle = gold ? '#1a1200' : '#ffffff';
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shorten(username), WIDTH / 2 + 10, HEIGHT / 2 + 2, WIDTH - 60);
    });
    this.sprite = new Sprite(
      new SpriteMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
  }

  /** Lo sitúa a `clearance` metros del suelo, con el mismo tamaño en pantalla a cualquier distancia. */
  place(car: Vector3, cameraDistance: number, clearance = ROOF_CLEARANCE, size = 1): void {
    const growth = (cameraDistance / VEHICLE.labelReferenceDistance) * size;
    const height = LABEL_HEIGHT * growth;
    this.box = {
      width: LABEL_WIDTH * growth,
      bottom: clearance,
      top: clearance + height,
    };
    this.sprite.scale.set(this.box.width, height, 1);
    this.sprite.position.copy(car).setY(car.y + clearance + height / 2);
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
