import { formatEuro, parseEuro } from './money';

describe('formatEuro', () => {
  it.each([
    [0, '0,00\u00A0€'],
    [5, '0,05\u00A0€'],
    [12550, '125,50\u00A0€'],
    [100000, '1.000,00\u00A0€'],
    [123456789, '1.234.567,89\u00A0€'],
    [-4280, '−42,80\u00A0€'],
  ])('formatiert %i Cent', (cents, expected) => {
    expect(formatEuro(cents)).toBe(expected);
  });

  it('zeigt auf Wunsch ein Plus, aber nicht bei null', () => {
    expect(formatEuro(4280, { showPlus: true })).toBe('+42,80\u00A0€');
    expect(formatEuro(0, { showPlus: true })).toBe('0,00\u00A0€');
  });

  it('lehnt Bruchteile von Cent ab', () => {
    expect(() => formatEuro(12.5)).toThrow(RangeError);
  });
});

describe('parseEuro', () => {
  it.each([
    ['125,50', 12550],
    ['42,8', 4280],
    ['1.234,56', 123456],
    ['1234', 123400],
    ['-12 €', -1200],
    ['−0,05', -5],
    ['-0', 0],
    ['0,29', 29],
  ])('liest "%s"', (input, expected) => {
    expect(parseEuro(input)).toBe(expected);
  });

  it.each(['', 'abc', '12.50', '1,234', '1.23,4', '1,2,3', '12,', '99999999999999999'])(
    'lehnt "%s" ab',
    (input) => {
      expect(parseEuro(input)).toBeNull();
    },
  );

  it('liest zurück, was formatEuro ausgibt', () => {
    for (const cents of [0, 1, -1, 99, 12550, -123456789]) {
      expect(parseEuro(formatEuro(cents))).toBe(cents);
    }
  });
});
