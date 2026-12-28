import { CanvasTexture } from 'three';

import { TRACK } from '../config/scene-config';
import { createCanvasTexture } from '../engine/canvas-texture';
import { seededRandom } from '../engine/math';

export function createAsphaltTexture(): CanvasTexture {
  const size = 1024;
  const options = { width: size, height: size, repeat: true, anisotropy: 8 };
  return createCanvasTexture(options, (ctx) => {
    const random = seededRandom(7);
    ctx.fillStyle = '#34363f';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 26000; i++) {
      const tone = 34 + Math.floor(random() * 48);
      ctx.fillStyle = `rgba(${tone},${tone},${tone + 6},0.5)`;
      ctx.fillRect(random() * size, random() * size, 2, 2);
    }
    const toPixels = (meters: number) => (meters / (TRACK.roadHalfWidth * 2) + 0.5) * size;
    // Huella de caucho en cada carril.
    ctx.fillStyle = 'rgba(12,12,16,0.2)';
    for (let lane = 0; lane < TRACK.laneCount; lane++) {
      const center = (lane - (TRACK.laneCount - 1) / 2) * TRACK.laneSpacing;
      for (const wheel of [-0.85, 0.85]) {
        ctx.fillRect(toPixels(center + wheel) - 10, 0, 20, size);
      }
    }
    ctx.fillStyle = '#e9ebf2';
    ctx.fillRect(toPixels(-7.6), 0, 12, size);
    ctx.fillRect(toPixels(7.6) - 12, 0, 12, size);
    ctx.fillStyle = 'rgba(233,235,242,0.6)';
    for (let line = 1; line < TRACK.laneCount; line++) {
      const x = toPixels((line - TRACK.laneCount / 2) * TRACK.laneSpacing);
      ctx.fillRect(x - 4, 0, 8, size * 0.35);
    }
  });
}

export function createStripeTexture(first: string, second: string): CanvasTexture {
  return createCanvasTexture({ width: 8, height: 64, repeat: true, anisotropy: 4 }, (ctx) => {
    ctx.fillStyle = first;
    ctx.fillRect(0, 0, 8, 32);
    ctx.fillStyle = second;
    ctx.fillRect(0, 32, 8, 32);
  });
}

export function createCheckerTexture(columns: number, rows: number): CanvasTexture {
  const cell = 16;
  return createCanvasTexture({ width: columns * cell, height: rows * cell }, (ctx) => {
    for (let x = 0; x < columns; x++) {
      for (let y = 0; y < rows; y++) {
        ctx.fillStyle = (x + y) % 2 ? '#101116' : '#f6f7fb';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  });
}

export function createBannerTexture(text: string): CanvasTexture {
  return createCanvasTexture({ width: 1024, height: 128, anisotropy: 8 }, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 1024, 0);
    gradient.addColorStop(0, '#ff2d6f');
    gradient.addColorStop(0.5, '#1a1230');
    gradient.addColorStop(1, '#19d3e6');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 512, 68, 960);
  });
}

/** Flecha de curva que apunta a la izquierda de quien la mira. */
export function createChevronTexture(): CanvasTexture {
  return createCanvasTexture({ width: 128, height: 128, anisotropy: 4 }, (ctx) => {
    ctx.fillStyle = '#ffcf1a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#14141a';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(86, 16);
    ctx.lineTo(42, 64);
    ctx.lineTo(86, 112);
    ctx.stroke();
  });
}

export function createWindowsTexture(): CanvasTexture {
  return createCanvasTexture({ width: 128, height: 256 }, (ctx) => {
    const random = seededRandom(99);
    ctx.fillStyle = '#12101f';
    ctx.fillRect(0, 0, 128, 256);
    const tones = ['#ffd9a0', '#ffc070', '#9fd8ff', '#f3e9ff'];
    for (let x = 6; x < 122; x += 15) {
      for (let y = 6; y < 250; y += 13) {
        if (random() < 0.42) {
          ctx.fillStyle = tones[Math.floor(random() * tones.length)];
          ctx.globalAlpha = 0.35 + random() * 0.65;
          ctx.fillRect(x, y, 9, 7);
        }
      }
    }
  });
}

export function createCrowdTexture(): CanvasTexture {
  return createCanvasTexture({ width: 512, height: 128 }, (ctx) => {
    const random = seededRandom(31);
    ctx.fillStyle = '#1b1c28';
    ctx.fillRect(0, 0, 512, 128);
    for (let y = 8; y < 128; y += 15) {
      for (let x = 4; x < 508; x += 9) {
        if (random() < 0.85) {
          ctx.fillStyle = `hsl(${Math.floor(random() * 360)} 65% ${45 + random() * 25}%)`;
          ctx.fillRect(x, y, 6, 9);
          ctx.fillStyle = '#d9a98a';
          ctx.fillRect(x + 1, y - 4, 4, 4);
        }
      }
    }
  });
}
