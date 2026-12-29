import { GameCommand, GameKind } from './panel-models';

export const GAMES: readonly { readonly id: GameKind; readonly name: string }[] = [
  { id: 'RACING', name: 'Racing Chaos' },
  { id: 'ZOMBIES', name: 'Zombie Apocalypse' },
  { id: 'ARENA', name: 'Survival Arena' },
];

export const nameOf = (game: GameKind): string => GAMES.find((g) => g.id === game)?.name ?? game;

/** Lo que escribe el público para cada orden. */
export const COMMAND_WORDS: Record<GameCommand, string> = {
  JOIN: 'JUGAR',
  TURBO: 'TURBO',
  SHIELD: 'ESCUDO',
  LEFT: 'IZQUIERDA',
  RIGHT: 'DERECHA',
  JUMP: 'SALTAR',
  REPAIR: 'REPARAR',
  ATTACK: 'ATACAR',
  DEFEND: 'DEFENDER',
  HEAL: 'CURAR',
  RELOAD: 'RECARGAR',
  RESCUE: 'RESCATAR',
  COLLECT: 'RECOGER',
  HIDE: 'ESCONDERSE',
  RUN: 'CORRER',
  SOLDIER: 'SOLDADO',
  MEDIC: 'MÉDICO',
  ENGINEER: 'INGENIERO',
  SCOUT: 'EXPLORADOR',
  SNIPER: 'FRANCOTIRADOR',
};
