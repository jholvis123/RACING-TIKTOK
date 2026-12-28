import { MeshStandardMaterial, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

import { THEMES } from '../theme/theme';
import { createThemeUniforms } from '../theme/theme-uniforms';
import { patchShader } from './shader-patch';

function compile(material: MeshStandardMaterial, fragmentShader: string) {
  const shader = { uniforms: {}, vertexShader: '', fragmentShader };
  material.onBeforeCompile(
    shader as unknown as WebGLProgramParametersWithUniforms,
    null as unknown as WebGLRenderer,
  );
  return shader;
}

describe('patchShader', () => {
  const uniforms = createThemeUniforms(THEMES.atardecer);
  const patch = {
    uniforms: { uFog: uniforms.uFog },
    fragment: { '#include <common>': 'uniform vec3 uFog;' },
    key: 'prueba',
  };

  it('sustituye el fragmento y comparte los uniformes', () => {
    const shader = compile(patchShader(new MeshStandardMaterial(), patch), '#include <common>');
    expect(shader.fragmentShader).toBe('uniform vec3 uFog;');
    expect(shader.uniforms).toHaveProperty('uFog', uniforms.uFog);
  });

  it('falla de forma visible si Three.js cambia sus fragmentos', () => {
    const material = patchShader(new MeshStandardMaterial(), patch);
    expect(() => compile(material, 'void main() {}')).toThrow(/#include <common>/);
  });
});
