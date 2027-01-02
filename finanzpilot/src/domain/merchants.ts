import type { BuiltInCategoryId } from './categories';

const merchants: [RegExp, string, BuiltInCategoryId][] = [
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

/** Erkennt bekannte Händler auf Quittungen und in Kontoauszügen. */
export function findMerchant(texts: string[]): { name: string; categoryId: BuiltInCategoryId } | null {
  const known = merchants.find(([pattern]) => texts.some((text) => pattern.test(text)));
  return known ? { name: known[1], categoryId: known[2] } : null;
}
