import type { CategoryKey } from '@/domain/categories';
import { parseDate, today, type IsoDate } from '@/domain/date';
import type { Cents } from '@/domain/money';

/** Eine erkannte Textzeile mit ihrer Lage im Bild. */
export type TextLine = { text: string; x: number; y: number; height: number };

/** Fehlende Werte sind null, damit nie ein geratener Wert als erkannt gilt. */
export type ParsedReceipt = {
  merchant: string | null;
  cents: Cents | null;
  date: IsoDate | null;
  category: CategoryKey | null;
};

const merchants: [RegExp, string, CategoryKey][] = [
  [/\brewe\b/i, 'REWE', 'groceries'],
  [/\bedeka\b/i, 'EDEKA', 'groceries'],
  [/\blidl\b/i, 'Lidl', 'groceries'],
  [/\baldi\b/i, 'ALDI', 'groceries'],
  [/\bpenny\b/i, 'PENNY', 'groceries'],
  [/\bnetto[\s-]+(marken|city)/i, 'Netto', 'groceries'],
  [/\bkaufland\b/i, 'Kaufland', 'groceries'],
  [/\bdm[\s-]+drogerie/i, 'dm', 'shopping'],
  [/\brossmann\b/i, 'Rossmann', 'shopping'],
  [/\bikea\b/i, 'IKEA', 'shopping'],
  [/\bmedia\s?markt\b/i, 'MediaMarkt', 'shopping'],
  [/\bsaturn\b/i, 'Saturn', 'shopping'],
  [/\bh\s?&\s?m\b/i, 'H&M', 'shopping'],
  [/\bc\s?&\s?a\b/i, 'C&A', 'shopping'],
  [/\bobi\b/i, 'OBI', 'shopping'],
  [/\bshell\b/i, 'Shell', 'mobility'],
  [/\baral\b/i, 'Aral', 'mobility'],
  [/\besso\b/i, 'Esso', 'mobility'],
  [/\bdeutsche bahn\b|\bdb (vertrieb|fernverkehr)\b/i, 'Deutsche Bahn', 'mobility'],
  [/\bmc\s?donald/i, "McDonald's", 'leisure'],
  [/\bburger king\b/i, 'Burger King', 'leisure'],
  [/\bstarbucks\b/i, 'Starbucks', 'leisure'],
];

/** Greift, wenn der Händler unbekannt ist. */
const keywords: [RegExp, CategoryKey][] = [
  [/apotheke|arztpraxis|zahnarzt|optik/i, 'health'],
  [/tankstelle|\bdiesel\b|super\s?e(5|10)|parkhaus|parkschein|\btaxi\b/i, 'mobility'],
  [/restaurant|ristorante|pizzeria|trattoria|caf[ée]\b|imbiss|bistro|bewirtung|kino/i, 'leisure'],
  [/b[äa]cker|supermarkt|metzger|fleischerei|getr[äa]nkemarkt|lebensmittel/i, 'groceries'],
  [/buchhandlung/i, 'education'],
];

/** Von eindeutig nach allgemein. */
const totalLabels = [
  /zu zahlen|gesamtbetrag|endbetrag|rechnungsbetrag/i,
  /\bsumme\b|\bgesamt\b|\btotal\b|gesamtsumme/i,
  /\bbetrag\b/i,
];
const notTheTotal =
  /zwischensumme|mwst|\bust\b|steuer|\bnetto\b|r[üu]ckgeld|gegeben|rabatt|punkte|ersparnis|gespart|bonus/i;

const HEAD_ROWS = 8;

/** Label und Betrag stehen oft weit auseinander und kommen als getrennte Zeilen an. */
export function toRows(lines: TextLine[]): string[] {
  const rows: TextLine[][] = [];
  const middle = (line: TextLine) => line.y + line.height / 2;
  for (const line of [...lines].sort((a, b) => middle(a) - middle(b))) {
    const row = rows[rows.length - 1];
    const previous = row?.[row.length - 1];
    if (previous && middle(line) - middle(previous) < Math.min(line.height, previous.height) / 2) {
      row.push(line);
    } else {
      rows.push([line]);
    }
  }
  return rows.map((row) =>
    row
      .sort((a, b) => a.x - b.x)
      .map(({ text }) => text.trim())
      .join(' '),
  );
}

function amountsIn(row: string): Cents[] {
  const pattern = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})(?!\s?%|[\d.,])/g;
  return [...row.matchAll(pattern)]
    .map(([, euros, cents]) => Number(euros.replace(/\./g, '')) * 100 + Number(cents))
    .filter((cents) => cents > 0);
}

function findTotal(rows: string[]): Cents | null {
  for (const label of totalLabels) {
    for (let index = rows.length - 1; index >= 0; index--) {
      if (!label.test(rows[index]) || notTheTotal.test(rows[index])) continue;
      const sameRow = amountsIn(rows[index]);
      if (sameRow.length > 0) return sameRow[sameRow.length - 1];
      const next = rows[index + 1] ?? '';
      // Nur eine Zeile, die allein aus dem Betrag besteht, gehört sicher dazu.
      if (/^(eur|€)?\s*[\d.,\s]+(eur|€)?$/i.test(next.trim()) && amountsIn(next).length === 1) {
        return amountsIn(next)[0];
      }
    }
  }
  return null;
}

function findDate(rows: string[], latest: IsoDate): IsoDate | null {
  for (const row of rows) {
    for (const [text] of row.matchAll(/(?<![\d.])\d{1,2}\.\s?\d{1,2}\.\s?(\d{4}|\d{2})(?!\d)/g)) {
      const date = parseDate(text);
      if (date && date <= latest) return date;
    }
  }
  return null;
}

function findMerchant(rows: string[]): Pick<ParsedReceipt, 'merchant' | 'category'> {
  const head = rows.slice(0, HEAD_ROWS);
  const known = merchants.find(([pattern]) => head.some((row) => pattern.test(row)));
  if (known) return { merchant: known[1], category: known[2] };

  const name = head.find(
    (row) =>
      (row.match(/\p{L}/gu)?.length ?? 0) >= 3 &&
      amountsIn(row).length === 0 &&
      !/stra(ß|ss)e|str\.|\b\d{5}\b|\btel|www\.|@|quittung|kassenbon|rechnung|beleg|willkommen/i.test(row),
  );
  const category = keywords.find(([pattern]) => rows.some((row) => pattern.test(row)));
  return { merchant: name?.trim() ?? null, category: category?.[1] ?? null };
}

export function parseReceipt(lines: TextLine[], latest: IsoDate = today()): ParsedReceipt {
  const rows = toRows(lines);
  return { ...findMerchant(rows), cents: findTotal(rows), date: findDate(rows, latest) };
}
