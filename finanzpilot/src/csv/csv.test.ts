import type { ImportRecord } from '@/database/transactions-repository';
import type { Account } from '@/domain/accounts';
import type { NewTransaction, Transaction } from '@/domain/transactions';

import { exportCsv } from './export-csv';
import { balanceAfter, counterpartChanges, planImport, resolveEntries, suggestBalance } from './plan-import';
import { readStatement, type Statement } from './read-statement';

const utf8 = (text: string) => new TextEncoder().encode(text);
const read = (text: string) => readStatement(utf8(text));

const account = (change: Partial<Account>): Account => ({
  id: 1,
  name: 'Giro',
  kind: 'checking',
  openingCents: 100_000,
  balanceDate: '2026-12-29',
  iban: 'DE89370400440532013000',
  bankName: null,
  archived: false,
  ...change,
});
const giro = account({});
const savings = account({ id: 2, name: 'Tagesgeld', kind: 'call_money', iban: 'DE02120300000000202051' });
const card = account({ id: 3, name: 'Visa', kind: 'credit_card', iban: null });
const accounts = [giro, savings, card];

const booking = (change: Partial<Transaction>): Transaction => ({
  id: 1,
  kind: 'expense',
  accountId: 1,
  toAccountId: null,
  cents: 4280,
  date: '2026-12-30',
  valueDate: null,
  description: 'REWE',
  categoryId: 'groceries',
  note: null,
  source: 'manual',
  ...change,
});

describe('Bankdateien lesen', () => {
  it('überspringt den Vorspann, liest alte Umlaute und lässt Vorgemerktes aus', () => {
    const text = [
      '"Girokonto";"DE89370400440532013000"',
      '"Kontostand vom 31.12.2026:";"1.234,56 €"',
      '',
      '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"IBAN";"Betrag (€)"',
      '"30.12.26";"30.12.26";"Gebucht";"Ich";"Bäckerei; Süß";"Einkauf ""Brot""";"DE02120300000000202051";"-1.004,20"',
      '"29.12.26";"";"Gebucht";"Firma GmbH";"Ich";"Gehalt 12/26";"";"2.500"',
      '"31.12.26";"";"Vorgemerkt";"Ich";"Shell";"";"";"-50,00"',
    ].join('\r\n');
    // Windows-1252 unterscheidet sich von latin1 hier nur beim Eurozeichen.
    const statement = readStatement(
      Uint8Array.from(text.replace(/€/g, '\x80'), (character) => character.charCodeAt(0)),
    );
    expect(statement).toMatchObject({ pending: 1, unreadable: 0 });
    expect(statement.rows).toMatchObject([
      {
        date: '2026-12-30',
        valueDate: '2026-12-30',
        cents: -100_420,
        counterparty: 'Bäckerei; Süß',
        purpose: 'Einkauf "Brot"',
        counterpartyIban: 'DE02120300000000202051',
      },
      { date: '2026-12-29', valueDate: null, cents: 250_000, counterparty: 'Firma GmbH' },
    ]);
  });

  it('liest Saldo, Soll und Haben, ISO-Datum und Punkt als Komma', () => {
    const ing = read(
      'Buchung;Auftraggeber/Empfänger;Verwendungszweck;Saldo;Währung;Betrag;Währung\n' +
        '30.12.2026;REWE;x;900,00;EUR;-100,00;EUR\n28.12.2026;Lidl;y;1.000,00;EUR;-5,00;EUR\n28.12.2026;USA;y;1;USD;-5,00;USD',
    );
    expect(ing).toMatchObject({ balance: 90_000, unreadable: 1, rows: [{ cents: -10_000 }, { cents: -500 }] });
    expect(read('Datum;Beschreibung;Soll;Haben\n30.12.2026;A;12,00;\n30.12.2026;B;;7,00').rows).toMatchObject([
      { cents: -1200 },
      { cents: 700 },
    ]);
    expect(read('Date,Payee,Amount\n2026-12-30,Bar,-12.50').rows).toMatchObject([
      { date: '2026-12-30', cents: -1250, counterparty: 'Bar' },
    ]);
  });

  it('lehnt fremde Dateien verständlich ab', () => {
    expect(() => read('Hallo Welt')).toThrow('fehlen Spalten');
    expect(() => read('Datum;Betrag\nkaputt;kaputt')).toThrow('kein lesbarer Umsatz');
    expect(() => read('a\0b')).toThrow('keine Textdatei');
    expect(() => read(exportCsv([booking({})], accounts, []).slice(1))).toThrow('aus der App selbst');
  });
});

describe('Import planen', () => {
  const plan = (text: string, change: Partial<Parameters<typeof planImport>[0]> = {}) =>
    planImport({
      account: giro,
      statement: read(`Buchungstag;Empfänger;Verwendungszweck;IBAN;Betrag\n${text}`),
      accounts,
      categories: [
        { id: 'groceries', parentId: null, kind: 'expense', name: 'Lebensmittel', builtIn: true },
        { id: 'leisure', parentId: null, kind: 'expense', name: 'Freizeit', builtIn: true },
      ],
      rules: [],
      transactions: [],
      imports: [],
      ...change,
    });
  const saved = (entries: { key: string }[], accountId = 1): ImportRecord[] =>
    entries.map(({ key }, index) => ({ key, transactionId: index + 1, accountId }));

  it('erkennt schon importierte Umsätze, zählt aber zwei gleiche am selben Tag', () => {
    const twice = '30.12.2026;BVG;Ticket;;-3,50\n30.12.2026;BVG;Ticket;;-3,50';
    const first = plan(twice);
    expect(first.entries).toHaveLength(2);
    const again = plan(`${twice}\n30.12.2026;BVG;Ticket;;-3,50`, { imports: saved(first.entries) });
    expect(again).toMatchObject({ alreadyImported: 2, entries: [{ status: 'new' }] });
  });

  it('ordnet nur Bekanntes und Gelerntes zu', () => {
    const { entries } = plan(
      '30.12.2026;REWE Markt GmbH;x;;-10,00\n30.12.2026;Kino Eck;x;;-10,00\n30.12.2026;Fremd;x;;-10,00\n30.12.2026;Shop;Erstattung;;5,00',
      { transactions: [booking({ description: 'kino eck', categoryId: 'leisure', cents: 1 })] },
    );
    expect(entries.map(({ transaction }) => transaction)).toMatchObject([
      { description: 'REWE', categoryId: 'groceries', kind: 'expense' },
      { description: 'Kino Eck', categoryId: 'leisure' },
      { description: 'Fremd', categoryId: null },
      { kind: 'refund', categoryId: null },
    ]);
  });

  it('beachtet eigene Regeln und findet den Händler hinter PayPal', () => {
    const { entries } = plan(
      '30.12.2026;PayPal Europe;1234/PP. Ihr Einkauf bei Netflix.com;;-12,99\n30.12.2026;REWE;x;;-5,00\n30.12.2026;Meier;Kaltmiete Januar;;-700,00',
      { rules: [{ id: 1, pattern: 'rewe', categoryId: 'leisure' }], categories: [
        { id: 'leisure', parentId: null, kind: 'expense', name: 'Freizeit', builtIn: true },
      ] },
    );
    expect(entries.map(({ transaction }) => transaction)).toMatchObject([
      { description: 'Netflix', categoryId: 'subscriptions' },
      { description: 'REWE', categoryId: 'leisure' },
      { description: 'Meier', categoryId: 'housing' },
    ]);
  });

  it('fragt bei Quittungen nach und ergänzt sonst die vorhandene Buchung', () => {
    const receipt = booking({ id: 7, accountId: null, source: 'receipt', date: '2026-12-29' });
    const { entries } = plan('30.12.2026;REWE;x;;-42,80\n30.12.2026;REWE;y;;-42,80', { transactions: [receipt] });
    expect(entries.map(({ status }) => status)).toEqual(['maybe-known', 'new']);
    expect(resolveEntries(entries, new Map())[0].transaction).toMatchObject({ id: 7, accountId: 1, source: 'receipt' });
    const asNew = resolveEntries(entries, new Map([[entries[0].key, true], [entries[1].key, false]]));
    expect(asNew).toHaveLength(1);
    expect(asNew[0].transaction).not.toHaveProperty('id');
  });

  it('merkt, wenn die Bank ihre Texte geändert hat', () => {
    const { entries } = plan('30.12.2026;REWE neuer Text;x;;-42,80', {
      transactions: [booking({ source: 'csv' })],
      imports: [{ key: 'alter Schlüssel', transactionId: 1, accountId: 1 }],
    });
    expect(entries).toMatchObject([{ status: 'maybe-known', transaction: { id: 1 } }]);
  });

  it('führt beide Seiten einer Umbuchung zusammen', () => {
    const out = plan(`28.12.2026;Ich;Sparen;${savings.iban};-100,00`);
    const transfer = { kind: 'transfer', accountId: 1, toAccountId: 2, categoryId: null };
    expect(out.entries).toMatchObject([{ status: 'new', transaction: transfer }]);

    const known = { ...(out.entries[0].transaction as NewTransaction), id: 1 };
    const text = `30.12.2026;Ich;Sparen;${giro.iban};100,00`;
    const other = plan(text, { account: savings, transactions: [known], imports: saved(out.entries) });
    expect(other.entries).toMatchObject([{ status: 'transfer', transaction: { ...transfer, id: 1 } }]);

    const asExpense = booking({ cents: 10_000, source: 'csv', date: '2026-12-28' });
    const merged = plan(text, { account: savings, transactions: [asExpense], imports: saved(out.entries) });
    expect(merged.entries).toMatchObject([{ status: 'transfer', transaction: { ...transfer, id: 1 } }]);
  });

  it('bucht die Kreditkartenabrechnung als Umbuchung, von beiden Seiten nur einmal', () => {
    const out = plan('28.12.2026;Bank;VISA-Kartenabrechnung 12/26;;-300,00');
    const settlement = { kind: 'transfer', accountId: 1, toAccountId: 3 };
    expect(out.entries).toMatchObject([{ transaction: settlement }]);
    const known = { ...(out.entries[0].transaction as NewTransaction), id: 1 };
    const cardText = '29.12.2026;Bank;Ausgleich Karte;;300,00\n20.12.2026;IKEA;x;;-300,00\n21.12.2026;IKEA;x;;50,00';
    const other = plan(cardText, { account: card, transactions: [known], imports: saved(out.entries) });
    expect(other.entries).toMatchObject([
      { status: 'transfer', transaction: { id: 1 } },
      { status: 'new', transaction: { kind: 'expense', accountId: 3 } },
      { status: 'new', transaction: { kind: 'refund', accountId: 3 } },
    ]);
  });

  it('zählt alte Umbuchungen auf dem anderen Konto nicht doppelt', () => {
    const { entries } = plan(
      `29.12.2026;Ich;Sparen;${savings.iban};-100,00\n30.12.2026;Ich;Sparen;${savings.iban};-7,00`,
    );
    const changes = counterpartChanges(giro, { accounts, transactions: [] }, resolveEntries(entries, new Map()));
    expect(changes).toEqual([{ accountId: 2, cents: -10_000 }]);
  });

  it('warnt, wenn die Datei zu einem anderen Konto gehört', () => {
    const statement = (iban: string) => read(`IBAN Auftraggeberkonto;Buchungstag;Betrag\n${iban};30.12.2026;1,00`);
    const row = '30.12.2026;A;x;;1,00';
    expect(plan(row, { statement: statement(savings.iban!) }).wrongAccount).toBe(true);
    expect(plan(row, { statement: statement('DE89 3704 0044 0532 0130 00') }).wrongAccount).toBe(false);
    expect(plan(row, { statement: statement('532013000') }).wrongAccount).toBe(false);
  });
});

describe('Kontostand nach dem Import', () => {
  const statement: Statement = {
    ...read('Datum;Betrag\n30.12.2026;-10,00\n29.12.2026;-5,00'),
  };
  const entries = resolveEntries(
    planImport({ account: giro, statement, accounts, categories: [], rules: [], transactions: [], imports: [] }).entries,
    new Map(),
  );
  const suggest = (change: Partial<Parameters<typeof suggestBalance>[0]>) =>
    suggestBalance({
      account: giro, statement, transactions: [], imports: [], computed: 98_500, today: '2026-12-31', ...change,
    });

  it('behält beim ersten Import den eingetragenen Stand', () => {
    expect(balanceAfter(giro, [], entries, '2026-12-31')).toBe(98_500);
    expect(suggest({})).toBe(100_000);
    expect(suggest({ imports: [{ key: 'x', transactionId: 1, accountId: 1 }] })).toBe(98_500);
  });

  it('nimmt den Saldo der Bank, wenn es keine neueren Buchungen gibt', () => {
    const withBalance = { ...statement, balance: 77_700 };
    expect(suggest({ statement: withBalance })).toBe(77_700);
    expect(suggest({ statement: withBalance, transactions: [booking({ date: '2026-12-31' })] })).toBe(100_000 - 4280);
  });
});

it('exportiert für Excel und entschärft Formeln', () => {
  const text = exportCsv(
    [
      booking({ kind: 'transfer', toAccountId: 2, categoryId: null, description: 'Sparen' }),
      booking({ description: '=HYPERLINK("x")', cents: 123_456, date: '2026-12-01' }),
    ],
    accounts,
    [{ id: 'groceries', parentId: null, kind: 'expense', name: 'Lebensmittel', builtIn: true }],
  );
  expect(text.split('\r\n').slice(1)).toEqual([
    '01.12.2026;;Ausgabe;Lebensmittel;;"\'=HYPERLINK(""x"")";-1234,56;EUR;Giro;;;Von Hand',
    '30.12.2026;;Umbuchung;;;Sparen;-42,80;EUR;Giro;Tagesgeld;;Von Hand',
    '',
  ]);
  expect(text.startsWith('\uFEFFDatum;')).toBe(true);
});
