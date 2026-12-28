import { LiveEvent, RaceSnapshot, RaceStatus, RacerState } from '../core/race-snapshot';
import { modulo, seededRandom } from '../game/engine/math';
import { TrackPath } from '../game/track/track-path';

const STEP = 1 / 60;
const COUNTDOWN_SECONDS = 10;
const RACE_SECONDS = 180;
const RESULTS_SECONDS = 12;
const ACCELERATION = 14;
const BRAKING = 24;
/** Aceleración lateral admisible: determina cuánto hay que frenar en cada curva. */
const GRIP = 30;
const BRAKE_LOOKAHEAD = 60;
const LATE_JOIN_SECONDS = 15;
const MAX_EVENTS = 8;
const GIFTS = ['Rosa', 'Corazón', 'Corona'];
const COLORS = [
  '#ff2d55',
  '#0a84ff',
  '#ffd60a',
  '#30d158',
  '#bf5af2',
  '#ff9f0a',
  '#64d2ff',
  '#f2f2f7',
];

interface DevRacer {
  readonly id: string;
  readonly username: string;
  readonly color: string;
  readonly topSpeed: number;
  distance: number;
  speed: number;
  boostLeft: number;
  nextBoostIn: number;
  finishTime: number | null;
}

/**
 * SOLO DESARROLLO. Datos provisionales para ver la escena en movimiento sin backend.
 * No es el motor del juego: las reglas oficiales vivirán en .NET y esto se eliminará.
 */
export class DevRace {
  private readonly random = seededRandom(2024);
  private readonly speedLimits: Float32Array;
  private raceNumber = 1;
  private clock = 0;
  private phase: RaceStatus = 'COUNTDOWN';
  private phaseTime = 0;
  private pending = 0;
  private racers: DevRacer[] = [];
  private events: LiveEvent[] = [];
  private eventCount = 0;

  constructor(
    private readonly track: TrackPath,
    private readonly playerCount: number,
  ) {
    this.speedLimits = Float32Array.from({ length: Math.ceil(track.length) }, (_, d) => {
      const curvature = Math.abs(track.curvatureAt(d));
      return Math.sqrt(GRIP / Math.max(curvature, 1e-4));
    });
    this.fillGrid();
  }

  advance(seconds: number): void {
    this.pending += seconds;
    while (this.pending >= STEP) {
      this.pending -= STEP;
      this.step();
    }
  }

  snapshot(): RaceSnapshot {
    const ranked = [...this.racers].sort((a, b) => b.distance - a.distance);
    return {
      raceId: `dev-${this.raceNumber}`,
      raceName: `Gran Premio ${this.raceNumber}`,
      status: this.phase,
      serverTimeMs: this.clock * 1000,
      remainingSeconds: Math.max(0, this.phaseDuration() - this.phaseTime),
      racers: ranked.map((racer, index) => this.toState(racer, index + 1)),
      recentEvents: [...this.events],
    };
  }

  private toState(racer: DevRacer, position: number): RacerState {
    const running = this.phase === 'RUNNING';
    return {
      id: racer.id,
      username: racer.username,
      color: racer.color,
      distance: racer.distance,
      speed: racer.speed,
      score: Math.floor(racer.distance),
      position,
      status: running ? 'RACING' : this.phase === 'FINISHED' ? 'FINISHED' : 'READY',
      boosting: running && racer.boostLeft > 0,
      finishTime: racer.finishTime,
    };
  }

  private step(): void {
    this.clock += STEP;
    this.phaseTime += STEP;
    if (this.phaseTime >= this.phaseDuration()) {
      this.nextPhase();
    }
    if (this.phase === 'COUNTDOWN') {
      return;
    }
    if (
      this.phase === 'RUNNING' &&
      this.racers.length < this.playerCount &&
      this.phaseTime >= LATE_JOIN_SECONDS
    ) {
      this.addRacer(); // Demuestra la incorporación inmediata a mitad de carrera.
    }
    this.racers.forEach((racer) => this.move(racer));
  }

  private move(racer: DevRacer): void {
    const running = this.phase === 'RUNNING';
    if (running) {
      this.updateBoost(racer);
    }
    const boost = running && racer.boostLeft > 0 ? 1.3 : 1;
    const target = running
      ? Math.min(racer.topSpeed, this.brakingLimit(racer.distance)) * boost
      : 0;
    const rate = target > racer.speed ? ACCELERATION * boost : BRAKING;
    const change = Math.max(-rate * STEP, Math.min(rate * STEP, target - racer.speed));
    racer.speed = Math.max(0, racer.speed + change);
    racer.distance += racer.speed * STEP;
  }

  private updateBoost(racer: DevRacer): void {
    racer.boostLeft = Math.max(0, racer.boostLeft - STEP);
    racer.nextBoostIn -= STEP;
    if (racer.nextBoostIn <= 0) {
      racer.boostLeft = 4;
      racer.nextBoostIn = 12 + this.random() * 22;
      const gift = {
        name: GIFTS[Math.floor(this.random() * GIFTS.length)],
        count: 1 + Math.floor(this.random() * 5),
      };
      this.addEvent({ type: 'GIFT', username: racer.username, gift });
      if (this.random() < 0.3) {
        this.addEvent({ type: 'FOLLOW', username: racer.username });
      }
    }
  }

  /** Velocidad máxima ahora para poder tomar las curvas que vienen. */
  private brakingLimit(distance: number): number {
    let limit = Infinity;
    for (let ahead = 0; ahead <= BRAKE_LOOKAHEAD; ahead += 6) {
      const cell = Math.floor(modulo(distance + ahead, this.track.length));
      limit = Math.min(limit, Math.sqrt(this.speedLimits[cell] ** 2 + 2 * BRAKING * ahead));
    }
    return limit;
  }

  private phaseDuration(): number {
    if (this.phase === 'COUNTDOWN') return COUNTDOWN_SECONDS;
    return this.phase === 'RUNNING' ? RACE_SECONDS : RESULTS_SECONDS;
  }

  private nextPhase(): void {
    this.phaseTime = 0;
    if (this.phase === 'COUNTDOWN') {
      this.phase = 'RUNNING';
    } else if (this.phase === 'RUNNING') {
      this.phase = 'FINISHED';
      this.racers.forEach((racer) => (racer.finishTime = RACE_SECONDS));
    } else {
      this.phase = 'COUNTDOWN';
      this.raceNumber++;
      this.fillGrid();
    }
  }

  private fillGrid(): void {
    this.racers = [];
    const lateJoiners = this.playerCount > 1 ? 1 : 0;
    while (this.racers.length < this.playerCount - lateJoiners) {
      this.addRacer();
    }
  }

  private addEvent(event: Omit<LiveEvent, 'id'>): void {
    this.events.push({ id: `dev-event-${++this.eventCount}`, ...event });
    this.events = this.events.slice(-MAX_EVENTS);
  }

  private addRacer(): void {
    const n = this.racers.length + 1;
    this.racers.push({
      id: `dev-player-${n}`,
      username: `demo_${String(n).padStart(3, '0')}`,
      color: COLORS[(n - 1) % COLORS.length],
      topSpeed: 56 + this.random() * 8,
      distance: 0,
      speed: 0,
      boostLeft: 0,
      nextBoostIn: 4 + this.random() * 20,
      finishTime: null,
    });
    this.addEvent({ type: 'JOIN', username: this.racers[n - 1].username });
  }
}
