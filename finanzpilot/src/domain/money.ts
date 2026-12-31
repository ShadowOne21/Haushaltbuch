/**
 * Geldbeträge sind immer ganze Cent. Kommazahlen kommen nur als Text in der
 * Ein- und Ausgabe vor, damit beim Rechnen keine Rundungsfehler entstehen.
 */
export type Cents = number;

type FormatOptions = {
  /** Setzt auch vor positive Beträge ein Vorzeichen. */
  showPlus?: boolean;
};

export function formatEuro(cents: Cents, { showPlus = false }: FormatOptions = {}): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('Beträge müssen ganze Cent sein.');
  }
  const absolute = Math.abs(cents);
  const euros = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  const rest = String(absolute % 100).padStart(2, '0');
  const sign = cents < 0 ? '−' : showPlus && cents > 0 ? '+' : '';
  return `${sign}${euros},${rest}\u00A0€`;
}

/** Betrag ohne Währung für Eingabefelder und Dateien, zum Beispiel "-1234,50". */
export function toAmountText(cents: Cents): string {
  const absolute = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(absolute / 100)},${String(absolute % 100).padStart(2, '0')}`;
}

/**
 * Liest eine deutsche Betragseingabe wie "1.234,56", "42,8" oder "-12 €".
 * Gibt null zurück, wenn die Eingabe kein eindeutiger Betrag ist. "12.50" wird
 * abgelehnt, weil der Punkt im Deutschen Tausender trennt.
 */
export function parseEuro(input: string): Cents | null {
  const text = input.replace(/[\s\u00A0]/g, '').replace(/€$/, '');
  const match = /^([+\-−]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text);
  if (!match) return null;

  const [, sign, euros, fraction = ''] = match;
  const cents = Number(euros.replace(/\./g, '')) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return cents !== 0 && (sign === '-' || sign === '−') ? -cents : cents;
}
