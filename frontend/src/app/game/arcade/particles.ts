import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Points,
  ShaderMaterial,
} from 'three';

export interface Burst {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: Color;
  readonly count?: number;
  /** Metros por segundo hacia fuera. */
  readonly speed?: number;
  readonly rise?: number;
  readonly gravity?: number;
  /** Metros. */
  readonly size?: number;
  readonly life?: number;
  /** Luz en vez de humo. */
  readonly glow?: boolean;
  readonly spread?: number;
}

/** Reserva fija de partículas: chispas, humo, polvo y explosiones en una sola llamada. */
export class Particles {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly positions: BufferAttribute;
  private readonly colors: BufferAttribute;
  private readonly sizes: BufferAttribute;
  private readonly velocity: Float32Array;
  private readonly tint: Float32Array;
  private readonly state: Float32Array;
  private cursor = 0;

  constructor(private readonly capacity = 900) {
    this.positions = new BufferAttribute(new Float32Array(capacity * 3), 3);
    this.colors = new BufferAttribute(new Float32Array(capacity * 4), 4);
    this.sizes = new BufferAttribute(new Float32Array(capacity), 1);
    this.velocity = new Float32Array(capacity * 4);
    this.tint = new Float32Array(capacity * 4);
    this.state = new Float32Array(capacity * 3); // Vida, vida inicial y tamaño.
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('aColor', this.colors);
    geometry.setAttribute('aSize', this.sizes);
    this.points = new Points(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        // Color ya multiplicado: el mismo material sirve para humo (alfa) y para luz (alfa cero).
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `
          attribute vec4 aColor;
          attribute float aSize;
          varying vec4 vColor;
          void main() {
            vColor = aColor;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * view;
            gl_PointSize = aSize * 900.0 / max(1.0, -view.z);
          }`,
        fragmentShader: /* glsl */ `
          varying vec4 vColor;
          void main() {
            float level = 1.0 - smoothstep(0.15, 0.5, length(gl_PointCoord - 0.5));
            gl_FragColor = vColor * level;
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  emit(burst: Burst): void {
    const { count = 8, speed = 2, rise = 1.5, gravity = 6, size = 0.3, life = 0.6 } = burst;
    const { spread = 0.2, glow = false, color } = burst;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const angle = Math.random() * Math.PI * 2;
      const push = Math.random() * speed;
      const jitter = () => (Math.random() - 0.5) * 2 * spread;
      this.positions.setXYZ(i, burst.x + jitter(), burst.y + jitter() * 0.5, burst.z + jitter());
      this.velocity.set(
        [Math.cos(angle) * push, rise * (0.4 + Math.random()), Math.sin(angle) * push, gravity],
        i * 4,
      );
      this.tint.set([color.r, color.g, color.b, glow ? 0 : 1], i * 4);
      const duration = life * (0.6 + Math.random() * 0.6);
      this.state.set([duration, duration, size * (0.6 + Math.random() * 0.8)], i * 3);
    }
  }

  update(dt: number): void {
    let visible = false;
    for (let i = 0; i < this.capacity; i++) {
      const s = i * 3;
      if (this.state[s] <= 0) {
        continue;
      }
      visible = true;
      this.state[s] = Math.max(0, this.state[s] - dt);
      const v = i * 4;
      this.velocity[v + 1] -= this.velocity[v + 3] * dt;
      this.positions.setXYZ(
        i,
        this.positions.getX(i) + this.velocity[v] * dt,
        Math.max(0.04, this.positions.getY(i) + this.velocity[v + 1] * dt),
        this.positions.getZ(i) + this.velocity[v + 2] * dt,
      );
      const left = this.state[s] / this.state[s + 1];
      const isLight = this.tint[v + 3] === 0;
      const level = isLight ? left : left * 0.55;
      this.colors.setXYZW(
        i,
        this.tint[v] * level,
        this.tint[v + 1] * level,
        this.tint[v + 2] * level,
        isLight ? 0 : level,
      );
      // El humo se ensancha al deshacerse; la chispa se encoge.
      this.sizes.setX(i, this.state[s + 2] * (isLight ? 0.4 + left * 0.6 : 1.9 - left));
    }
    this.points.visible = visible;
    this.positions.needsUpdate = this.colors.needsUpdate = this.sizes.needsUpdate = visible;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
