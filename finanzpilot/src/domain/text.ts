/** Vergleichsform: "REWE-Markt Köln" wird zu "rewe markt koeln". */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const noise =
  /^(paypal|sumup|zettle|sq) |\b(gmbh|ag|kg|ohg|se|ug|mbh|co|ev|inc|ltd|sagt danke|deutschland)\b/g;

/**
 * Der gleichbleibende Teil eines Namens. Banken hängen oft Filialnummer,
 * Datum oder Rechtsform an, die sich von Buchung zu Buchung ändern.
 */
export function merchantKey(description: string): string {
  const full = normalizeText(description);
  const key = full
    .replace(noise, ' ')
    .split(' ')
    .filter((word) => word !== '' && !/\d{2}/.test(word))
    .join(' ');
  return key || full;
}

/**
 * Sucht ganze Wörter, damit "Aral" nicht in "Admiral" gefunden wird. pattern
 * muss in Vergleichsform sein. Wechselnde Nummern dazwischen stören nicht.
 */
export function containsPattern(text: string, pattern: string): boolean {
  return formsOf(text).some((form) => form.includes(` ${pattern} `));
}

const MAX_REMEMBERED = 5000;
const remembered = new Map<string, string[]>();

/** Dieselben Namen kommen tausendfach vor. Ohne Merken dauert die Prognose auf dem Telefon Sekunden. */
function formsOf(text: string): string[] {
  let forms = remembered.get(text);
  if (!forms) {
    if (remembered.size >= MAX_REMEMBERED) remembered.clear();
    forms = [` ${normalizeText(text)} `, ` ${merchantKey(text)} `];
    remembered.set(text, forms);
  }
  return forms;
}
