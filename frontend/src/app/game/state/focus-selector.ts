import { FOCUS } from '../config/scene-config';
import { RacerState } from '../../core/race-snapshot';

/** Elige a quién sigue la cámara: el líder, sin cambiar de plano demasiado a menudo. */
export class FocusSelector {
  private focusedId: string | null = null;
  private heldSeconds = 0;

  update(racers: readonly Pick<RacerState, 'id' | 'position'>[], dt: number): string | null {
    this.heldSeconds += dt;
    const leader = racers.reduce<(typeof racers)[number] | null>(
      (best, racer) => (!best || racer.position < best.position ? racer : best),
      null,
    );
    const focusGone = !racers.some((racer) => racer.id === this.focusedId);
    const wantsChange = leader?.id !== this.focusedId;
    if (focusGone || (wantsChange && this.heldSeconds >= FOCUS.minHoldSeconds)) {
      this.focusedId = leader?.id ?? null;
      this.heldSeconds = 0;
    }
    return this.focusedId;
  }
}
