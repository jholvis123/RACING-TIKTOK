import { FocusSelector } from './focus-selector';

const order = (...ids: string[]) => ids.map((id, i) => ({ id, position: i + 1 }));

describe('FocusSelector', () => {
  it('sigue al líder y espera antes de cambiar', () => {
    const focus = new FocusSelector();
    expect(focus.update(order('a', 'b'), 0)).toBe('a');
    expect(focus.update(order('b', 'a'), 1)).toBe('a');
    expect(focus.update(order('b', 'a'), 3.5)).toBe('b');
  });

  it('sigue a quien destaca el servidor y después vuelve al líder', () => {
    const focus = new FocusSelector();
    focus.update(order('a', 'b', 'c'), 0);
    expect(focus.update(order('a', 'b', 'c'), 0.1, 'c')).toBe('c');
    expect(focus.update(order('a', 'b', 'c'), 0.1, null)).toBe('a');
    expect(focus.update(order('a', 'b'), 0.1, 'ausente')).toBe('a');
  });

  it('cambia de inmediato si el jugador seguido desaparece', () => {
    const focus = new FocusSelector();
    focus.update(order('a', 'b'), 0);
    expect(focus.update(order('b'), 0.1)).toBe('b');
    expect(focus.update([], 0.1)).toBeNull();
  });
});
