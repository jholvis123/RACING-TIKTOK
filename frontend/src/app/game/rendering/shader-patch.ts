import { IUniform, Material } from 'three';

export interface ShaderPatch {
  readonly uniforms: Record<string, IUniform>;
  /** Fragmento de Three.js → texto que lo sustituye. */
  readonly vertex?: Readonly<Record<string, string>>;
  readonly fragment?: Readonly<Record<string, string>>;
  /** Materiales con la misma clave comparten programa compilado. */
  readonly key: string;
}

/** Amplía un material estándar de Three.js conservando sus luces, sombras y niebla. */
export function patchShader<T extends Material>(material: T, patch: ShaderPatch): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, patch.uniforms);
    shader.vertexShader = replaceChunks(shader.vertexShader, patch.vertex);
    shader.fragmentShader = replaceChunks(shader.fragmentShader, patch.fragment);
  };
  material.customProgramCacheKey = () => patch.key;
  return material;
}

function replaceChunks(source: string, chunks: ShaderPatch['vertex'] = {}): string {
  return Object.entries(chunks).reduce((code, [chunk, replacement]) => {
    if (!code.includes(chunk)) {
      // Una actualización de Three.js puede renombrar fragmentos: mejor fallar que degradarse.
      throw new Error(`Three.js ya no incluye el fragmento de shader ${chunk}`);
    }
    return code.replace(chunk, () => replacement);
  }, source);
}

export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}`;
