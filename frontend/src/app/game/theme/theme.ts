export type ThemeName =
  'atardecer' | 'noche' | 'dia' | 'neon' | 'desierto' | 'montana' | 'horda' | 'isla';

/** Un ambiente es solo datos: ni la pista ni los coches saben cuál está activo. */
export interface Theme {
  readonly sunDirection: readonly [number, number, number];
  readonly zenith: string;
  readonly middleSky: string;
  readonly horizon: string;
  readonly halo: string;
  readonly cloud: string;
  readonly cloudAmount: number;
  readonly stars: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly hemisphereSky: string;
  readonly hemisphereGround: string;
  readonly hemisphereIntensity: number;
  readonly reflections: number;
  readonly fog: string;
  readonly fogDensity: number;
  readonly exposure: number;
  readonly asphalt: string;
  readonly asphaltRoughness: number;
  readonly puddles: number;
  readonly grass: string;
  readonly grassAlternate: string;
  readonly neonLeft: string;
  readonly neonRight: string;
  readonly neonIntensity: number;
  /** Cuánto se refleja el neón de las barreras en el asfalto. */
  readonly neonSpill: number;
  readonly litWindows: number;
  readonly building: string;
  readonly mountain: string;
  readonly streetLights: number;
  readonly headlights: number;
  readonly carGlow: number;
  readonly underglow: number;
  readonly tailLights: number;
  readonly rimLight: string;
  readonly bloomStrength: number;
  readonly bloomThreshold: number;
  readonly vignette: number;
  readonly saturation: number;
}

export const DEFAULT_THEME: ThemeName = 'atardecer';

const BASE = {
  atardecer: {
    sunDirection: [-0.5, 0.17, 0.85],
    zenith: '#1c2560',
    middleSky: '#8a4a86',
    horizon: '#ffa765',
    halo: '#ffb055',
    cloud: '#ff7d6e',
    cloudAmount: 0.75,
    stars: 0.15,
    sunColor: '#ffb27a',
    sunIntensity: 2.5,
    hemisphereSky: '#8f7ad8',
    hemisphereGround: '#4a2d30',
    hemisphereIntensity: 0.75,
    reflections: 0.7,
    fog: '#d08a6c',
    fogDensity: 0.0021,
    exposure: 1,
    asphalt: '#45464e',
    asphaltRoughness: 0.74,
    puddles: 0.1,
    grass: '#35442c',
    grassAlternate: '#4b5130',
    neonLeft: '#ffc06b',
    neonRight: '#ff5a7a',
    neonIntensity: 1.7,
    neonSpill: 0.3,
    litWindows: 0.35,
    building: '#54394f',
    mountain: '#6d3560',
    streetLights: 1,
    headlights: 0.25,
    carGlow: 0.03,
    underglow: 0.12,
    tailLights: 1.7,
    rimLight: '#3a1a0e',
    bloomStrength: 0.17,
    bloomThreshold: 1.1,
    vignette: 0.32,
    saturation: 1.1,
  },
  noche: {
    sunDirection: [0.45, 0.5, 0.74],
    zenith: '#03040f',
    middleSky: '#0c1036',
    horizon: '#3a1b66',
    halo: '#6d7cff',
    cloud: '#2a1c58',
    cloudAmount: 0.5,
    stars: 1,
    sunColor: '#8fa8ff',
    sunIntensity: 0.9,
    hemisphereSky: '#4a50a0',
    hemisphereGround: '#1c1030',
    hemisphereIntensity: 0.8,
    reflections: 0.95,
    fog: '#1b1240',
    fogDensity: 0.0026,
    exposure: 1.15,
    asphalt: '#2c2d3a',
    asphaltRoughness: 0.4,
    puddles: 0.9,
    grass: '#0d1620',
    grassAlternate: '#121c2c',
    neonLeft: '#22e4ff',
    neonRight: '#ff2bd0',
    neonIntensity: 1.7,
    neonSpill: 1,
    litWindows: 1,
    building: '#0a0b1c',
    mountain: '#130f33',
    streetLights: 1.4,
    headlights: 1,
    carGlow: 0.14,
    underglow: 1,
    tailLights: 1.9,
    rimLight: '#1b2c88',
    bloomStrength: 0.22,
    bloomThreshold: 0.9,
    vignette: 0.38,
    saturation: 1.12,
  },
  dia: {
    sunDirection: [-0.5, 0.62, 0.6],
    zenith: '#1c62c4',
    middleSky: '#5ba6e8',
    horizon: '#cfe6f5',
    halo: '#fff3d8',
    cloud: '#ffffff',
    cloudAmount: 0.8,
    stars: 0,
    sunColor: '#fff2dc',
    sunIntensity: 4.3,
    hemisphereSky: '#b5d6ff',
    hemisphereGround: '#5c6a45',
    hemisphereIntensity: 0.75,
    reflections: 0.75,
    fog: '#b9d6ea',
    fogDensity: 0.0011,
    exposure: 0.88,
    asphalt: '#56585f',
    asphaltRoughness: 0.8,
    puddles: 0,
    grass: '#3f7034',
    grassAlternate: '#568a3f',
    neonLeft: '#f2f6ff',
    neonRight: '#ff3b46',
    neonIntensity: 0.8,
    neonSpill: 0,
    litWindows: 0.05,
    building: '#73869d',
    mountain: '#7c9cba',
    streetLights: 0.4,
    headlights: 0,
    carGlow: 0,
    underglow: 0,
    tailLights: 1.5,
    rimLight: '#000000',
    bloomStrength: 0.12,
    bloomThreshold: 1.1,
    vignette: 0.2,
    saturation: 1.08,
  },
} satisfies Record<string, Theme>;

export const THEMES: Readonly<Record<ThemeName, Theme>> = {
  ...BASE,
  /** Ciudad futurista: magenta y cian. */
  neon: {
    ...BASE.noche,
    sunDirection: [-0.35, 0.3, 0.89],
    zenith: '#0d0b3c',
    middleSky: '#4a1b8a',
    horizon: '#ff5fb0',
    halo: '#ff9ce0',
    cloud: '#b04ad0',
    cloudAmount: 0.8,
    stars: 0.6,
    sunColor: '#ffb0f0',
    sunIntensity: 1.7,
    hemisphereSky: '#9a78ff',
    hemisphereGround: '#3a1a58',
    hemisphereIntensity: 1.05,
    fog: '#7a3a9e',
    fogDensity: 0.0024,
    building: '#241748',
    mountain: '#4b2280',
    grass: '#1c1a44',
    grassAlternate: '#271f58',
    asphalt: '#33304c',
    neonIntensity: 2,
    exposure: 1.1,
  },
  desierto: {
    ...BASE.dia,
    sunDirection: [0.6, 0.36, 0.71],
    zenith: '#2f6fb8',
    middleSky: '#8fb8d4',
    horizon: '#ffd9a0',
    halo: '#ffe2a8',
    cloudAmount: 0.35,
    sunColor: '#ffe0b0',
    sunIntensity: 4.2,
    hemisphereSky: '#ffe3bd',
    hemisphereGround: '#a86a38',
    fog: '#eebf8a',
    fogDensity: 0.0016,
    asphalt: '#6a5a50',
    grass: '#c78b4e',
    grassAlternate: '#d9a266',
    building: '#a06a48',
    mountain: '#b0613c',
    neonLeft: '#ffb43c',
    neonRight: '#ff5a2a',
    neonIntensity: 1.1,
  },
  montana: {
    ...BASE.dia,
    sunDirection: [-0.62, 0.42, 0.66],
    zenith: '#2a66b8',
    middleSky: '#79b3e6',
    horizon: '#e4f0f8',
    sunIntensity: 3.9,
    fog: '#c4d9e8',
    fogDensity: 0.0019,
    grass: '#3c6a38',
    grassAlternate: '#4f7f42',
    mountain: '#56728c',
    neonLeft: '#58d8ff',
    neonRight: '#ffffff',
  },
  /** Noche de luna llena para la horda. */
  horda: {
    ...BASE.noche,
    sunDirection: [-0.34, 0.6, -0.72],
    zenith: '#050a18',
    middleSky: '#12243c',
    horizon: '#2c4c5c',
    halo: '#a8d0e8',
    cloud: '#2a4256',
    cloudAmount: 0.7,
    sunColor: '#a9ccff',
    sunIntensity: 3,
    hemisphereSky: '#8fb0e0',
    hemisphereGround: '#2c2a34',
    hemisphereIntensity: 1.7,
    reflections: 0.35,
    fog: '#24404e',
    fogDensity: 0.011,
    exposure: 1.6,
    bloomStrength: 0.3,
    bloomThreshold: 0.85,
    vignette: 0.42,
  },
  isla: {
    ...BASE.dia,
    sunDirection: [-0.5, 0.68, 0.54],
    zenith: '#2470d0',
    middleSky: '#66b4f0',
    horizon: '#d8f0ff',
    sunIntensity: 3.5,
    hemisphereIntensity: 1.1,
    fog: '#a8d4f0',
    fogDensity: 0.0032,
    reflections: 0.4,
    grass: '#4f9a3c',
    grassAlternate: '#66b248',
    saturation: 1.14,
  },
};

export function isThemeName(value: string | null): value is ThemeName {
  return value !== null && Object.hasOwn(THEMES, value);
}
