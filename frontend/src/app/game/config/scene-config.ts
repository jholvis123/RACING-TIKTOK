/** Parámetros exclusivamente visuales. Ninguno afecta al resultado de la carrera. */
export const TRACK = {
  roadHalfWidth: 8,
  curbWidth: 1,
  barrierOffset: 11.5,
  laneCount: 5,
  laneSpacing: 2.9,
} as const;

export const CAMERA = {
  fov: 56,
  boostFov: 68,
  near: 0.3,
  far: 2500,
  distance: 7.8,
  /** Metros extra de separación a velocidad de referencia. */
  speedDistance: 0.7,
  height: 2.85,
  lookAhead: 6.5,
  lookHeight: 1.05,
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
  /** Coches con todo el detalle; el resto usa el modelo simplificado. */
  maxDetailed: 28,
  /** Tope de coches dibujados a la vez, muy por encima de los que caben en cámara. */
  maxVisible: 256,
  lowDetailDistance: 55,
  labelDistance: 60,
  /** Distancia a la que la etiqueta mide su tamaño natural; escala para verse siempre igual. */
  labelReferenceDistance: 11,
  /** Más cerca que esto, la etiqueta taparía la escena. */
  labelMinDistance: 6.5,
  /** Un coche más próximo que esto taparía la cámara, así que no se dibuja. */
  hideDistance: 6,
} as const;

export const TURBO = {
  /** Reserva compartida por todos los coches: acota el coste de las partículas. */
  maxParticles: 500,
  particlesPerSecond: 60,
  particleLife: 0.5,
  /** Fracción de la velocidad del coche que conservan las chispas. */
  sparkInertia: 0.82,
  trailSegments: 18,
  /** Metros. */
  trailLength: 9,
} as const;

/**
 * Orden de los objetos opacos. Lo que tapa a otros va antes: así la GPU no calcula píxeles que
 * quedarían ocultos. No altera la imagen.
 */
export const DRAW_ORDER = {
  cars: -1,
  ground: 10,
  sky: 11,
} as const;

/** Calidad automática: pasos que se bajan, en orden, cuando el equipo no llega a `minFps`. */
export const ADAPTIVE_QUALITY = {
  steps: [
    { effects: true, resolution: 1 },
    { effects: false, resolution: 1 },
    { effects: false, resolution: 0.75 },
    { effects: false, resolution: 0.6 },
  ],
  /** Menor que 30 porque algunas fuentes de captura limitan ellas mismas la imagen a 30 FPS. */
  minFps: 27,
  windowMs: 4000,
  /** Medidas malas seguidas que se exigen: un tirón aislado no debe empeorar la imagen. */
  slowWindows: 2,
  /** Tras arrancar o cambiar de paso, el equipo tarda en estabilizarse. */
  settleMs: 4000,
  /** Una pausa mayor es una pestaña oculta, no un equipo lento. */
  maxGapMs: 1000,
} as const;

export const RENDER = {
  maxPixelRatio: 1.5,
  shadowMapSize: 1536,
  shadowRange: 26,
  bloomRadius: 0.55,
} as const;
