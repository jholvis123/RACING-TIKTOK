import {
  ArcadeSnapshot,
  ArenaWorldState,
  FighterState,
  ZombieWorldState,
} from '../../core/arcade-snapshot';
import { Interaction, RaceSnapshot, RacerState } from '../../core/race-snapshot';
import { VisualRacer } from '../state/snapshot-interpolator';

export function racerState(overrides: Partial<RacerState> = {}): RacerState {
  return {
    id: 'a',
    username: 'ana',
    color: '#ff0000',
    distance: 0,
    speed: 0,
    score: 0,
    position: 1,
    status: 'RACING',
    boosting: false,
    gold: false,
    finishTime: null,
    ...overrides,
  };
}

export function visualRacer(overrides: Partial<RacerState> = {}): VisualRacer {
  const state = racerState(overrides);
  return { state, distance: state.distance, speed: state.speed };
}

export function snapshot(
  serverTimeMs: number,
  racers: readonly RacerState[],
  raceId = 'r1',
): RaceSnapshot {
  return {
    raceId,
    raceName: 'Carrera',
    status: 'RUNNING',
    serverTimeMs,
    remainingSeconds: 100,
    racers,
    recentEvents: [],
    interaction: interaction(),
    viewers: null,
  };
}

export function interaction(overrides: Partial<Interaction> = {}): Interaction {
  return {
    likes: 0,
    likeGoal: 500,
    crowdBoost: false,
    finalSprint: false,
    spotlight: null,
    supporters: [],
    guide: {
      likesPerBoost: 50,
      bigGiftDiamonds: 30,
      legendaryGiftDiamonds: 500,
      finalSprintFactor: 2,
    },
    ...overrides,
  };
}

export function fighterState(overrides: Partial<FighterState> = {}): FighterState {
  return {
    id: 'a',
    username: 'ana',
    color: '#ff0000',
    look: 0,
    bot: false,
    x: 0,
    z: 0,
    heading: 0,
    health: 100,
    energy: 60,
    shield: 0,
    status: 'ALIVE',
    action: null,
    score: 0,
    position: 1,
    power: false,
    hidden: false,
    airborne: false,
    speed: 0,
    class: null,
    level: null,
    ammo: null,
    target: null,
    kills: 0,
    ...overrides,
  };
}

export function arcadeSnapshot(overrides: Partial<ArcadeSnapshot> = {}): ArcadeSnapshot {
  return {
    game: 'ARENA',
    roundId: 'p1',
    number: 1,
    status: 'RUNNING',
    serverTimeMs: 0,
    remainingSeconds: 100,
    fighters: [],
    recentEvents: [],
    viewers: null,
    won: null,
    zombies: null,
    arena: null,
    ...overrides,
  };
}

export function zombieWorld(overrides: Partial<ZombieWorldState> = {}): ZombieWorldState {
  return {
    wave: 1,
    waves: 5,
    remaining: 3,
    breakSeconds: 0,
    baseHealth: 100,
    foggy: false,
    zombies: [],
    barricades: [-10, -5, 0, 5, 10].map((x) => ({ x, health: 100 })),
    supplies: [],
    turrets: [],
    ...overrides,
  };
}

export function arenaWorld(overrides: Partial<ArenaWorldState> = {}): ArenaWorldState {
  return {
    alive: 3,
    zone: { x: 0, z: 0, radius: 44 },
    nextZone: { x: 0, z: 0, radius: 30 },
    hazards: [],
    crates: [],
    ...overrides,
  };
}
