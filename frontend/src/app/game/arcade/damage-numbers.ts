import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

const LIFE = 0.75;
const CELL = 64;

interface Entry {
  x: number;
  y: number;
  z: number;
  value: number;
  heavy: boolean;
  left: number;
}

/** Cifras que saltan al golpear. Una textura con los diez dígitos y una sola llamada de dibujo. */
export class DamageNumbers {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly glyph: InstancedBufferAttribute;
  private readonly matrix = new Matrix4();
  private readonly texture = createDigits();
  private readonly pool: Entry[];
  private cursor = 0;

  constructor(capacity = 40) {
    this.pool = Array.from({ length: capacity }, () => ({
      x: 0,
      y: 0,
      z: 0,
      value: 0,
      heavy: false,
      left: 0,
    }));
    const geometry = new PlaneGeometry(1, 1);
    // Dígito, desplazamiento, opacidad y si es fuerte.
    this.glyph = new InstancedBufferAttribute(new Float32Array(capacity * 8), 4);
    geometry.setAttribute('iGlyph', this.glyph);
    this.mesh = new InstancedMesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uDigits: { value: this.texture } },
        vertexShader: /* glsl */ `
          attribute vec4 iGlyph;
          varying vec2 vUv;
          varying vec4 vGlyph;
          void main() {
            vUv = vec2((uv.x + iGlyph.x) / 10.0, uv.y);
            vGlyph = iGlyph;
            vec4 view = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
            view.xy += (position.xy + vec2(iGlyph.y, 0.0)) * instanceMatrix[0].x;
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uDigits;
          varying vec2 vUv;
          varying vec4 vGlyph;
          void main() {
            // Rojo: relleno. Verde: contorno.
            vec2 ink = texture2D(uDigits, vUv).rg;
            vec3 fill = mix(vec3(1.0), vec3(1.0, 0.72, 0.12), vGlyph.w);
            gl_FragColor = vec4(mix(vec3(0.05, 0.02, 0.08), fill, ink.r), ink.g * vGlyph.z);
            #include <colorspace_fragment>
          }`,
      }),
      capacity * 2,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  show(x: number, y: number, z: number, value: number, heavy: boolean): void {
    const entry = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    Object.assign(entry, { x, y, z, value: Math.min(99, value), heavy, left: LIFE });
  }

  update(dt: number): void {
    let count = 0;
    for (const entry of this.pool) {
      if (entry.left <= 0) {
        continue;
      }
      const age = 1 - entry.left / LIFE;
      const pop = 1 + Math.max(0, 1 - age * 7) * 0.7;
      const size = (entry.heavy ? 1.05 : 0.68) * pop;
      const digits = [...String(entry.value)].map(Number);
      digits.forEach((digit, i) => {
        this.matrix.makeScale(size, size, size);
        this.matrix.setPosition(entry.x, entry.y + age * 0.9, entry.z);
        this.mesh.setMatrixAt(count, this.matrix);
        const shift = (i - (digits.length - 1) / 2) * 0.58;
        this.glyph.setXYZW(count, digit, shift, Math.min(1, (1 - age) * 3), Number(entry.heavy));
        count++;
      });
      entry.left -= dt;
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.glyph.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

function createDigits(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 10;
  canvas.height = CELL;
  const context = canvas.getContext('2d');
  if (context) {
    context.font = `900 ${CELL * 0.8}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = CELL * 0.2;
    for (let digit = 0; digit < 10; digit++) {
      const x = (digit + 0.5) * CELL;
      context.strokeStyle = '#00ff00';
      context.strokeText(String(digit), x, CELL * 0.54);
      context.fillStyle = '#ffff00';
      context.fillText(String(digit), x, CELL * 0.54);
    }
  }
  return new CanvasTexture(canvas);
}
