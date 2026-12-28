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
  /** Segundos de carrera al terminar; `null` mientras corre. */
  readonly finishTime: number | null;
}

export type LiveEventType = 'JOIN' | 'FOLLOW' | 'GIFT' | 'COMMENT';

/** Suceso del LIVE ya validado. El texto de los comentarios no se incluye: no está moderado. */
export interface LiveEvent {
  readonly id: string;
  readonly type: LiveEventType;
  readonly username: string;
  readonly gift?: GiftSummary;
}

export interface GiftSummary {
  readonly name: string;
  readonly count: number;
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
}
