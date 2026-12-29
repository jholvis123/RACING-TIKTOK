import { ArcadeSnapshot } from '../../../../core/arcade-snapshot';

export interface ArcadeAlert {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'danger' | 'info' | 'good';
}

const DANGER_BASE = 35;

/** Compara cada estado con el anterior y anuncia lo que acaba de cambiar. */
export class ArcadeAlerts {
  private previous: ArcadeSnapshot | null = null;
  /** El cierre dura varios segundos y se anuncia una sola vez. */
  private isClosing = false;

  observe(current: ArcadeSnapshot): ArcadeAlert | null {
    const { previous } = this;
    this.previous = current;
    if (!previous || previous.roundId !== current.roundId) {
      return null; // Al conectar no se anuncia lo que ya pasó.
    }
    if (current.status !== 'RUNNING') {
      return null;
    }
    if (previous.status !== 'RUNNING') {
      return current.game === 'ZOMBIES'
        ? { title: '¡Ya vienen!', detail: 'Defiende la base', tone: 'danger' }
        : { title: '¡A sobrevivir!', detail: 'Solo uno quedará en pie', tone: 'info' };
    }
    return current.game === 'ZOMBIES'
      ? zombies(previous, current)
      : (this.zone(previous, current) ?? arena(previous, current));
  }

  private zone(before: ArcadeSnapshot, now: ArcadeSnapshot): ArcadeAlert | null {
    const wasClosing = this.isClosing;
    this.isClosing = (now.arena?.zone.radius ?? 0) < (before.arena?.zone.radius ?? 0);
    return this.isClosing && !wasClosing
      ? { title: 'La zona se cierra', detail: 'Escribe CORRER', tone: 'danger' }
      : null;
  }
}

function zombies(before: ArcadeSnapshot, now: ArcadeSnapshot): ArcadeAlert | null {
  const [a, b] = [before.zombies, now.zombies];
  if (!a || !b) {
    return null;
  }
  const hasBoss = (world: typeof b) => world.zombies.some((z) => z.kind === 'BOSS');
  if (hasBoss(b) && !hasBoss(a)) {
    return { title: '¡Jefe a la vista!', detail: 'Todos a ATACAR', tone: 'danger' };
  }
  if (b.breakSeconds > 0 && a.breakSeconds === 0) {
    return {
      title: `Oleada ${a.wave} superada`,
      detail: 'Recarga y repara la barrera',
      tone: 'good',
    };
  }
  if (b.wave > a.wave || (a.breakSeconds > 0 && b.breakSeconds === 0)) {
    return { title: `Oleada ${b.wave} de ${b.waves}`, detail: 'Prepárate', tone: 'danger' };
  }
  if (b.baseHealth < DANGER_BASE && a.baseHealth >= DANGER_BASE) {
    return { title: 'Base en peligro', detail: 'Defiende el generador', tone: 'danger' };
  }
  const standing = (world: typeof b) => world.barricades.filter(({ health }) => health > 0).length;
  if (standing(b) < standing(a)) {
    return { title: 'Barrera rota', detail: 'Escribe REPARAR', tone: 'danger' };
  }
  return null;
}

function arena(before: ArcadeSnapshot, now: ArcadeSnapshot): ArcadeAlert | null {
  const [a, b] = [before.arena, now.arena];
  if (!a || !b) {
    return null;
  }
  if (b.alive <= 3 && a.alive > 3) {
    return { title: `Quedan ${b.alive}`, detail: 'Todo se decide aquí', tone: 'danger' };
  }
  if (b.crates.length > a.crates.length + 1) {
    return { title: 'Caen suministros', detail: 'Corre a por ellos', tone: 'good' };
  }
  return null;
}
