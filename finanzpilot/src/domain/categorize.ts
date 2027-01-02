import type { Category, CategoryKind } from './categories';
import { findStatementMerchant } from './merchants';
import { containsPattern, merchantKey } from './text';
import { categoryKindOf, type Transaction } from './transactions';

export type CategoryRule = {
  id: number;
  /** Ganze Wörter in Vergleichsform, siehe normalizeText. */
  pattern: string;
  /** Die Art der Kategorie entscheidet, ob die Regel für Ausgaben oder Einnahmen gilt. */
  categoryId: string;
};

/** Woher ein Vorschlag stammt, damit er nie wie eine feste Tatsache aussieht. */
export const suggestionSources = {
  rule: 'Vorschlag aus deiner Regel',
  learned: 'Vorschlag, weil es beim letzten Mal so war',
  known: 'Vorschlag, weil FinanzPilot den Namen kennt',
} as const;

export type Suggestion = { categoryId: string; source: keyof typeof suggestionSources };

const salary = /\b(lohn|gehalt|bez[üu]ge)\b/i;
const rent = /\b(miete|kaltmiete|warmmiete)\b/i;

/**
 * Schlägt eine Kategorie vor. Eigene Regeln gehen vor, dann zählt die letzte
 * Buchung mit gleichem Namen, zuletzt die mitgelieferte Händlerliste. Ohne
 * klaren Treffer bleibt es bei null. transactions ist neueste zuerst sortiert.
 */
export function createCategorizer(input: {
  rules: CategoryRule[];
  categories: Category[];
  transactions: Transaction[];
}) {
  const kinds = new Map(input.categories.map(({ id, kind }) => [id, kind]));
  // Die genauere Regel gewinnt: "amazon prime" vor "amazon".
  const rules = [...input.rules].sort((a, b) => b.pattern.length - a.pattern.length || b.id - a.id);
  const learned = new Map<string, string>();
  for (const { kind, description, categoryId } of input.transactions) {
    const group = categoryKindOf(kind);
    const key = `${group}|${merchantKey(description)}`;
    if (categoryId && kinds.get(categoryId) === group && !learned.has(key)) learned.set(key, categoryId);
  }

  return (kind: CategoryKind, description: string, purpose = ''): Suggestion | null => {
    const texts = [description, purpose];
    const rule = rules.find(
      ({ pattern, categoryId }) =>
        kinds.get(categoryId) === kind && texts.some((text) => containsPattern(text, pattern)),
    );
    if (rule) return { categoryId: rule.categoryId, source: 'rule' };

    const key = merchantKey(description);
    const previous = key && learned.get(`${kind}|${key}`);
    if (previous) return { categoryId: previous, source: 'learned' };

    const known =
      kind === 'income'
        ? salary.test(purpose) && 'salary'
        : (findStatementMerchant(texts)?.categoryId ?? (texts.some((text) => rent.test(text)) && 'housing'));
    return known ? { categoryId: known, source: 'known' } : null;
  };
}

/** Buchungen ohne Kategorie, für die es inzwischen einen Vorschlag gibt. */
export function findAssignable(
  transactions: Transaction[],
  categorize: ReturnType<typeof createCategorizer>,
): { id: number; categoryId: string }[] {
  return transactions.flatMap(({ id, kind, categoryId, description }) => {
    const group = categoryKindOf(kind);
    const suggestion = categoryId === null && group ? categorize(group, description) : null;
    return suggestion ? [{ id, categoryId: suggestion.categoryId }] : [];
  });
}
