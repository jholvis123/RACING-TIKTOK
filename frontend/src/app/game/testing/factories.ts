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
