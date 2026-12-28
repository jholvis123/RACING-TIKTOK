import { DEFAULT_THEME, isThemeName, ThemeName } from '../theme/theme';

export type RenderQuality = 'alta' | 'baja';

export interface RenderOptions {
  readonly theme: ThemeName;
  /** `baja` quita el resplandor y el acabado final, para equipos sin una GPU potente. */
  readonly quality: RenderQuality;
}

/** Lee `?ambiente=atardecer|noche|dia` y `?calidad=alta|baja`; lo desconocido se ignora. */
export function parseRenderOptions(search: string): RenderOptions {
  const params = new URLSearchParams(search);
  const theme = params.get('ambiente');
  return {
    theme: isThemeName(theme) ? theme : DEFAULT_THEME,
    quality: params.get('calidad') === 'baja' ? 'baja' : 'alta',
  };
}
