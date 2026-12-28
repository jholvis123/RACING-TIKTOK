import { parseRenderOptions } from './render-options';

describe('parseRenderOptions', () => {
  it('usa atardecer y calidad alta si no se indica nada', () => {
    expect(parseRenderOptions('')).toEqual({ theme: 'atardecer', quality: 'alta' });
  });

  it('acepta los valores admitidos', () => {
    expect(parseRenderOptions('?ambiente=noche&calidad=baja')).toEqual({
      theme: 'noche',
      quality: 'baja',
    });
  });

  it('ignora valores desconocidos, incluidos los nombres heredados de Object', () => {
    expect(parseRenderOptions('?ambiente=toString&calidad=ultra')).toEqual({
      theme: 'atardecer',
      quality: 'alta',
    });
  });
});
