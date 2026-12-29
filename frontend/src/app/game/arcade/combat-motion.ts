import { Blow, FighterState } from '../../core/arcade-snapshot';
import { damp } from '../engine/math';
import { CharacterPose } from './crowd';

/** Segundos desde el gesto hasta el contacto; el servidor usa el mismo. */
const IMPACT = 0.2;
const RECOVER = 0.26;
/** Congelar un instante a los dos al contacto es lo que hace sentir el golpe. */
const HIT_STOP: Record<Blow, number> = { JAB: 0.05, CROSS: 0.06, SMASH: 0.11, KICK: 0.13 };
const FALL = 0.28;
const RISE = 0.35;

export const isHeavy = (blow: Blow): boolean => blow === 'SMASH' || blow === 'KICK';

/** Gestos de una persona peleando. Solo animan: el servidor ya decidió quién golpeó a quién. */
export class CombatMotion {
  private swing = -1;
  private hurt = -1;
  private blow: Blow = 'JAB';
  private left = false;
  /** Segundos del gesto; nulo si no golpea. */
  private time: number | null = null;
  private stop = 0;
  private recoil = 0;
  private spin = 0;
  private down = 0;

  /** Congelado por un contacto. */
  get isStopped(): boolean {
    return this.stop > 0;
  }

  /** @returns El golpe que acaba de recibir, si hay uno nuevo. */
  observe({ swing = 0, blow = 'JAB', hurt = 0, hurtBlow = 'JAB' }: FighterState): Blow | null {
    const isFirst = this.swing < 0;
    if (!isFirst && swing !== this.swing) {
      this.blow = blow;
      this.left = blow === 'JAB';
      this.time = 0;
    }
    const isHit = !isFirst && hurt !== this.hurt;
    this.swing = swing;
    this.hurt = hurt;
    if (!isHit) {
      return null;
    }
    this.time = null; // Recibir corta el golpe propio.
    this.stop = HIT_STOP[hurtBlow];
    this.recoil = isHeavy(hurtBlow) ? 1 : 0.62;
    this.spin = (hurt % 2 ? 1 : -1) * (isHeavy(hurtBlow) ? 0.5 : 0.3);
    return hurtBlow;
  }

  /** El servidor confirma el contacto: su gesto salta al instante del impacto y se detiene. */
  connect(blow: Blow): void {
    this.blow = blow;
    this.left = blow === 'JAB';
    this.time = IMPACT;
    this.stop = HIT_STOP[blow];
  }

  pose(pose: CharacterPose, isFloored: boolean, dt: number): void {
    if (this.stop > 0) {
      this.stop -= dt;
    } else {
      this.advance(isFloored, dt);
    }
    const reach = this.time === null ? 0 : extension(this.time);
    const isKick = this.blow === 'KICK';
    pose.punchLeft = this.left && !isKick ? reach : reach * 0.15;
    pose.punchRight = !this.left && !isKick ? reach : reach * 0.15;
    pose.kick = isKick ? Math.max(0, reach) : 0;
    // La cadera acompaña al brazo: así pesa.
    pose.twist = (this.left ? -1 : 1) * reach * (isKick ? 0.2 : 0.55) + this.spin * this.recoil;
    pose.recoil = this.recoil;
    pose.lying = this.down;
    if (this.down > 0) {
      const flight = this.down < 1 && isFloored ? Math.sin(this.down * Math.PI) * 0.7 : 0;
      pose.position.y = Math.max(pose.position.y, flight);
    }
  }

  private advance(isFloored: boolean, dt: number): void {
    if (this.time !== null && (this.time += dt) > IMPACT + RECOVER) {
      this.time = null;
    }
    this.recoil = damp(this.recoil, 0, 7, dt);
    this.down = Math.max(0, Math.min(1, this.down + dt / (isFloored ? FALL : -RISE)));
  }
}

/** Carga hacia atrás, sale disparado y vuelve despacio. */
function extension(time: number): number {
  if (time < IMPACT * 0.55) {
    return -0.55 * Math.sin((time / (IMPACT * 0.55)) * (Math.PI / 2));
  }
  if (time <= IMPACT) {
    const t = (time - IMPACT * 0.55) / (IMPACT * 0.45);
    return -0.55 + 1.55 * t * t;
  }
  const back = Math.min(1, (time - IMPACT) / RECOVER);
  return (1 - back) * (1 - back);
}
