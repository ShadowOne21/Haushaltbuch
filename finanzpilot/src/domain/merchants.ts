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

/** Kommen kaum auf Quittungen vor, dafür in Kontoauszügen. */
const statementMerchants: typeof merchants = [
  [/\bnetflix\b/i, 'Netflix', 'subscriptions'],
  [/\bspotify\b/i, 'Spotify', 'subscriptions'],
  [/\bdisney\s?(\+|plus)/i, 'Disney+', 'subscriptions'],
  [/\bamazon\s?prime\b|\bprime video\b/i, 'Amazon Prime', 'subscriptions'],
  [/\byoutube\s?premium\b/i, 'YouTube Premium', 'subscriptions'],
  [/\bdazn\b/i, 'DAZN', 'subscriptions'],
  [/\baudible\b/i, 'Audible', 'subscriptions'],
  [/\btelekom\b/i, 'Telekom', 'internet'],
  [/\bvodafone\b/i, 'Vodafone', 'internet'],
  [/\btelef[oó]nica\b|\bo2\b/i, 'O2', 'internet'],
  [/\b1\s?(&|und)\s?1\b/i, '1&1', 'internet'],
  [/\bcongstar\b/i, 'congstar', 'internet'],
  [/\bvattenfall\b/i, 'Vattenfall', 'energy'],
  [/\be\.on\b/i, 'E.ON', 'energy'],
  [/\benbw\b/i, 'EnBW', 'energy'],
  [/\blichtblick\b/i, 'LichtBlick', 'energy'],
  [/\bstadtwerke\b/i, 'Stadtwerke', 'energy'],
  [/\ballianz\b/i, 'Allianz', 'insurance'],
  [/\bhuk[\s-]?(coburg|24)/i, 'HUK', 'insurance'],
  [/\bergo\b.{0,20}versicherung/i, 'ERGO', 'insurance'],
  [/\bzalando\b/i, 'Zalando', 'shopping'],
  [/\bamazon\b|\bamzn\b/i, 'Amazon', 'shopping'],
  [/\bebay\b/i, 'eBay', 'shopping'],
  [/\blieferando\b/i, 'Lieferando', 'leisure'],
  [/\bflixbus\b|\bflixtrain\b/i, 'Flix', 'mobility'],
  [/\bbvg\b/i, 'BVG', 'mobility'],
];

/** Erkennt bekannte Händler in einem Kontoauszug. */
export function findStatementMerchant(texts: string[]) {
  return find([...merchants, ...statementMerchants], texts);
}

/** Erkennt bekannte Händler auf einer Quittung. */
export function findMerchant(texts: string[]) {
  return find(merchants, texts);
}

function find(
  table: typeof merchants,
  texts: string[],
): { name: string; categoryId: BuiltInCategoryId } | null {
  const known = table.find(([pattern]) => texts.some((text) => pattern.test(text)));
  return known ? { name: known[1], categoryId: known[2] } : null;
}
