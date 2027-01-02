import { parseReceipt, toRows, type TextLine } from './parse-receipt';

/** Baut Zeilen; "|" trennt Teile, die die Erkennung einzeln liefert. */
function receipt(text: string): TextLine[] {
  return text
    .trim()
    .split('\n')
    .flatMap((row, index) =>
      row.split('|').map((part, column) => ({
        text: part.trim(),
        x: column * 300,
        y: index * 30 + column * 4,
        height: 20,
      })),
    );
}

const read = (text: string) => parseReceipt(receipt(text), '2026-12-31');

it('setzt getrennt erkannte Teile einer Zeile zusammen', () => {
  expect(toRows(receipt('SUMME | 42,80\nBAR | 50,00').reverse())).toEqual(['SUMME 42,80', 'BAR 50,00']);
});

it('liest einen Supermarkt-Bon', () => {
  expect(
    read(`
      REWE Markt GmbH
      Musterstr. 1
      12345 Berlin
      BANANEN | 1,99 B
      KAFFEE | 40,81 B
      Zwischensumme | 42,80
      SUMME | EUR 42,80
      Geg. BAR | EUR 50,00
      Rückgeld | EUR 7,20
      A= 19,0% Netto | 1,00
      Gesamtbetrag MwSt | 2,80
      30.12.2026 | 17:45 Uhr`),
  ).toEqual({ merchant: 'REWE', cents: 4280, date: '2026-12-30', category: 'groceries' });
});

it('hält eine Netto-Zeile nicht für den Händler Netto', () => {
  expect(read('Trattoria Roma\nHauptstraße 5\nNetto | 10,00\nGesamt | 11,90')).toMatchObject({
    merchant: 'Trattoria Roma',
    cents: 1190,
    category: 'leisure',
  });
});

it('versteht Tausenderpunkt, Punkt als Komma und einen Betrag in der nächsten Zeile', () => {
  expect(read('IKEA\nSumme | 1.234,56').cents).toBe(123456);
  expect(read('Shell\nTotal | 60.10').cents).toBe(6010);
  expect(read('Aral\nZu zahlen\n55,20 EUR').cents).toBe(5520);
});

it('rät nicht, wenn etwas fehlt', () => {
  expect(read('Kiosk am Eck\nCola | 2,50\n12.13.2026')).toEqual({
    merchant: 'Kiosk am Eck',
    cents: null,
    date: null,
    category: null,
  });
  expect(read('Kiosk\n05.01.2027').date).toBeNull();
  expect(parseReceipt([])).toEqual({ merchant: null, cents: null, date: null, category: null });
});
