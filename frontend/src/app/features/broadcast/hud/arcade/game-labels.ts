import { GameCommand, GameKind, RoundStatus } from '../../../../core/arcade-snapshot';

export const GAME_NAMES: Record<GameKind, string> = {
  RACING: 'Racing Chaos',
  ZOMBIES: 'Zombie Apocalypse',
  ARENA: 'Survival Arena',
};

export const ROUND_LABELS: Record<RoundStatus, string> = {
  WAITING: 'Escribe JUGAR para entrar',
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
    { command: 'REPAIR', word: 'REPARAR', text: 'refuerza la barrera' },
    { command: 'HEAL', word: 'CURAR', text: 'cura al equipo' },
    { command: 'RESCUE', word: 'RESCATAR', text: 'levanta a un caído' },
    { command: 'RELOAD', word: 'RECARGAR', text: 'llena tu munición' },
    { command: 'COLLECT', word: 'RECOGER', text: 'toma suministros' },
    { command: 'DEFEND', word: 'DEFENDER', text: 'recibes menos daño' },
    { command: 'HIDE', word: 'ESCONDERSE', text: 'no te atacan' },
    { command: 'MEDIC', word: 'MÉDICO', text: 'elige tu clase' },
    { command: 'ENGINEER', word: 'INGENIERO', text: 'elige tu clase' },
  ],
  ARENA: [
    { command: 'RUN', word: 'CORRER', text: 've a la zona segura' },
    { command: 'ATTACK', word: 'ATACAR', text: 'golpea al más cercano' },
    { command: 'JUMP', word: 'SALTAR', text: 'esquiva el temblor' },
    { command: 'DEFEND', word: 'DEFENDER', text: 'bloquea golpes' },
    { command: 'HEAL', word: 'CURAR', text: 'recupera vida' },
    { command: 'HIDE', word: 'ESCONDERSE', text: 'nadie te ve' },
    { command: 'LEFT', word: 'IZQUIERDA', text: 'cambia de rumbo' },
    { command: 'RIGHT', word: 'DERECHA', text: 'cambia de rumbo' },
  ],
};
