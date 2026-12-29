import { LiveEvent } from './race-snapshot';

/** Contrato de los juegos por partidas. Como en las carreras, cada estado llega completo. */
export type GameKind = 'RACING' | 'ZOMBIES' | 'ARENA';
export type RoundStatus = 'WAITING' | 'COUNTDOWN' | 'RUNNING' | 'FINISHED';
export type FighterStatus = 'ALIVE' | 'DOWN' | 'OUT';
export type SurvivorClass = 'SOLDIER' | 'MEDIC' | 'ENGINEER' | 'SCOUT' | 'SNIPER';
export type ZombieKind = 'NORMAL' | 'FAST' | 'TANK' | 'SPITTER' | 'BOSS';
export type Weapon = 'PISTOL' | 'SMG' | 'SHOTGUN' | 'RIFLE' | 'CANNON';
/** Los dos últimos tumban. */
export type Blow = 'JAB' | 'CROSS' | 'SMASH' | 'KICK';
export type HazardKind = 'LIGHTNING' | 'TRAP' | 'QUAKE' | 'FLOOD' | 'BEAST' | 'POISON';
export type GameCommand =
  | 'JOIN'
  | 'TURBO'
  | 'SHIELD'
  | 'LEFT'
  | 'RIGHT'
  | 'JUMP'
  | 'REPAIR'
  | 'ATTACK'
  | 'DEFEND'
  | 'HEAL'
  | 'RELOAD'
  | 'RESCUE'
  | 'COLLECT'
  | 'HIDE'
  | 'RUN'
  | SurvivorClass;

export interface FighterState {
  readonly id: string;
  readonly username: string;
  readonly color: string;
  /** Aspecto, de 0 a 999: el mismo para la misma persona. */
  readonly look: number;
  readonly bot: boolean;
  readonly x: number;
  readonly z: number;
  /** Radianes; 0 mira hacia +z. */
  readonly heading: number;
  /** Sobre 100, como la energía. */
  readonly health: number;
  readonly energy: number;
  readonly shield: number;
  readonly status: FighterStatus;
  readonly action: GameCommand | null;
  readonly score: number;
  readonly position: number;
  /** Ventaja temporal por un regalo. */
  readonly power: boolean;
  readonly hidden: boolean;
  readonly airborne: boolean;
  readonly speed: number;
  // Lo siguiente no viaja si vale lo de siempre: vacío, cero o falso.
  readonly class?: SurvivorClass;
  readonly level?: number;
  readonly ammo?: number;
  /** Zombi al que dispara. */
  readonly target?: number;
  readonly kills?: number;
  /** Acaba de entrar, escribir, tocar o regalar. */
  readonly active?: boolean;
  readonly weapon?: Weapon;
  /** De 0 a 100: sube con los toques. */
  readonly fury?: number;
  /** Golpes lanzados y recibidos: cuando el número cambia, hay uno nuevo. */
  readonly swing?: number;
  readonly blow?: Blow;
  readonly hurt?: number;
  readonly hurtBlow?: Blow;
  readonly hurtBy?: string;
  /** Tumbado por un golpe; se levantará. */
  readonly floored?: boolean;
}

export interface ZombieState {
  readonly id: number;
  readonly kind: ZombieKind;
  readonly x: number;
  readonly z: number;
  readonly health: number;
  readonly attacking: boolean;
  /** Está saliendo de la tierra. */
  readonly rising: boolean;
}

export interface GroundPoint {
  readonly id: number;
  readonly x: number;
  readonly z: number;
}

export interface BarricadeState extends GroundPoint {
  readonly angle: number;
  readonly health: number;
}

export interface BlastState extends GroundPoint {
  readonly radius: number;
}

export interface ZombieWorldState {
  readonly wave: number;
  readonly waves: number;
  readonly remaining: number;
  /** Segundos de descanso antes de la siguiente oleada. */
  readonly breakSeconds: number;
  /** Porcentaje del equipo en pie. */
  readonly teamHealth: number;
  readonly foggy: boolean;
  readonly zombies: readonly ZombieState[];
  readonly barricades: readonly BarricadeState[];
  readonly supplies: readonly GroundPoint[];
  readonly turrets: readonly GroundPoint[];
  readonly blasts: readonly BlastState[];
  /** Punto alrededor del que se mueve el grupo. */
  readonly rally: GroundPoint;
}

export interface ZoneState {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface HazardState extends GroundPoint {
  readonly kind: HazardKind;
  readonly radius: number;
  /** Segundos de aviso antes de hacer daño. */
  readonly warning: number;
}

export interface ArenaWorldState {
  readonly alive: number;
  readonly zone: ZoneState;
  readonly nextZone: ZoneState;
  readonly hazards: readonly HazardState[];
  readonly crates: readonly GroundPoint[];
  readonly knockouts: readonly KnockoutState[];
}

export interface KnockoutState {
  readonly id: number;
  readonly by: string | null;
  readonly victim: string;
}

export interface ArcadeSnapshot {
  readonly game: GameKind;
  readonly roundId: string;
  readonly number: number;
  readonly status: RoundStatus;
  readonly serverTimeMs: number;
  readonly remainingSeconds: number;
  /** Ordenados por puesto. */
  readonly fighters: readonly FighterState[];
  readonly recentEvents: readonly LiveEvent[];
  readonly viewers: number | null;
  /** Al terminar, si ganó el equipo; solo en juegos cooperativos. */
  readonly won: boolean | null;
  /** De 0 a 1: toques de quienes están fuera para la próxima ayuda. */
  readonly crowdHelp: number;
  /** Los regalos tienen efecto en la partida. */
  readonly gifts: boolean;
  readonly zombies: ZombieWorldState | null;
  readonly arena: ArenaWorldState | null;
}

export interface VoteState {
  readonly remainingSeconds: number;
  readonly options: readonly {
    readonly number: number;
    readonly game: GameKind;
    readonly votes: number;
  }[];
}

/** Qué se emite ahora. */
export interface StageState {
  readonly sessionId: string;
  readonly game: GameKind;
  readonly paused: boolean;
  readonly vote: VoteState | null;
  readonly luna: 'OFF' | 'CONNECTED' | 'UNREACHABLE';
  /** Página de Luna que se muestra en una esquina. */
  readonly lunaScreen: string | null;
  /** El juego espera y se ve el cuarto de Luna a pantalla completa. */
  readonly lunaRoom: boolean;
}
