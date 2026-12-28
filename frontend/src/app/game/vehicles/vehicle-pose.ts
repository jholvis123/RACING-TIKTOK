import { Color, Matrix4 } from 'three';

/** Lo que hace falta para dibujar un coche en un fotograma. */
export interface VehiclePose {
  /** Posición y rumbo sobre el suelo. */
  readonly base: Matrix4;
  readonly paint: Color;
  readonly accent: Color;
  /** Metros rodados; de ahí sale el giro de cada rueda. */
  readonly rolled: number;
  /** Radianes; positivo a la izquierda. */
  readonly steering: number;
  readonly roll: number;
  readonly pitch: number;
  /** Intensidades entre 0 y 1. */
  readonly boost: number;
  readonly brake: number;
  /** 1 si el coche es dorado. */
  readonly gold: number;
}

export const GOLD_PAINT = '#ffa800';
export const GOLD_ACCENT = new Color('#fffbe8');

const LIGHT_ACCENT = '#f4f4f6';
const DARK_ACCENT = '#101014';

/** Franjas claras sobre pintura oscura y al revés, para que siempre contrasten. */
export function accentFor(paint: Color): Color {
  const luminance = 0.2126 * paint.r + 0.7152 * paint.g + 0.0722 * paint.b;
  return new Color(luminance > 0.4 ? DARK_ACCENT : LIGHT_ACCENT);
}
