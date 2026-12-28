import { CanvasTexture } from 'three';

import { createCanvasTexture } from '../engine/canvas-texture';
import { seededRandom } from '../engine/math';

const DISPLAY_FONT = '"Arial Black", system-ui, sans-serif';

const ADVERTS = [
  { text: 'RACING LIVE', background: '#e9ecf6', color: '#141a33' },
  { text: 'TURBO', background: '#ff2f55', color: '#ffffff' },
  { text: 'VUELTA RÁPIDA', background: '#141a33', color: '#ffd34d' },
  { text: 'EN DIRECTO', background: '#1b63ff', color: '#ffffff' },
] as const;

export function createBarrierTexture(): CanvasTexture {
  const [width, height] = [2048, 128];
  return createCanvasTexture({ width, height, repeat: true, anisotropy: 8 }, (ctx) => {
    const panel = width / ADVERTS.length;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 900 62px ${DISPLAY_FONT}`;
    ADVERTS.forEach(({ text, background, color }, i) => {
      ctx.fillStyle = background;
      ctx.fillRect(i * panel, 0, panel, height);
      ctx.fillStyle = color;
      ctx.fillText(text, (i + 0.5) * panel, height * 0.47, panel * 0.82);
    });
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, height - 16, width, 16);
    for (let x = 0; x < width; x += 128) {
      ctx.fillRect(x, 0, 3, height);
    }
  });
}

export function createCurbTexture(): CanvasTexture {
  return createCanvasTexture({ width: 128, height: 32, repeat: true, anisotropy: 8 }, (ctx) => {
    ctx.fillStyle = '#d8172f';
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = '#eceef2';
    ctx.fillRect(64, 0, 64, 32);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 0; x < 128; x += 16) {
      ctx.fillRect(x, 0, 3, 32);
    }
  });
}

export function createFenceTexture(): CanvasTexture {
  return createCanvasTexture({ width: 64, height: 64, repeat: true, anisotropy: 8 }, (ctx) => {
    ctx.strokeStyle = 'rgba(200,210,230,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(64, 64);
    ctx.moveTo(64, 0);
    ctx.lineTo(0, 64);
    ctx.stroke();
  });
}

export function drawChecker(
  ctx: CanvasRenderingContext2D,
  origin: number,
  columns: number,
  rows: number,
  cell: number,
): void {
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#f2f3f7' : '#14151b';
      ctx.fillRect(origin + x * cell, y * cell, cell, cell);
    }
  }
}

export function createCheckerTexture(): CanvasTexture {
  return createCanvasTexture({ width: 640, height: 128, anisotropy: 8 }, (ctx) =>
    drawChecker(ctx, 0, 20, 4, 32),
  );
}

/** El texto va centrado y corto: en vertical solo se ve la parte central del pórtico. */
export function createGantryTexture(text: string): CanvasTexture {
  const [width, height] = [2048, 256];
  return createCanvasTexture({ width, height, anisotropy: 8 }, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#10153a');
    gradient.addColorStop(0.5, '#3a1470');
    gradient.addColorStop(1, '#10153a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    drawChecker(ctx, 0, 4, 4, 64);
    drawChecker(ctx, width - 256, 4, 4, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 170px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + 8, 1420);
  });
}

/** Doble flecha que apunta a la derecha de quien la mira. */
export function createChevronTexture(): CanvasTexture {
  const size = 256;
  return createCanvasTexture({ width: size, height: size, anisotropy: 8 }, (ctx) => {
    ctx.fillStyle = '#0c0e16';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    for (const x of [42, 128]) {
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x + 44, 44);
      ctx.lineTo(x + 92, 128);
      ctx.lineTo(x + 44, 212);
      ctx.lineTo(x, 212);
      ctx.lineTo(x + 48, 128);
      ctx.fill();
    }
  });
}

export function createCrowdTexture(): CanvasTexture {
  const [width, height] = [512, 256];
  const shirts = ['#e8c39a', '#ffffff', '#ff4766', '#38b6ff', '#ffd34d', '#5fe08c', '#2d3350'];
  return createCanvasTexture({ width, height, repeat: true, anisotropy: 8 }, (ctx) => {
    const random = seededRandom(31);
    ctx.fillStyle = '#1a1c28';
    ctx.fillRect(0, 0, width, height);
    for (let y = 4; y < height; y += 14) {
      for (let x = 3; x < width; x += 9) {
        if (random() < 0.12) continue;
        ctx.fillStyle = shirts[Math.floor(random() * shirts.length)];
        ctx.fillRect(x + random() * 2, y + 5, 6, 8);
        ctx.fillStyle = random() < 0.5 ? '#c8926a' : '#8a5a44';
        ctx.fillRect(x + 1.5 + random(), y, 4, 5);
      }
    }
  });
}
