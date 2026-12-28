import { parseRenderOptions } from './render-options';

describe('parseRenderOptions', () => {
  it('usa atardecer y calidad alta si no se indica nada', () => {
    expect(parseRenderOptions('')).toEqual({ theme: 'atardecer', quality: 'alta', volume: 0.7 });
  });

  it('acepta los valores admitidos', () => {
    expect(parseRenderOptions('?ambiente=noche&calidad=baja&volumen=0')).toEqual({
      theme: 'noche',
      quality: 'baja',
      volume: 0,
    });
  });

  it('ignora valores desconocidos, incluidos los nombres heredados de Object', () => {
    expect(parseRenderOptions('?ambiente=toString&calidad=ultra&volumen=900')).toEqual({
      theme: 'atardecer',
      quality: 'alta',
      volume: 0.7,
    });
  });
});
