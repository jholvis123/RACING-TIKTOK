import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  ShaderMaterial,
} from 'three';

import { ArenaWorldState } from '../../core/arcade-snapshot';
import { damp } from '../engine/math';
import { NOISE_GLSL } from '../rendering/shader-patch';
import { ISLAND_RADIUS } from './island';

const WALL_HEIGHT = 15;

/** Zona segura: anillo azul, tormenta roja fuera y, en blanco, a dónde se cerrará. */
export class Zone {
  readonly group = new Group();
  private readonly wall: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly storm: Mesh<CircleGeometry, ShaderMaterial>;
  private readonly next: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly current = { x: 0, z: 0, radius: ISLAND_RADIUS };

  constructor(time: { value: number }) {
    this.wall = new Mesh(
      new CylinderGeometry(1, 1, WALL_HEIGHT, 72, 1, true).translate(0, WALL_HEIGHT / 2, 0),
      new ShaderMaterial({
        uniforms: { uTime: time, uRadius: { value: ISLAND_RADIUS } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime, uRadius;
          ${NOISE_GLSL}
          void main() {
            float around = vUv.x * max(8.0, uRadius) * 6.283;
            float veil = noise(vec2(around * 0.5, vUv.y * 5.0 - uTime * 0.9));
            float beam = pow(noise(vec2(around * 1.7, uTime * 0.7)), 3.0);
            float fade = pow(1.0 - vUv.y, 2.2);
            float foot = smoothstep(0.045, 0.0, vUv.y);
            vec3 color = vec3(0.1, 0.55, 1.0) * (0.16 + veil * 0.4 + beam * 0.8) * fade
              + vec3(0.5, 0.9, 1.0) * foot * 1.3;
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.storm = new Mesh(
      new CircleGeometry(ISLAND_RADIUS + 9, 72).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: { uTime: time, uZone: { value: [0, 0, ISLAND_RADIUS] } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        vertexShader: /* glsl */ `
          varying vec2 vPoint;
          void main() {
            vPoint = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vPoint;
          uniform float uTime;
          uniform vec3 uZone;
          ${NOISE_GLSL}
          void main() {
            float outside = length(vPoint - uZone.xy) - uZone.z;
            if (outside < 0.0) discard;
            float smoke = noise(vPoint * 0.3 + vec2(uTime * 0.5, -uTime * 0.3)) * 0.65
              + noise(vPoint * 1.1 - uTime * 0.8) * 0.35;
            vec3 color = mix(vec3(0.42, 0.03, 0.07), vec3(1.0, 0.2, 0.12), smoke);
            float alpha = (0.42 + smoke * 0.4) * smoothstep(0.0, 1.5, outside);
            gl_FragColor = vec4(color, alpha * smoothstep(${(ISLAND_RADIUS + 9).toFixed(1)}, ${ISLAND_RADIUS.toFixed(1)}, length(vPoint)));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.storm.position.y = 0.06;
    this.next = new Mesh(
      new RingGeometry(0.985, 1, 80).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: new Color('#ffffff'),
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.next.position.y = 0.08;
    this.group.name = 'zone';
    this.group.add(this.storm, this.wall, this.next);
  }

  update({ zone, nextZone }: ArenaWorldState, dt: number): void {
    this.current.x = damp(this.current.x, zone.x, 8, dt);
    this.current.z = damp(this.current.z, zone.z, 8, dt);
    this.current.radius = damp(this.current.radius, zone.radius, 8, dt);
    const { x, z } = this.current;
    const radius = Math.max(0.05, this.current.radius);
    this.wall.position.set(x, 0, z);
    this.wall.scale.set(radius, 1, radius);
    this.wall.material.uniforms['uRadius'].value = radius;
    this.storm.material.uniforms['uZone'].value = [x, z, radius];
    this.next.visible = nextZone.radius > 0.5 && nextZone.radius < zone.radius - 0.3;
    this.next.position.set(nextZone.x, 0.08, nextZone.z);
    this.next.scale.set(nextZone.radius, 1, nextZone.radius);
  }
}
