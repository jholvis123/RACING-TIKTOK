import { GameCommand, GameKind, StageState } from '../../core/arcade-snapshot';

export type { GameCommand, GameKind };

export interface PanelInfo {
  readonly sessions: readonly string[];
  /** El servidor guarda partidas. */
  readonly hasHistory: boolean;
  readonly canSimulate: boolean;
}

export interface SessionState {
  readonly stage: StageState;
  readonly status: 'WAITING' | 'COUNTDOWN' | 'RUNNING' | 'FINISHED';
  readonly participants: number;
  readonly remainingSeconds: number;
  readonly viewers: number | null;
  readonly lunaEvents: boolean;
  /** Circuito fijo; nulo si va rotando. */
  readonly circuit: string | null;
  readonly circuits: readonly { readonly id: string; readonly name: string }[];
}

export interface ServerState {
  readonly live: {
    /** Segundos desde la última señal del Bridge; nulo si aún no ha dado ninguna. */
    readonly bridgeSeconds: number | null;
    readonly received: number;
    readonly duplicates: number;
    readonly rejected: number;
    readonly eventsPerSecond: number;
    readonly stepMs: number;
    readonly worstStepMs: number;
  };
  readonly memoryMb: number;
  readonly cpuSeconds: number;
  readonly uptimeSeconds: number;
}

export interface Player {
  readonly position: number;
  readonly username: string;
  readonly bot: boolean;
  readonly score: number;
  readonly status: string;
}

export interface GameSettings {
  readonly countdownSeconds: number;
  readonly roundSeconds: number;
  readonly resultsSeconds: number;
  readonly autoStart: boolean;
  readonly maxPlayers: number;
  readonly minFighters: number;
  readonly inactiveSeconds: number;
  readonly commandsEnabled: boolean;
  readonly disabledCommands: readonly GameCommand[];
  readonly commandIntervalSeconds: number;
  readonly cooldowns: Partial<Record<GameCommand, number>>;
  readonly giftsEnabled: boolean;
  readonly maxGiftPowers: number;
  readonly giftPowerSeconds: number;
  readonly bigGiftDiamonds: number;
  readonly legendaryGiftDiamonds: number;
  readonly waves: number;
}

export interface SettingsOfGame {
  readonly settings: GameSettings;
  readonly commands: readonly GameCommand[];
}

export interface RoundSummary {
  readonly id: string;
  readonly game: GameKind;
  readonly number: number;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly participants: number;
  /** Solo en juegos de equipo. */
  readonly won: boolean | null;
  readonly winner: string | null;
}

export interface RoundStanding {
  readonly position: number;
  readonly username: string;
  readonly score: number;
  readonly survived: boolean;
}

export interface Stats {
  readonly games: readonly {
    readonly game: GameKind;
    readonly rounds: number;
    readonly participants: number;
    readonly teamWins: number;
  }[];
  readonly top: readonly {
    readonly username: string;
    readonly rounds: number;
    readonly wins: number;
  }[];
}

export interface LogLine {
  readonly at: string;
  readonly level: string;
  readonly source: string;
  readonly message: string;
}

export interface GiftSample {
  readonly id: string;
  readonly name: string;
  readonly diamonds: number;
}

export interface SimulatorCatalog {
  readonly gifts: readonly GiftSample[];
  /** Sesiones cuyo público participa solo. */
  readonly automatic: readonly string[];
}

export type SimulatorAction =
  | 'JOIN'
  | 'FOLLOW'
  | 'COMMENT'
  | 'ORDERS'
  | 'LIKE'
  | 'GIFT'
  | 'STREAK'
  | 'LEAVE'
  | 'RECONNECT'
  | 'REPEAT_LAST'
  | 'AUTO_ON'
  | 'AUTO_OFF';

export interface SimulatorRequest {
  readonly action: SimulatorAction;
  readonly count?: number;
  readonly giftId?: string;
  readonly text?: string;
}

export interface SimulatorReport {
  readonly sent: number;
  readonly outcomes: Partial<Record<'ACCEPTED' | 'DUPLICATE' | 'RACE_FULL' | 'IGNORED', number>>;
  readonly auto: boolean;
}

export type Order = 'start' | 'pause' | 'resume' | 'finish' | 'restart' | 'vote' | 'luna';
