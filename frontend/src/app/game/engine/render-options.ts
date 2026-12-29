import { isThemeName, ThemeName } from '../theme/theme';

export type RenderQuality = 'alta' | 'baja';

export interface RenderOptions {
  /** `null`: el de cada circuito y juego. */
  readonly theme: ThemeName | null;
  /** `baja` quita el resplandor y el acabado final, para equipos sin una GPU potente. */
  readonly quality: RenderQuality;
  /** Entre 0, sin sonido, y 1. */
  readonly volume: number;
}

const DEFAULT_VOLUME = 70;

/** Lee `?ambiente=`, `?calidad=` y `?volumen=` (0 a 100); lo desconocido se ignora. */
export function parseRenderOptions(search: string): RenderOptions {
  const params = new URLSearchParams(search);
  const theme = params.get('ambiente');
  return {
    theme: isThemeName(theme) ? theme : null,
    quality: params.get('calidad') === 'baja' ? 'baja' : 'alta',
    volume: parseVolume(params.get('volumen')) / 100,
  };
}

function parseVolume(text: string | null): number {
  const volume = text ? Number(text) : NaN;
  return volume >= 0 && volume <= 100 ? volume : DEFAULT_VOLUME;
}
