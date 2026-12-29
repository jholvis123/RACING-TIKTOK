import { Color, IUniform, Vector3 } from 'three';

import { Theme } from './theme';

const color = (value: string): IUniform<Color> => ({ value: new Color(value) });
const scalar = (value: number): IUniform<number> => ({ value });

/** Uniformes del ambiente, compartidos por todos los shaders de la escena. */
export function createThemeUniforms(theme: Theme) {
  return {
    /** Segundos de escena, para lo que se mueve en un shader. */
    uTime: scalar(0),
    uSun: { value: new Vector3(...theme.sunDirection).normalize() },
    uZenith: color(theme.zenith),
    uMiddleSky: color(theme.middleSky),
    uHorizon: color(theme.horizon),
    uHalo: color(theme.halo),
    uCloud: color(theme.cloud),
    uCloudAmount: scalar(theme.cloudAmount),
    uStars: scalar(theme.stars),
    uFog: color(theme.fog),
    uFogDensity: scalar(theme.fogDensity),
    uAsphalt: color(theme.asphalt),
    uAsphaltRoughness: scalar(theme.asphaltRoughness),
    uPuddles: scalar(theme.puddles),
    uGrass: color(theme.grass),
    uGrassAlternate: color(theme.grassAlternate),
    uNeonLeft: color(theme.neonLeft),
    uNeonRight: color(theme.neonRight),
    uNeonIntensity: scalar(theme.neonIntensity),
    uNeonSpill: scalar(theme.neonSpill),
    uLitWindows: scalar(theme.litWindows),
    uBuilding: color(theme.building),
    uMountain: color(theme.mountain),
    uStreetLights: scalar(theme.streetLights),
    uHeadlights: scalar(theme.headlights),
    uCarGlow: scalar(theme.carGlow),
    uUnderglow: scalar(theme.underglow),
    uTailLights: scalar(theme.tailLights),
    uRimLight: color(theme.rimLight),
  };
}

export type ThemeUniforms = ReturnType<typeof createThemeUniforms>;
