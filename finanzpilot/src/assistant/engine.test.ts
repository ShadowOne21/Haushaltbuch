import { today } from '@/domain/date';
import type { Transaction } from '@/domain/transactions';

import { createEngine, type ChatTurn, type LanguageModel } from './engine';
import { describeLedger, type AssistantData } from './facts';
import { answerFromLedger } from './ledger-answers';
import { buildPrompt, findUnknownAmounts } from './prompt';

const DAY = '2027-01-05';
const category = (id: string, name: string, parentId: string | null = null) =>
  ({ id, name, parentId, kind: 'expense', builtIn: true }) as const;

let nextId = 1;
const booking = (
  date: string,
  kind: Transaction['kind'],
  cents: number,
  description: string,
  categoryId: string | null = null,
): Transaction => ({
  id: nextId++, date, kind, cents, description, categoryId, accountId: 1,
  toAccountId: kind === 'transfer' ? 2 : null, valueDate: null, note: 'geheime Notiz', source: 'manual',
});

const account = { kind: 'checking', balanceDate: '2026-10-01', bankName: null, archived: false } as const;
const rule = (id: number, name: string, cents: number, more: object = {}) =>
  ({
    id, name, cents, kind: 'expense', interval: 'monthly', startDate: '2026-01-01', endDate: null,
    pattern: name, accountId: null, categoryId: null, skipped: [], ...more,
  }) as AssistantData['recurring'][number];

const ledger: AssistantData = {
  recurring: [
    rule(1, 'Netflix', 1299),
    rule(2, 'Versicherung', 12000, { interval: 'yearly' }),
    rule(3, 'Gehalt', 245000, { kind: 'income' }),
    rule(4, 'Altes Abo', 999, { endDate: '2026-12-31' }),
  ],
  accounts: [
    { ...account, id: 1, name: 'Giro', openingCents: 100000, iban: 'DE89370400440532013000' },
    { ...account, id: 2, name: 'Sparen', openingCents: 0, iban: null },
  ],
  categories: [
    category('groceries', 'Lebensmittel'),
    category('housing', 'Wohnen und Miete'),
    category('other', 'Sonstige Ausgaben'),
    category('drinks', 'Getränke', 'groceries'),
  ],
  transactions: [
    booking('2027-02-01', 'expense', 99999, 'Geplant', 'housing'),
    booking('2027-01-02', 'expense', 4280, 'REWE', 'groceries'),
    booking('2026-12-28', 'transfer', 20000, 'Rücklage'),
    booking('2026-12-20', 'refund', 1000, 'REWE', 'groceries'),
    booking('2026-12-12', 'expense', 500, 'Kiosk', 'drinks'),
    booking('2026-12-10', 'expense', 6000, 'REWE Markt', 'groceries'),
    booking('2026-12-01', 'expense', 85000, 'Vermieter', 'housing'),
    booking('2026-12-01', 'income', 245000, 'Arbeitgeber'),
    booking('2026-11-10', 'expense', 3000, 'Edeka', 'groceries'),
  ],
};

const plain = (text: string | null) => text?.replace(/\u00A0/g, ' ') ?? null;
const ask = (...questions: string[]) => plain(answerFromLedger(questions, ledger, DAY));

describe('Genaue Antworten aus den Buchungen', () => {
  it.each([
    ['Wie viel habe ich diesen Monat für Lebensmittel ausgegeben?', '42,80 €'],
    ['Wie viel habe ich im Dezember für Lebensmittel ausgegeben?', 'Dezember 2026 **55,00 €**'],
    ['Wieviel hab ich letzten Monat für Miete ausgegeben?', '850,00 €'],
    ['Wie viel habe ich im Dezember bei REWE ausgegeben?', '2 Buchungen mit zusammen **50,00 €**'],
    ['Wie hoch waren meine Ausgaben im Dezember 2026?', '**905,00 €**'],
    ['Wie viel habe ich 2026 ausgegeben?', '**935,00 €**'],
    ['Was habe ich letzten Monat verdient?', '**2.450,00 €**'],
    ['Wie viel ist im Dezember übrig geblieben?', '**1.545,00 €**'],
    ['Wofür habe ich im Dezember am meisten ausgegeben?', 'für **Wohnen und Miete**'],
    ['Wie hoch ist mein Kontostand?', 'Zusammen hast du **2.472,20 €**'],
    ['Wie viel habe ich im Dezember für Kleidung ausgegeben?', 'weder eine eindeutige Kategorie'],
    ['Wie viel habe ich im Oktober ausgegeben?', 'keine Buchungen'],
  ])('%s', (question, expected) => expect(ask(question)).toContain(expected));

  it('versteht Nachfragen', () => {
    const first = 'Wie viel habe ich im Dezember für Lebensmittel ausgegeben?';
    expect(ask(first, 'Und im November?')).toContain('November 2026 **30,00 €** für Lebensmittel');
    expect(ask(first, 'Und im November?', 'Und für Miete?')).toContain('November 2026 **0,00 €** für Wohnen');
  });

  it.each(['Welche Abos habe ich?', 'Wie hoch sind meine Fixkosten?', 'Was zahle ich im Monat für Abonnements?'])(
    '%s',
    (question) => {
      expect(ask(question)).toContain('**22,99 €** im Monat.\n\n• Netflix: 12,99 € monatlich\n• Versicherung: 120,00 € jährlich');
      expect(ask(question)).not.toMatch(/Gehalt|Altes/);
    },
  );

  it.each([
    'Welche Abos sollte ich kündigen?',
    'Warum habe ich im Dezember mehr ausgegeben als im November?',
    'Wie viel habe ich seit März ausgegeben?',
    'Wie viel habe ich im Restaurant ausgegeben?',
    'Wie viel habe ich im Schnitt pro Woche ausgegeben?',
    'Wie viel habe ich gestern ausgegeben?',
    'Wie hoch sind meine Lebensmittelausgaben?',
    'Wie viel Geld habe ich auf Sparen?',
    'Wie viel sollte ich ausgeben?',
    'Und im November?',
  ])('rät nicht: %s', (question) => expect(ask(question)).toBeNull());
});

it('fasst die Daten ohne IBAN, Notizen und geplante Buchungen zusammen', () => {
  const facts = plain(describeLedger(ledger, DAY));
  expect(facts).toContain('Giro 2.272,20 €, Sparen 200,00 €. Zusammen 2.472,20 €.');
  expect(facts).toContain('Dezember 2026: Einnahmen 2.450,00 €, Ausgaben 905,00 €, Überschuss 1.545,00 €');
  expect(facts).toContain('Dezember 2026 gegenüber November 2026: Ausgaben insgesamt 875,00 € mehr');
  expect(facts).toContain('Netflix 12,99 € monatlich');
  expect(facts).not.toMatch(/DE89|geheime|Geplant/);
  expect(describeLedger({ ...ledger, accounts: [], transactions: [] }, DAY)).toContain('noch keine');
});

it('findet Beträge, die nicht in den Daten stehen', () => {
  const sources = ['Ausgaben 905,00 €', 'Ich will 50 € sparen'];
  expect(findUnknownAmounts('Von 905 € sind 50,00 € machbar.', sources)).toEqual([]);
  expect(findUnknownAmounts('Spare 661,00 €.', sources).map(plain)).toEqual(['661,00 €']);
});

it('beginnt den gekürzten Verlauf mit einer Frage', () => {
  const history: ChatTurn[] = Array.from({ length: 9 }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    text: `T${index}`,
  }));
  expect(buildPrompt('', history).map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'user', 'assistant', 'user']);
});

describe('Wahl zwischen Regeln und KI', () => {
  async function run(question: string, ready: boolean, reply = '') {
    const complete = jest.fn<Promise<void>, Parameters<LanguageModel['complete']>>(
      async (_, { onText }) => onText(reply),
    );
    let text = '';
    let note = '';
    const engine = createEngine(
      async () => ({ ...ledger, transactions: ledger.transactions.map((item) => ({ ...item, date: today() })) }),
      { isReady: () => ready, complete },
    );
    await engine.reply([{ role: 'user', text: question }], {
      onText: (chunk) => (text += chunk),
      onNote: (next) => (note = next),
      signal: new AbortController().signal,
    });
    return { text, note, complete };
  }

  it('fragt das Modell nicht nach Summen und Rechnungen', async () => {
    for (const question of ['Wie viel habe ich ausgegeben?', '10 % von 2.500 €']) {
      const { note, complete } = await run(question, true);
      expect(complete).not.toHaveBeenCalled();
      expect(note).toBe('');
    }
  });

  it('kennzeichnet KI-Antworten und warnt vor unbekannten Beträgen', async () => {
    const harmless = await run('Hast du einen Tipp?', true, 'Ja.');
    expect(harmless.note).toBe('Vom KI-Modell geschrieben. Es kann sich irren.');
    expect((await run('Hast du einen Tipp?', true, 'Spare 661,00 €.')).note).toContain('661,00');
  });

  it('antwortet ohne Modell nach Regeln', async () => {
    const { text, complete } = await run('Wie wird das Wetter?', false);
    expect(text).toContain('noch keine gute Antwort');
    expect(complete).not.toHaveBeenCalled();
  });
});
