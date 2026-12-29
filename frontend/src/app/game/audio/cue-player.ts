/** Sonidos sueltos de los juegos por partidas. Se generan aquí: no hay archivos ni licencias. */
export type Cue =
  | 'jab'
  | 'smash'
  | 'swing'
  | 'shot'
  | 'heavyShot'
  | 'blast'
  | 'groan'
  | 'pickup'
  | 'arrive'
  | 'knockout';

export interface SoundCue {
  readonly cue: Cue;
  /** Metros hasta lo que mira la cámara. */
  readonly distance: number;
}

interface Voice {
  /** Hz al empezar y al terminar; sin tono si falta. */
  readonly tone?: readonly [number, number];
  readonly wave?: OscillatorType;
  /** Filtro del ruido, en Hz, al empezar y al terminar. */
  readonly noise?: readonly [number, number];
  readonly seconds: number;
  readonly gain: number;
  /** Veces por segundo que puede sonar: cien disparos a la vez son solo ruido. */
  readonly rate: number;
}

/** Un golpe es un chasquido corto, un cuerpo grave y muy poca cola. */
const VOICES: Record<Cue, Voice> = {
  jab: { tone: [190, 70], noise: [2600, 500], seconds: 0.11, gain: 0.5, rate: 9 },
  smash: { tone: [130, 34], noise: [1800, 180], seconds: 0.3, gain: 0.95, rate: 6 },
  swing: { noise: [700, 2200], seconds: 0.12, gain: 0.08, rate: 6 },
  shot: { tone: [240, 80], noise: [3800, 700], seconds: 0.09, gain: 0.17, rate: 12 },
  heavyShot: { tone: [150, 45], noise: [2400, 300], seconds: 0.2, gain: 0.32, rate: 6 },
  blast: { tone: [90, 26], noise: [1300, 90], seconds: 0.75, gain: 0.85, rate: 4 },
  groan: { tone: [96, 62], wave: 'sawtooth', seconds: 0.8, gain: 0.07, rate: 1.4 },
  pickup: { tone: [660, 1320], wave: 'triangle', seconds: 0.16, gain: 0.2, rate: 3 },
  arrive: { tone: [440, 880], wave: 'triangle', seconds: 0.3, gain: 0.16, rate: 2 },
  knockout: { tone: [320, 60], wave: 'triangle', seconds: 0.4, gain: 0.35, rate: 3 },
};
const HALF_DISTANCE = 9;
const MAX_DISTANCE = 34;

export class CuePlayer {
  private readonly nextAt = new Map<Cue, number>();
  private readonly noise: AudioBuffer;
  private readonly output: AudioNode;

  constructor(
    private readonly context: BaseAudioContext,
    volume: number,
  ) {
    const master = new GainNode(context, { gain: volume });
    const limiter = new DynamicsCompressorNode(context, { threshold: -12, ratio: 12 });
    limiter.connect(master).connect(context.destination);
    this.output = limiter;
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  play({ cue, distance }: SoundCue): void {
    const voice = VOICES[cue];
    const now = this.context.currentTime;
    if (distance > MAX_DISTANCE || now < (this.nextAt.get(cue) ?? 0)) {
      return;
    }
    this.nextAt.set(cue, now + 1 / voice.rate);
    const level = voice.gain / (1 + (distance / HALF_DISTANCE) ** 2);
    // Un poco distinto cada vez: repetido igual suena a máquina.
    const pitch = 0.9 + Math.random() * 0.2;
    const end = now + voice.seconds;
    const envelope = new GainNode(this.context, { gain: 0 });
    envelope.gain.setValueAtTime(level, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.connect(this.output);
    if (voice.tone) {
      const oscillator = new OscillatorNode(this.context, { type: voice.wave ?? 'sine' });
      oscillator.frequency.setValueAtTime(voice.tone[0] * pitch, now);
      oscillator.frequency.exponentialRampToValueAtTime(voice.tone[1] * pitch, end);
      oscillator.connect(envelope);
      oscillator.start(now);
      oscillator.stop(end);
    }
    if (voice.noise) {
      const filter = new BiquadFilterNode(this.context, { type: 'lowpass', Q: 0.7 });
      filter.frequency.setValueAtTime(voice.noise[0] * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(voice.noise[1], end);
      const source = new AudioBufferSourceNode(this.context, { buffer: this.noise });
      source.connect(filter).connect(envelope);
      source.start(now, Math.random() * 0.2);
      source.stop(end);
    }
  }
}
