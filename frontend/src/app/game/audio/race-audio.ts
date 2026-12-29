import { Gearbox, SoundSource } from './car-sound';
import { CuePlayer, SoundCue } from './cue-player';

const SOUNDS = { engine: 'sounds/engine.ogg', skid: 'sounds/skid.ogg' } as const;
/** Coches que suenan a la vez. Más serían un ruido confuso. */
const VOICES = 4;
/** Metros a los que un coche suena la mitad de fuerte. */
const REFERENCE_DISTANCE = 9;
const MAX_DISTANCE = 70;
/** Segundos que tarda un ajuste: evita chasquidos. */
const SMOOTH = 0.05;
const RETUNE = 0.03;

const GAIN = {
  engine: 0.27,
  skid: 1.25,
  turbo: 0.6,
  blast: 0.9,
  thump: 0.8,
  others: 0.45,
} as const;

/** Hz entre los que cae el grave del encendido. */
const THUMP = { from: 170, to: 48 } as const;

export interface SoundSamples {
  readonly engine: AudioBuffer;
  readonly skid: AudioBuffer;
}

export type SoundState = 'cargando' | 'activo' | 'bloqueado' | 'apagado' | 'error';

/** Mezcla de motores, derrapes y turbo. Sirve igual en directo o para generar un archivo. */
export class SoundMix {
  private readonly voices: CarVoice[];

  constructor(
    private readonly context: BaseAudioContext,
    samples: SoundSamples,
    volume: number,
  ) {
    const master = new GainNode(context, { gain: volume });
    // Con varios coches juntos, evita que el sonido se rompa.
    const limiter = new DynamicsCompressorNode(context, {
      threshold: -10,
      knee: 6,
      ratio: 12,
      attack: 0.003,
      release: 0.2,
    });
    limiter.connect(master).connect(context.destination);
    const noise = createNoise(context);
    this.voices = Array.from(
      { length: VOICES },
      (_, index) => new CarVoice(context, samples, noise, limiter, index),
    );
  }

  /** `sources` llega ordenado: primero el coche que sigue la cámara y luego los más cercanos. */
  update(sources: readonly SoundSource[], dt: number, at = this.context.currentTime): void {
    const audible = sources
      .slice(0, VOICES)
      .filter((source, i) => i === 0 || source.distance < MAX_DISTANCE);
    const waiting = new Map(audible.map((source) => [source.id, source]));
    const free = this.voices.filter((voice) => !(voice.id !== null && waiting.has(voice.id)));
    for (const voice of this.voices) {
      const source = voice.id === null ? undefined : waiting.get(voice.id);
      if (source) {
        waiting.delete(source.id);
        voice.play(source, source === sources[0], dt, at);
      }
    }
    for (const voice of free) {
      const [source] = waiting.values();
      if (source) {
        waiting.delete(source.id);
        voice.take(source);
        voice.play(source, source === sources[0], dt, at);
      } else {
        voice.silence(at);
      }
    }
  }
}

/** Un coche: motor, neumáticos y turbo, con su lugar en el estéreo. */
class CarVoice {
  id: string | null = null;
  private gearbox = new Gearbox();
  private readonly engine: AudioBufferSourceNode;
  private readonly skid: AudioBufferSourceNode;
  private readonly tone: BiquadFilterNode;
  private readonly engineGain: GainNode;
  private readonly skidGain: GainNode;
  private readonly turboGain: GainNode;
  private readonly turboTone: BiquadFilterNode;
  /** Golpe al encender el turbo: un estallido de aire y un grave que cae. */
  private readonly blast: GainNode;
  private readonly thump: GainNode;
  private readonly thumpTone: OscillatorNode;
  private ignited = false;
  private readonly output: GainNode;
  private readonly panner: StereoPannerNode;

  constructor(
    context: BaseAudioContext,
    samples: SoundSamples,
    noise: AudioBuffer,
    destination: AudioNode,
    index: number,
  ) {
    const loop = (buffer: AudioBuffer) =>
      new AudioBufferSourceNode(context, { buffer, loop: true });
    const silent = () => new GainNode(context, { gain: 0 });
    this.engine = loop(samples.engine);
    this.skid = loop(samples.skid);
    const turbo = loop(noise);
    this.tone = new BiquadFilterNode(context, { type: 'lowpass', frequency: 800, Q: 0.5 });
    this.turboTone = new BiquadFilterNode(context, { type: 'bandpass', frequency: 500, Q: 0.6 });
    this.engineGain = silent();
    this.skidGain = silent();
    this.turboGain = silent();
    this.blast = silent();
    this.thump = silent();
    this.thumpTone = new OscillatorNode(context, { frequency: THUMP.to });
    const blastTone = new BiquadFilterNode(context, { type: 'bandpass', frequency: 1600, Q: 0.4 });
    this.output = silent();
    this.panner = new StereoPannerNode(context);
    this.engine.connect(this.tone).connect(this.engineGain).connect(this.output);
    this.skid.connect(this.skidGain).connect(this.output);
    turbo.connect(this.turboTone).connect(this.turboGain).connect(this.output);
    turbo.connect(blastTone).connect(this.blast).connect(this.output);
    this.thumpTone.connect(this.thump).connect(this.output);
    this.thumpTone.start();
    this.output.connect(this.panner).connect(destination);
    // Cada voz empieza en otro punto: dos copias a la vez sonarían a eco.
    this.engine.start(0, (samples.engine.duration * index) / VOICES);
    this.skid.start(0, (samples.skid.duration * index) / VOICES);
    turbo.start(0, (noise.duration * index) / VOICES);
  }

  take({ id, boost }: SoundSource): void {
    this.id = id;
    this.gearbox = new Gearbox();
    this.ignited = boost > 0; // Quien ya venía con turbo no lo enciende ahora.
  }

  play(source: SoundSource, focused: boolean, dt: number, at: number): void {
    const revs = this.gearbox.update(source.speed, dt);
    const { boost, skid } = source;
    set(this.engine.playbackRate, 0.8 + revs * 2.2 + boost * 0.2, at, RETUNE);
    set(this.tone.frequency, 500 + revs ** 2 * 6500 + boost * 3000, at);
    set(this.engineGain.gain, GAIN.engine * (0.45 + revs * 0.55), at);
    set(this.skid.playbackRate, 0.88 + skid * 0.2, at);
    set(this.skidGain.gain, GAIN.skid * skid, at);
    set(this.turboTone.frequency, 350 + boost * 900, at);
    set(this.turboGain.gain, GAIN.turbo * boost, at);
    this.ignite(boost, at);
    const distance = Math.max(0, source.distance - REFERENCE_DISTANCE);
    const attenuation = REFERENCE_DISTANCE / (REFERENCE_DISTANCE + distance);
    set(this.output.gain, focused ? 1 : GAIN.others * attenuation, at);
    set(this.panner.pan, focused ? 0 : Math.max(-0.8, Math.min(0.8, source.pan)), at);
  }

  private ignite(boost: number, at: number): void {
    if (this.ignited) {
      this.ignited = boost > 0.05;
      return;
    }
    if (boost < 0.1) {
      return;
    }
    this.ignited = true;
    this.thumpTone.frequency.setValueAtTime(THUMP.from, at);
    set(this.thumpTone.frequency, THUMP.to, at, 0.1);
    for (const [gain, level, decay] of [
      [this.blast.gain, GAIN.blast, 0.22],
      [this.thump.gain, GAIN.thump, 0.16],
    ] as const) {
      set(gain, level, at, 0.008);
      set(gain, 0, at + 0.06, decay);
    }
  }

  silence(at: number): void {
    this.id = null;
    set(this.output.gain, 0, at);
  }
}

/** Sonido de la pantalla en vivo. Sin él la carrera sigue: un fallo se anota y nada más. */
export class RaceAudio {
  private context: AudioContext | null = null;
  private mix: SoundMix | null = null;
  private cues: CuePlayer | null = null;
  private failed = false;
  private readonly gestures = new AbortController();

  /** `volume` entre 0 y 1; con 0 no se carga nada. */
  constructor(private readonly volume: number) {
    if (volume > 0) {
      void this.start();
    }
  }

  get state(): SoundState {
    if (this.volume === 0) {
      return 'apagado';
    }
    if (this.failed) {
      return 'error';
    }
    if (!this.mix) {
      return 'cargando';
    }
    return this.context?.state === 'running' ? 'activo' : 'bloqueado';
  }

  update(sources: readonly SoundSource[], cues: readonly SoundCue[], dt: number): void {
    if (this.context?.state === 'running') {
      this.mix?.update(sources, dt);
      cues.forEach((cue) => this.cues?.play(cue));
    }
  }

  dispose(): void {
    this.gestures.abort();
    this.mix = null;
    if (this.context && this.context.state !== 'closed') {
      this.context.close().catch(report);
    }
  }

  private async start(): Promise<void> {
    try {
      const context = new AudioContext();
      this.context = context;
      this.resumeOnGesture(context);
      const samples = await loadSamples(context, this.gestures.signal);
      this.mix = new SoundMix(context, samples, this.volume);
      this.cues = new CuePlayer(context, this.volume);
    } catch (error) {
      if (!this.gestures.signal.aborted) {
        this.failed = true;
        report(error);
      }
    }
  }

  /** Los navegadores no dejan sonar una página hasta que alguien la toca. */
  private resumeOnGesture(context: AudioContext): void {
    for (const type of ['pointerdown', 'keydown']) {
      addEventListener(
        type,
        () => {
          if (context.state === 'suspended') {
            context.resume().catch(report);
          }
        },
        { signal: this.gestures.signal },
      );
    }
  }
}

export async function loadSamples(
  context: BaseAudioContext,
  signal?: AbortSignal,
): Promise<SoundSamples> {
  const load = async (url: string) => {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`${url}: ${response.status}`);
    }
    return context.decodeAudioData(await response.arrayBuffer());
  };
  const [engine, skid] = await Promise.all([load(SOUNDS.engine), load(SOUNDS.skid)]);
  return { engine, skid };
}

function set(parameter: AudioParam, value: number, at: number, smooth = SMOOTH): void {
  parameter.setTargetAtTime(value, at, smooth);
}

/** Dos segundos de ruido: filtrado, es el rugido del turbo. */
function createNoise(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function report(error: unknown): void {
  console.error('Sin sonido', error);
}
