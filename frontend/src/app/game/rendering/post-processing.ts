import { Camera, HalfFloatType, Scene, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { RENDER } from '../config/scene-config';
import { Theme } from '../theme/theme';

/** Resplandor de las luces y acabado final, con desenfoque de velocidad durante el turbo. */
export class PostProcessing {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private effects = true;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, theme: Theme) {
    const target = new WebGLRenderTarget(8, 8, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(
      new Vector2(8, 8),
      theme.bloomStrength,
      RENDER.bloomRadius,
      theme.bloomThreshold,
    );
    this.finish = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uBoost: { value: 0 },
        uTime: { value: 0 },
        uVignette: { value: theme.vignette },
        uSaturation: { value: theme.saturation },
      },
      vertexShader: FINISH_VERTEX,
      fragmentShader: FINISH_FRAGMENT,
    });
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.finish);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    // El resplandor es difuso: a media resolución no se nota y cuesta la cuarta parte.
    this.bloom.setSize((width * pixelRatio) / 2, (height * pixelRatio) / 2);
  }

  /** Sin efectos conserva el suavizado y el color, y quita lo más costoso. */
  setEffects(enabled: boolean): void {
    this.bloom.enabled = enabled;
    this.effects = enabled;
  }

  render(dt: number, boost: number): void {
    const { uBoost, uTime } = this.finish.uniforms;
    uBoost.value = this.effects ? boost : 0;
    uTime.value = (uTime.value + dt) % 10;
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
  }
}

const FINISH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const FINISH_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  uniform float uBoost, uVignette, uSaturation, uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 offset = vUv - vec2(0.5, 0.47);
    float radius = length(offset * vec2(1.0, 1.15));
    vec3 color = texture2D(tDiffuse, vUv).rgb;
    if (uBoost > 0.01) {
      float reach = uBoost * 0.1 * smoothstep(0.2, 0.7, radius);
      float jitter = hash(vUv * 713.0 + uTime);
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        sum += texture2D(tDiffuse, vUv - offset * reach * (float(i) + jitter) / 8.0).rgb;
      }
      color = mix(color, sum / 8.0, smoothstep(0.16, 0.34, radius));
      float ray = atan(offset.y, offset.x) * 34.0;
      float streak = step(0.8, hash(vec2(floor(ray), floor(uTime * 14.0))))
        * (1.0 - smoothstep(0.0, 0.5, abs(fract(ray) - 0.5) * 2.2)) * smoothstep(0.34, 0.75, radius);
      color += vec3(0.55, 0.75, 1.0) * streak * uBoost * 0.2;
    }
    color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uSaturation);
    color = mix(color, color * color * (3.0 - 2.0 * color), 0.22);
    color *= 1.0 - uVignette * smoothstep(0.32, 0.8, radius);
    color += (hash(vUv * 917.0 + uTime) - 0.5) / 200.0; // Tramado contra las bandas del cielo.
    gl_FragColor = vec4(color, 1.0);
  }`;
