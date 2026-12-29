/**
 * Contrato de estado que consume la escena. Es el estado completo de la carrera
 * en un instante: tras una desconexión basta recibir uno para recuperarse.
 * Todos los valores los decide la fuente autoritativa, nunca la escena.
 */
export type RaceStatus = 'WAITING' | 'COUNTDOWN' | 'RUNNING' | 'FINISHED' | 'CANCELLED';

export type RacerStatus = 'READY' | 'RACING' | 'FINISHED' | 'DISCONNECTED';

export interface RacerState {
  readonly id: string;
  readonly username: string;
  readonly avatarUrl?: string;
  /** Color CSS hexadecimal, por ejemplo `#ff3355`. */
  readonly color: string;
  /** Metros recorridos desde la línea de salida, acumulados entre vueltas. */
  readonly distance: number;
  /** Metros por segundo. */
  readonly speed: number;
  readonly score: number;
  /** Puesto en la clasificación, desde 1. */
  readonly position: number;
  readonly status: RacerStatus;
  readonly boosting: boolean;
  /** Coche dorado, por un regalo legendario. */
  readonly gold: boolean;
  /** Segundos de carrera al terminar; `null` mientras corre. */
  readonly finishTime: number | null;
  /** Carril oficial, de 0 (izquierda) a 4. */
  readonly lane?: number;
  /** Sobre 100. */
  readonly energy?: number;
  readonly damage?: number;
  readonly shield?: boolean;
  readonly airborne?: boolean;
  readonly spinning?: boolean;
}

export type TrackItemKind = 'BOOST' | 'OIL' | 'ROCK' | 'RAMP' | 'METEOR';

export interface TrackItemState {
  readonly id: number;
  readonly kind: TrackItemKind;
  /** Metros desde la salida. */
  readonly distance: number;
  readonly lane: number;
  /** Segundos que tarda en caer, si es un meteorito. */
  readonly fall: number;
}

export type LiveEventType = 'JOIN' | 'FOLLOW' | 'GIFT' | 'COMMENT';

/** Suceso del LIVE ya validado. El texto de los comentarios no se incluye: no está moderado. */
export interface LiveEvent {
  readonly id: string;
  readonly type: LiveEventType;
  readonly username: string;
  readonly gift?: GiftSummary;
}

/** Categoría del regalo según el servidor: decide cómo se celebra. */
export type GiftTier = 'NORMAL' | 'BIG' | 'LEGENDARY';

export interface GiftSummary {
  readonly name: string;
  readonly count: number;
  readonly tier: GiftTier;
}

/** Lo que el público puede lograr ahora mismo. */
export interface Interaction {
  /** Likes de todo el público hacia el próximo turbo para todos. */
  readonly likes: number;
  readonly likeGoal: number;
  readonly crowdBoost: boolean;
  readonly finalSprint: boolean;
  /** A quién sigue la cámara por un regalo grande. */
  readonly spotlight: { readonly playerId: string; readonly tier: GiftTier } | null;
  /** Quienes más monedas han regalado en esta carrera, del primero al tercero. */
  readonly supporters: readonly Supporter[];
  readonly guide: Guide;
}

export interface Supporter {
  readonly username: string;
  readonly diamonds: number;
}

/** Reglas que la pantalla explica al público. */
export interface Guide {
  readonly likesPerBoost: number;
  readonly bigGiftDiamonds: number;
  readonly legendaryGiftDiamonds: number;
  readonly finalSprintFactor: number;
}

export interface RaceSnapshot {
  readonly raceId: string;
  readonly raceName: string;
  readonly status: RaceStatus;
  /** Reloj de la fuente autoritativa, en milisegundos. */
  readonly serverTimeMs: number;
  /** Segundos que faltan para el fin de la fase actual. */
  readonly remainingSeconds: number;
  readonly racers: readonly RacerState[];
  /** Últimos sucesos, del más antiguo al más reciente. */
  readonly recentEvents: readonly LiveEvent[];
  readonly interaction: Interaction;
  /** Espectadores del LIVE según TikTok; `null` si no hay un dato reciente. */
  readonly viewers: number | null;
  readonly circuit?: string | null;
  readonly circuitName?: string | null;
  readonly items?: readonly TrackItemState[] | null;
}
