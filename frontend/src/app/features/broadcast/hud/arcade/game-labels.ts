import { GameCommand, GameKind, RoundStatus } from '../../../../core/arcade-snapshot';

export const GAME_NAMES: Record<GameKind, string> = {
  RACING: 'Racing Chaos',
  ZOMBIES: 'Zombie Apocalypse',
  ARENA: 'Survival Arena',
};

export const ROUND_LABELS: Record<RoundStatus, string> = {
  WAITING: 'Escribe JUGAR y entras',
  COUNTDOWN: 'Empieza en',
  RUNNING: 'En juego',
  FINISHED: 'Próxima partida',
};

export interface CommandHelp {
  readonly command: GameCommand;
  readonly word: string;
  readonly text: string;
}

/** Órdenes que se enseñan, en el orden en que conviene aprenderlas. */
export const COMMAND_HELP: Record<GameKind, readonly CommandHelp[]> = {
  RACING: [
    { command: 'TURBO', word: 'TURBO', text: 'acelera a fondo' },
    { command: 'SHIELD', word: 'ESCUDO', text: 'aguanta un golpe' },
    { command: 'LEFT', word: 'IZQUIERDA', text: 'cambia de carril' },
    { command: 'RIGHT', word: 'DERECHA', text: 'cambia de carril' },
    { command: 'JUMP', word: 'SALTO', text: 'esquiva obstáculos' },
    { command: 'REPAIR', word: 'REPARAR', text: 'arregla tu coche' },
  ],
  ZOMBIES: [
    { command: 'ATTACK', word: 'ATACAR', text: 'ráfaga de disparos' },
    { command: 'COLLECT', word: 'RECOGER', text: 've a por un arma mejor' },
    { command: 'RESCUE', word: 'RESCATAR', text: 'levanta a un caído' },
    { command: 'HEAL', word: 'CURAR', text: 'cura al equipo' },
    { command: 'RUN', word: 'CORRER', text: 'escapa de la horda' },
    { command: 'REPAIR', word: 'REPARAR', text: 'levanta una barricada' },
    { command: 'LEFT', word: 'IZQUIERDA', text: 'explora ese lado' },
    { command: 'RIGHT', word: 'DERECHA', text: 'explora ese lado' },
    { command: 'MEDIC', word: 'MÉDICO', text: 'elige tu clase' },
    { command: 'ENGINEER', word: 'INGENIERO', text: 'elige tu clase' },
  ],
  ARENA: [
    { command: 'ATTACK', word: 'ATACAR', text: 'embiste al más cercano' },
    { command: 'DEFEND', word: 'DEFENDER', text: 'bloquea golpes' },
    { command: 'JUMP', word: 'SALTAR', text: 'esquiva el temblor' },
    { command: 'HEAL', word: 'CURAR', text: 'recupera vida' },
    { command: 'HIDE', word: 'ESCONDERSE', text: 'nadie te ve' },
    { command: 'LEFT', word: 'IZQUIERDA', text: 'cambia de rumbo' },
    { command: 'RIGHT', word: 'DERECHA', text: 'cambia de rumbo' },
  ],
};

/** Lo que se hace sin escribir: se enseña siempre, porque quien entra decide en segundos. */
export const GESTURES: Record<
  'ZOMBIES' | 'ARENA',
  { readonly tap: string; readonly rose: string }
> = {
  ZOMBIES: { tap: 'dispara más rápido', rose: 'lanza una granada' },
  ARENA: { tap: 'corre y escapa', rose: 'golpea al más cercano' },
};
