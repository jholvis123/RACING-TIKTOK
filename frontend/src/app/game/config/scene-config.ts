/** Parámetros exclusivamente visuales. Ninguno afecta al resultado de la carrera. */
export const TRACK = {
  roadHalfWidth: 8,
  curbWidth: 1,
  barrierOffset: 11.5,
  laneCount: 5,
  laneSpacing: 2.9,
} as const;

export const CAMERA = {
  fov: 58,
  boostFov: 70,
  near: 0.3,
  far: 1600,
  distance: 9,
  /** Metros extra de separación a velocidad de referencia. */
  speedDistance: 1.6,
  height: 3.3,
  lookAhead: 9,
  lookHeight: 1.5,
  referenceSpeed: 65,
  headingRate: 5,
  zoomRate: 2.5,
  focusBlendRate: 3,
  /** Por encima de esta separación se corta de plano en vez de atravesar el escenario. */
  maxBlendDistance: 90,
} as const;

export const FOCUS = {
  /** Evita que la cámara salte cuando dos coches se disputan el liderato. */
  minHoldSeconds: 4,
} as const;

export const TRAFFIC = {
  carGap: 8,
  lateralRate: 3.2,
  backOffRate: 3,
} as const;

export const SYNC = {
  /** Retardo de representación que permite interpolar entre dos snapshots. */
  renderDelayMs: 220,
  maxExtrapolationMs: 300,
} as const;

export const VEHICLE = {
  wheelRadius: 0.34,
  lowDetailDistance: 75,
  labelDistance: 85,
  /** Más cerca que esto, la etiqueta taparía la escena. */
  labelMinDistance: 7.5,
  /** Un coche más próximo que esto taparía la cámara, así que no se dibuja. */
  hideDistance: 4.6,
} as const;

export const TURBO = {
  /** Reserva compartida por todos los coches: acota el coste de las partículas. */
  maxParticles: 500,
  particlesPerSecond: 60,
  particleLife: 0.5,
  /** Fracción de la velocidad del coche que conservan las chispas. */
  sparkInertia: 0.82,
  trailSamples: 11,
  trailSpacing: 1.1,
} as const;

export const RENDER = {
  maxPixelRatio: 2,
  shadowMapSize: 1024,
  shadowRange: 38,
} as const;
