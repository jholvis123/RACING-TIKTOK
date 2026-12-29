import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

/** Barras de vida orientadas a la cámara. */
export class HealthBars {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly fill: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly matrix = new Matrix4();

  constructor(private readonly capacity = 160) {
    const geometry = new PlaneGeometry(1, 1);
    this.fill = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    this.tint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    geometry.setAttribute('iFill', this.fill);
    geometry.setAttribute('iTint', this.tint);
    this.mesh = new InstancedMesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: /* glsl */ `
          attribute vec2 iFill;
          attribute vec3 iTint;
          varying vec2 vUv, vFill;
          varying vec3 vTint;
          void main() {
            vUv = uv;
            vFill = iFill;
            vTint = iTint;
            vec4 view = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
            view.xy += position.xy * vec2(instanceMatrix[0].x, instanceMatrix[1].y);
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv, vFill;
          varying vec3 vTint;
          void main() {
            vec2 inside = step(vec2(0.03, 0.2), vUv) * step(vUv, vec2(0.97, 0.8));
            float x = (vUv.x - 0.03) / 0.94;
            vec3 color = mix(vec3(0.1, 0.02, 0.03), vTint, step(x, vFill.x));
            color = mix(color, vec3(0.25, 0.75, 1.0), step(x, vFill.y) * step(0.55, vUv.y));
            gl_FragColor = vec4(mix(vec3(0.01, 0.01, 0.03), color, inside.x * inside.y), 0.92);
            #include <colorspace_fragment>
          }`,
      }),
      capacity,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  /** `health` y `shield`, de 0 a 1. */
  add(x: number, y: number, z: number, width: number, health: number, shield = 0): void {
    const i = this.mesh.count;
    if (i >= this.capacity) {
      return;
    }
    this.matrix.makeScale(width, width * 0.17, 1).setPosition(x, y, z);
    this.mesh.setMatrixAt(i, this.matrix);
    this.fill.setXY(i, health, shield);
    const color = health > 0.55 ? GOOD : health > 0.28 ? FAIR : BAD;
    this.tint.setXYZ(i, color.r, color.g, color.b);
    this.mesh.count++;
  }

  commit(): void {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fill.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

const GOOD = new Color('#4ee06a');
const FAIR = new Color('#ffc02e');
const BAD = new Color('#ff4438');
