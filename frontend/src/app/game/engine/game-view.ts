import { PerspectiveCamera, Scene } from 'three';

import { SoundSource } from '../audio/car-sound';
import { SoundCue } from '../audio/cue-player';
import { Theme } from '../theme/theme';
import { ThemeUniforms } from '../theme/theme-uniforms';

/** Una escena por juego. El dibujante no sabe cuál tiene delante. */
export interface GameView {
  readonly scene: Scene;
  /** Etiquetas y barras de vida: se dibujan aparte, sin efectos que les resten nitidez. */
  readonly overlay: Scene;
  readonly camera: PerspectiveCamera;
  readonly theme: Theme;
  readonly uniforms: ThemeUniforms;
  readonly actorCount: number;
  /** Líneas de velocidad, entre 0 y 1. */
  readonly speedEffect: number;
  readonly soundSources: readonly SoundSource[];
  /** Sonidos de este fotograma. */
  readonly cues: readonly SoundCue[];
  update(now: number, dt: number): void;
  dispose(): void;
}
