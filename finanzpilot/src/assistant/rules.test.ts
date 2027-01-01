import { calculate, explain, findAmounts } from './rules';

const ask = (...questions: string[]) =>
  (calculate(questions) ?? explain(questions[questions.length - 1])).replace(/\u00A0/g, ' ');

describe('Beträge finden', () => {
  it.each([
    ['3.000 € und 150 Euro', [300000, 15000]],
    ['12,99 €', [1299]],
    ['12.50 €', []],
    ['50-30-20', []],
  ])('%s', (text, cents) => expect(findAmounts(text)).toEqual(cents));
});

describe('Antworten', () => {
  it('berechnet die Dauer eines Sparziels', () => {
    expect(ask('Wann habe ich 3.000 €, wenn ich 150 € im Monat spare?')).toContain(
      '1 Jahr und 8 Monate',
    );
    expect(ask('Ich spare 300 € im Monat für 1.000 €')).toContain('Letzte Rate: 100,00 €');
  });

  it('merkt sich das Ziel für eine Nachfrage', () => {
    expect(ask('Wann habe ich 3.000 €, wenn ich 150 € spare?', 'Und mit 250 €?')).toContain('**1 Jahr**');
  });

  it('teilt ohne Rundungsverlust auf', () => {
    const cents = findAmounts(ask('Teile 1.000,01 € nach 50-30-20 auf'));
    expect(cents[0]).toBe(100001);
    expect(cents[1] + cents[2] + cents[3]).toBe(100001);
  });

  it('rechnet Abos und Prozente', () => {
    expect(ask('Was kostet ein Abo für 12,99 € im Monat pro Jahr?')).toContain('155,88 €');
    expect(ask('Wie viel sind 2,5 % von 2.500 €?')).toContain('62,50 €');
  });

  it.each([
    'Wie viel habe ich diesen Monat für Lebensmittel ausgegeben?',
    'Welche Abonnements habe ich?',
    'Wie viel könnte ich monatlich sparen?',
  ])('erfindet keine eigenen Zahlen: %s', (question) => {
    expect(ask(question)).toContain('nicht genau beantworten');
  });

  it('erklärt Begriffe und gibt Unbekanntes zu', () => {
    expect(ask('Was sind Fixkosten?')).toContain('Miete');
    expect(ask('Wie groß sollte mein Notgroschen sein?')).toContain('drei bis sechs');
    expect(ask('Wie wird das Wetter?')).toContain('noch keine gute Antwort');
  });
});
