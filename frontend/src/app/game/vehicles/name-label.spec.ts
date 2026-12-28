import { shorten } from './name-label';

describe('shorten', () => {
  it('recorta los nombres largos sin partir caracteres', () => {
    expect(shorten('  ana ')).toBe('ana');
    expect(shorten('nombre_de_usuario_muy_largo')).toBe('nombre_de_usuar…');
    expect(Array.from(shorten('𝕬'.repeat(30)))).toHaveLength(16);
  });
});
