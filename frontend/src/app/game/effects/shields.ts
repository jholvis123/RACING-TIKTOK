import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Matrix4,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

const MAX_SHIELDS = 220;

/** Burbujas de protección: una sola llamada de dibujo para todas. */
export class Shields {
  readonly mesh: InstancedMesh<SphereGeometry, ShaderMaterial>;
  private readonly matrix = new Matrix4();

  /** @param strength Con decenas de personas protegidas a la vez, menos brillo deja verlas. */
  constructor(color = '#58d8ff', strength = 1) {
    this.mesh = new InstancedMesh(
      new SphereGeometry(1, 18, 12),
      new ShaderMaterial({
        uniforms: {
          uColor: { value: new Color(color).multiplyScalar(strength) },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec3 vNormalView, vLocal;
          varying float vFacing;
          void main() {
            vLocal = position;
            vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vNormalView = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
            vFacing = abs(dot(vNormalView, normalize(-view.xyz)));
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vNormalView, vLocal;
          varying float vFacing;
          uniform vec3 uColor;
          uniform float uTime;
          void main() {
            float rim = pow(1.0 - vFacing, 2.2);
            float band = smoothstep(0.93, 1.0, sin(vLocal.y * 9.0 - uTime * 5.0));
            gl_FragColor = vec4(uColor * (rim * 1.25 + band * 0.22 + 0.05), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      MAX_SHIELDS,
    );
    this.mesh.name = 'shields';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  add(position: Vector3, radius: number, height: number): void {
    if (this.mesh.count < MAX_SHIELDS) {
      this.matrix
        .makeScale(radius, radius * 0.82, radius)
        .setPosition(position.x, position.y + height, position.z);
      this.mesh.setMatrixAt(this.mesh.count++, this.matrix);
    }
  }

  commit(dt: number): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.material.uniforms['uTime'].value += dt;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
