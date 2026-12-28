import { readAccessKey } from './access-key';

describe('readAccessKey', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => history.replaceState(null, '', '/'));

  it('retira la clave del enlace, conserva lo demás y la recuerda al recargar', () => {
    history.replaceState(null, '', '/?calidad=baja#clave=secreta');
    expect(readAccessKey()).toBe('secreta');
    expect(location.href).not.toContain('secreta');
    expect(location.search).toBe('?calidad=baja');
    expect(readAccessKey()).toBe('secreta');
  });

  it('una clave nueva en el enlace sustituye a la anterior', () => {
    for (const key of ['vieja', 'nueva']) {
      history.replaceState(null, '', `/#clave=${key}`);
      readAccessKey();
    }
    expect(readAccessKey()).toBe('nueva');
  });

  it('sin clave devuelve un texto vacío', () => {
    expect(readAccessKey()).toBe('');
  });
});
