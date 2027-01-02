import type { OriginalFields } from '@/database/transactions-repository';
import { normalizeIban } from '@/domain/accounts';
import { parseDate, parseIsoDate, type IsoDate } from '@/domain/date';
import { parseEuro, type Cents } from '@/domain/money';

import { decodeText } from './decode';
import { parseCsv } from './parse-csv';

export type StatementRow = {
  date: IsoDate;
  valueDate: IsoDate | null;
  /** Negativ heißt: Das Geld verlässt das Konto. */
  cents: Cents;
  counterparty: string;
  purpose: string;
  counterpartyIban: string | null;
  original: OriginalFields;
  /** Kennung der Bank. Fehlt in Dateien, dann erkennt die App den Umsatz an seinem Inhalt. */
  externalId?: string;
};

export type Statement = {
  rows: StatementRow[];
  /** Vorgemerkte Umsätze ändern sich noch und kommen im nächsten Export fertig wieder. */
  pending: number;
  /** Zeilen in anderer Währung oder ohne lesbares Datum oder lesbaren Betrag. */
  unreadable: number;
  /** IBAN des Kontos, zu dem die Datei gehört, falls sie darin steht. */
  ownIban: string | null;
  /** Kontostand nach dem neuesten Umsatz, falls die Datei ihn enthält. */
  balance: Cents | null;
};

export class StatementError extends Error {}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 20_000;
/** Vor den Umsätzen stehen oft Kontoname, Zeitraum und Kontostand. */
const MAX_LINES_BEFORE_HEADER = 40;

/** Spaltennamen nach normalizeHeader, die eindeutigsten zuerst. */
const columnNames = {
  date: ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'belegdatum', 'date', 'bookingdate'],
  valueDate: ['wertstellung', 'wertstellungsdatum', 'wertstellungstag', 'valutadatum', 'valuta', 'valuedate'],
  amount: ['betrag', 'betrageur', 'buchungsbetrag', 'umsatz', 'umsatzeur', 'umsatzineur', 'amount', 'amounteur'],
  debit: ['soll', 'solleur', 'belastung'],
  credit: ['haben', 'habeneur', 'gutschrift'],
  counterparty: [
    'auftraggeberempfaenger',
    'auftraggeberbeguenstigter',
    'beguenstigterzahlungspflichtiger',
    'beguenstigterauftraggeber',
    'namezahlungsbeteiligter',
    'empfaenger',
    'partnername',
    'payee',
  ],
  payer: ['zahlungspflichtiger', 'zahlungspflichtigerin'],
  recipient: ['zahlungsempfaenger', 'zahlungsempfaengerin'],
  purpose: [
    'verwendungszweck',
    'transaktionsbeschreibung',
    'umsatzbeschreibung',
    'beschreibung',
    'buchungstext',
    'zahlungsreferenz',
    'paymentreference',
  ],
  counterpartyIban: ['kontonummeriban', 'ibanzahlungsbeteiligter', 'partneriban', 'iban', 'kontonummer'],
  ownIban: ['ibanauftraggeberkonto', 'ibanauftragskonto', 'auftragskonto'],
  currency: ['waehrung', 'buchungswaehrung', 'currency'],
  status: ['status', 'umsatzstatus', 'info'],
  balance: ['saldo', 'saldoeur', 'saldonachbuchung'],
} as const;

type ColumnKey = keyof typeof columnNames;
type Columns = Partial<Record<ColumnKey, number>>;

/** "Zahlungsempfänger*in" wird zu "zahlungsempfaengerin", "Betrag (€)" zu "betrageur". */
function normalizeHeader(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/€/g, 'eur')
    .replace(/[^a-z0-9]/g, '');
}

function findColumns(row: string[]): Columns | null {
  const names = row.map(normalizeHeader);
  const columns: Columns = {};
  for (const key of Object.keys(columnNames) as ColumnKey[]) {
    const name = columnNames[key].find((candidate) => names.includes(candidate));
    if (name) columns[key] = names.indexOf(name);
  }
  columns.date ??= columns.valueDate;
  const hasAmount = columns.amount !== undefined || (columns.debit !== undefined && columns.credit !== undefined);
  return columns.date !== undefined && hasAmount ? columns : null;
}

function findTable(text: string) {
  const start = text.slice(0, 20_000);
  for (const delimiter of [';', ',', '\t']) {
    const index = parseCsv(start, delimiter)
      .slice(0, MAX_LINES_BEFORE_HEADER)
      .findIndex((row) => findColumns(row));
    if (index < 0) continue;
    const rows = parseCsv(text, delimiter);
    const header = rows[index];
    return { header, columns: findColumns(header)!, rows: rows.slice(index + 1) };
  }
  throw new StatementError(
    'In dieser Datei fehlen Spalten für Datum und Betrag. Wähle einen Umsatz-Export deiner Bank im Format CSV.',
  );
}

/** Manche Banken schreiben "1234.50". Das gilt nur, wenn die ganze Datei so aussieht. */
function amountReader(texts: string[]): (text: string) => Cents | null {
  const values = texts.map((text) => text.trim()).filter(Boolean);
  const usesPoint = values.some((text) => /\.\d{2}$/.test(text)) && !values.some((text) => text.includes(','));
  return (text) => {
    const cleaned = text.trim().replace(/\s?(EUR|€)$/i, '');
    if (!usesPoint) return parseEuro(cleaned);
    return /^[+-]?\d+(\.\d{1,2})?$/.test(cleaned) ? parseEuro(cleaned.replace('.', ',')) : null;
  };
}

export function readStatement(bytes: Uint8Array): Statement {
  if (bytes.length > MAX_FILE_BYTES) throw new StatementError('Die Datei ist größer als 10 MB.');
  const text = decodeText(bytes);
  if (text.includes('\0')) {
    throw new StatementError('Das ist keine Textdatei. Wähle einen Umsatz-Export deiner Bank im Format CSV.');
  }
  const { header, columns, rows } = findTable(text);
  if (rows.length > MAX_ROWS) {
    throw new StatementError(`Die Datei hat mehr als ${MAX_ROWS} Umsätze. Exportiere einen kürzeren Zeitraum.`);
  }
  const names = header.map(normalizeHeader);
  if (names.includes('typ') && names.includes('nach')) {
    throw new StatementError(
      'Das ist ein Export aus der App selbst. Hier lassen sich nur Umsätze deiner Bank importieren.',
    );
  }

  const cell = (row: string[], key: ColumnKey) => {
    const index = columns[key];
    return index === undefined ? '' : (row[index] ?? '').trim();
  };
  const readAmount = amountReader(
    rows.flatMap((row) => [cell(row, 'amount'), cell(row, 'debit'), cell(row, 'credit')]),
  );
  const readDate = (value: string) => parseDate(value) ?? parseIsoDate(value);
  const centsOf = (row: string[]): Cents | null => {
    if (columns.amount !== undefined) return readAmount(cell(row, 'amount'));
    const debit = cell(row, 'debit');
    const cents = readAmount(debit || cell(row, 'credit'));
    return cents !== null && debit ? -Math.abs(cents) : cents;
  };

  const statement: Statement = { rows: [], pending: 0, unreadable: 0, ownIban: null, balance: null };
  const balances: (Cents | null)[] = [];
  for (const row of rows) {
    if (/vorgemerkt|vormerkung|pending/i.test(cell(row, 'status'))) {
      statement.pending++;
      continue;
    }
    const date = readDate(cell(row, 'date'));
    const cents = centsOf(row);
    const currency = cell(row, 'currency');
    if (!date || !cents || (currency !== '' && !/^(eur|€)$/i.test(currency))) {
      statement.unreadable++;
      continue;
    }
    const partner = cell(row, cents < 0 ? 'recipient' : 'payer');
    statement.rows.push({
      date,
      valueDate: readDate(cell(row, 'valueDate')),
      cents,
      counterparty: partner || cell(row, 'counterparty'),
      purpose: cell(row, 'purpose'),
      counterpartyIban: normalizeIban(cell(row, 'counterpartyIban')) || null,
      original: header.flatMap((name, index): OriginalFields => {
        const value = (row[index] ?? '').trim();
        return value ? [[name.trim(), value]] : [];
      }),
    });
    statement.ownIban ??= normalizeIban(cell(row, 'ownIban')) || null;
    balances.push(readAmount(cell(row, 'balance')));
  }

  if (statement.rows.length === 0 && statement.pending === 0) {
    throw new StatementError('In dieser Datei steht kein lesbarer Umsatz in Euro.');
  }
  const newestFirst = statement.rows[0]?.date > statement.rows[statement.rows.length - 1]?.date;
  const oldestFirst = statement.rows[0]?.date < statement.rows[statement.rows.length - 1]?.date;
  // Bei nur einem Tag ist die Reihenfolge der Umsätze nicht zu erkennen.
  if (newestFirst || balances.length === 1) statement.balance = balances[0];
  else if (oldestFirst) statement.balance = balances[balances.length - 1];
  return statement;
}
