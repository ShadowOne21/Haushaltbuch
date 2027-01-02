import { formatEuro, parseEuro, type Cents } from '@/domain/money';

const NO_MODEL =
  'Diese Frage zu deinen Finanzen kann ich nach festen Regeln nicht genau beantworten. ' +
  'Ich möchte dir keine Zahlen nennen, die nicht stimmen.\n\n' +
  'Das kann ich dir sagen:\n\n' +
  '• Wie viel habe ich im Dezember für Lebensmittel ausgegeben?\n' +
  '• Wofür habe ich letzten Monat am meisten ausgegeben?\n' +
  '• Wie hoch ist mein Kontostand?\n\n' +
  'Für freie Fragen kannst du in den Einstellungen das KI-Modell laden.';

const HELP =
  'Dabei kann ich dir schon helfen:\n\n' +
  '• **Deine Ausgaben:** Wie viel habe ich diesen Monat für Lebensmittel ausgegeben?\n' +
  '• **Sparziel:** Wann habe ich 3.000 €, wenn ich 150 € im Monat spare?\n' +
  '• **Aufteilung:** Wie teile ich 2.400 € nach der 50-30-20-Regel auf?\n' +
  '• **Abo:** Was kosten 12,99 € im Monat pro Jahr?\n' +
  '• **Prozent:** Wie viel sind 10 % von 2.500 €?\n' +
  '• **Begriffe:** Was ist ein Notgroschen, ein Budget oder sind Fixkosten?';

const FALLBACK =
  'Darauf habe ich noch keine gute Antwort. Fragen zu allen Themen beantworte ich, sobald du in den ' +
  `Einstellungen das KI-Modell geladen hast.\n\n${HELP}`;

/** Findet Beträge wie "3.000 €" oder "12,99 Euro". Unklare wie "12.50 €" zählen nicht. */
export function findAmounts(text: string): Cents[] {
  const pattern = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(,\d{1,2})?\s*(?:€|euro\b)/gi;
  return [...text.matchAll(pattern)]
    .map(([, euros, fraction = '']) => parseEuro(euros + fraction))
    .filter((cents) => cents !== null);
}

function duration(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years > 0 && `${years} ${years === 1 ? 'Jahr' : 'Jahre'}`,
    rest > 0 && `${rest} ${rest === 1 ? 'Monat' : 'Monate'}`,
  ];
  return parts.filter(Boolean).join(' und ');
}

function savingsGoal(goal: Cents, rate: Cents) {
  const months = Math.ceil(goal / rate);
  const last = goal - (months - 1) * rate;
  return (
    `Du brauchst **${duration(months)}**.\n\n` +
    `• Ziel: ${formatEuro(goal)}\n` +
    `• Sparrate: ${formatEuro(rate)} im Monat\n` +
    (last === rate ? '' : `• Letzte Rate: ${formatEuro(last)}\n`) +
    '\nZinsen sind nicht eingerechnet. Frag gern weiter, zum Beispiel: Und mit einer anderen Rate?'
  );
}

function split(income: Cents) {
  const needs = Math.round(income / 2);
  const wants = Math.round((income * 3) / 10);
  return (
    `So teilst du ${formatEuro(income)} nach der 50-30-20-Regel auf:\n\n` +
    `• **${formatEuro(needs)}** für Notwendiges wie Miete, Strom und Lebensmittel\n` +
    `• **${formatEuro(wants)}** für Wünsche wie Freizeit und Restaurants\n` +
    `• **${formatEuro(income - needs - wants)}** zum Sparen oder für Schulden\n\n` +
    'Das ist eine Faustregel. Bei hoher Miete passt sie oft nicht genau.'
  );
}

function percentage(text: string) {
  const match = /(?<![\d.,])(\d{1,3})(?:,(\d{1,2}))?\s*(?:%|prozent)/i.exec(text);
  if (!match) return null;
  return { label: match[0].replace(/\s*(%|prozent)/i, '\u00A0%'), hundredths: Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) };
}

/** Bei "Und mit 200 €?" gilt das Ziel aus der letzten vollständigen Sparfrage weiter. */
function earlierGoal(previous: string[]) {
  const amounts = previous.map(savingsQuestion).findLast((found) => found !== null);
  return amounts?.goal ?? null;
}

function savingsQuestion(question: string) {
  const amounts = findAmounts(question);
  if (amounts.length !== 2 || !/spar|ziel|erreich|leg.*zurück/i.test(question)) return null;
  const [rate, goal] = amounts.sort((a, b) => a - b);
  return rate > 0 ? { goal, rate } : null;
}

/** Rechnet die letzte Frage in ganzen Cent aus. null heißt: Es ist keine Rechenaufgabe. */
export function calculate(questions: string[]): string | null {
  const question = questions[questions.length - 1] ?? '';
  const amounts = findAmounts(question);
  const has = (pattern: RegExp) => pattern.test(question);

  const savings = savingsQuestion(question);
  if (savings) return savingsGoal(savings.goal, savings.rate);

  if (amounts.length === 1) {
    const [amount] = amounts;
    if (has(/^\s*und\b/i) && amount > 0) {
      const goal = earlierGoal(questions.slice(0, -1));
      if (goal !== null) return savingsGoal(goal, amount);
    }
    if (has(/50\D{1,3}30\D{1,3}20/)) return split(amount);
    const percent = percentage(question);
    if (percent) {
      const part = Math.round((amount * percent.hundredths) / 10_000);
      return `${percent.label} von ${formatEuro(amount)} sind **${formatEuro(part)}**.`;
    }
    if (has(/monat/i) && has(/jahr|jährlich/i)) {
      return `${formatEuro(amount)} im Monat sind **${formatEuro(amount * 12)}** im Jahr.`;
    }
  }
  return null;
}

/** Antwortet ohne KI-Modell mit festen Texten. */
export function explain(question: string): string {
  const has = (pattern: RegExp) => pattern.test(question);

  if (has(/50\D{1,3}30\D{1,3}20/)) {
    return (
      'Die 50-30-20-Regel teilt dein Nettoeinkommen auf: 50 % für Notwendiges, 30 % für Wünsche und ' +
      '20 % zum Sparen.\n\nNenne mir einen Betrag, dann rechne ich es für dich aus.'
    );
  }
  if (has(/notgroschen|rücklage|reserve/i)) {
    return (
      'Ein Notgroschen fängt Unerwartetes ab, etwa eine kaputte Waschmaschine. Als Faustregel gelten ' +
      '**drei bis sechs Monatsausgaben** auf einem Konto, an das du jederzeit herankommst.\n\n' +
      'Fang ruhig klein an. Auch der erste gesparte Monat hilft schon.'
    );
  }
  if (has(/\b(ich|mein\w*|mir)\b/i) && has(/ausgegeben|ausgaben|einnahmen|kontostand|konten|konto\b|abos?\b|abonnements|übrig|budget|fixkosten|verdient|gespart|sparen/i)) {
    return NO_MODEL;
  }
  if (has(/fixkosten/i)) {
    return (
      'Fixkosten fallen regelmäßig in ähnlicher Höhe an, zum Beispiel Miete, Strom, Internet und ' +
      'Versicherungen. **Variable Kosten** wie Lebensmittel oder Freizeit schwanken und lassen sich ' +
      'kurzfristig leichter senken.'
    );
  }
  if (has(/budget/i)) {
    return (
      'Ein Budget ist eine Obergrenze, die du dir für einen Bereich setzt, etwa 400 € im Monat für ' +
      'Lebensmittel. Du legst also **vorher** fest, was du ausgeben willst.'
    );
  }
  if (has(/hilfe|was kannst du|^\s*(hallo|hi|hey|guten (morgen|tag|abend))\b/i)) return HELP;
  return FALLBACK;
}
