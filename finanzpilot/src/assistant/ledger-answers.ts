import type { Ledger } from '@/bookkeeping/use-ledger';
import { categoryLabel, type Category } from '@/domain/categories';
import { formatMonth, monthOf, shiftMonth, type IsoDate } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { expensesByCategory, totalsOf, type Transaction } from '@/domain/transactions';

import { balancesOf, runningCosts, type AssistantData } from './facts';

type Topic = 'expenses' | 'income' | 'surplus' | 'ranking' | 'balance';
type Period = { prefix: string; label: string };
type Query = { topic: Topic | null; period: Period | null; subject: string | null };

/** JavaScript zählt Umlaute nicht zu den Wortzeichen, deshalb gibt es hier eigene Wortgrenzen. */
const words = (source: string) => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, 'u');

const topics: [Topic, RegExp][] = [
  ['ranking', words('wofür .*am meisten .*ausgegeben|(?:größten|höchsten) (?:ausgaben|kategorien)')],
  ['surplus', words('übrig|überschuss')],
  ['expenses', words('ausgegeben|ausgaben')],
  ['income', words('eingenommen|einnahmen|verdient')],
  ['balance', words('kontostand|kontostände|vermögen|wie viel geld (?:habe|hab) ich')],
];

/**
 * Nur diese Wörter dürfen neben Thema, Zeitraum und Kategorie vorkommen. Steht noch etwas
 * anderes in der Frage, könnte sie anders gemeint sein und bekommt hier keine Antwort.
 */
const filler = new Set(
  ('und wie viel viele hoch groß ist sind war waren was wofür habe hab hatte ich mein meine meinen meiner mir ' +
    'insgesamt zusammen denn eigentlich bitte zeig zeige nenne sag mal im in den dem der die das am meisten geld aktuell ' +
    'aktueller aktuelle gerade jetzt geblieben noch für bei ausgegeben ausgaben eingenommen einnahmen verdient ' +
    'übrig überschuss kontostand kontostände vermögen größten höchsten kategorien').split(' '),
);

const monthNames = Array.from({ length: 12 }, (_, index) =>
  formatMonth(`2000-${String(index + 1).padStart(2, '0')}`).split(' ')[0].toLowerCase(),
);

const normalize = (text: string) =>
  text.toLowerCase().replace(/wieviel/g, 'wie viel').replace(/[?!.,:;"„“]/g, ' ').replace(/\s+/g, ' ').trim();

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const costs = '(?:abos|abonnements|fixkosten|dauerzahlungen|wiederkehrenden (?:zahlungen|ausgaben))';
const RECURRING = new RegExp(
  `^(?:(?:welche|wie viele) ${costs} habe ich|wie (?:hoch|teuer) sind meine ${costs}|` +
    `(?:wie viel (?:zahle|bezahle) ich|was (?:zahle|bezahle) ich) (?:(?:im|pro) monat )?für (?:meine )?${costs}(?: (?:im|pro) monat)?|` +
    `was kosten (?:mich )?meine ${costs}(?: (?:im|pro) monat)?)$`,
  'u',
);

function recurringCosts({ recurring }: AssistantData, day: IsoDate) {
  const items = runningCosts(recurring, day);
  if (items.length === 0) {
    return 'Du hast noch keine wiederkehrenden Ausgaben eingetragen. Das geht unter **Planung**.';
  }
  const total = items.reduce((sum, { perMonth }) => sum + perMonth, 0);
  const rows = items.map(({ name, cents, interval }) => `• ${name}: ${formatEuro(cents)} ${interval}`);
  return (
    `Deine wiederkehrenden Ausgaben kosten umgerechnet **${formatEuro(total)}** im Monat.\n\n${rows.join('\n')}\n\n` +
    'Gezählt sind alle eingetragenen Ausgaben, also auch Miete und Versicherungen.'
  );
}

/** Nimmt den Zeitraum aus dem Text heraus. Ohne Jahr gilt der letzte solche Monat. */
function takePeriod(text: string, day: IsoDate): { period: Period | null; rest: string } {
  const current = monthOf(day);
  const year = day.slice(0, 4);
  const inMonth = (month: string): Period => ({ prefix: month, label: `im ${formatMonth(month)}` });
  const patterns: [RegExp, (match: RegExpExecArray) => Period][] = [
    [/\b(diesen|diesem|aktuellen|laufenden) monat\b/, () => inMonth(current)],
    [/\b(letzten|letztem|vorigen|vergangenen) monat\b|\bvormonat\b/, () => inMonth(shiftMonth(current, -1))],
    [/\b(dieses|diesem) jahr\b/, () => ({ prefix: year, label: `im Jahr ${year}` })],
    [
      /\b(letztes|letzten|letztem) jahr\b/,
      () => ({ prefix: String(Number(year) - 1), label: `im Jahr ${Number(year) - 1}` }),
    ],
    [
      new RegExp(`(?<!\\p{L})(${monthNames.join('|')})(?: (20\\d\\d))?(?!\\p{L})`, 'u'),
      ([, name, given]) => {
        const index = String(monthNames.indexOf(name) + 1).padStart(2, '0');
        const month = `${given ?? year}-${index}`;
        return inMonth(!given && month > current ? `${Number(year) - 1}-${index}` : month);
      },
    ],
    [/\b(?:jahr )?(20\d\d)\b/, ([, given]) => ({ prefix: given, label: `im Jahr ${given}` })],
  ];
  for (const [pattern, toPeriod] of patterns) {
    const match = pattern.exec(text);
    if (match) {
      const rest = text.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
      return { period: toPeriod(match), rest };
    }
  }
  return { period: null, rest: text };
}

function parse(question: string, day: IsoDate): Query | null {
  const { period, rest } = takePeriod(normalize(question), day);
  const topic = topics.find(([, pattern]) => pattern.test(rest))?.[0] ?? null;
  const subject =
    /(?<!\p{L})(?:für|bei) (.+?)(?= (?:im|in|ausgegeben|eingenommen|verdient)(?!\p{L})|$)/u.exec(rest)?.[1] ?? null;
  const left = (subject ? rest.replace(subject, ' ') : rest).split(' ').filter((word) => word && !filler.has(word));
  return left.length === 0 ? { topic, period, subject } : null;
}

/** "Und im November?" übernimmt alles, was fehlt, aus der Frage davor. */
function resolve(questions: string[], day: IsoDate): Query | null {
  const query = parse(questions[questions.length - 1] ?? '', day);
  if (!query || query.topic) return query;
  const isFollowUp = /^\s*und\b/i.test(questions[questions.length - 1]) && (query.period || query.subject);
  const earlier = isFollowUp && questions.length > 1 ? resolve(questions.slice(0, -1), day) : null;
  return earlier?.topic
    ? { topic: earlier.topic, period: query.period ?? earlier.period, subject: query.subject ?? earlier.subject }
    : null;
}

/** Findet "Miete" in "Wohnen und Miete". Mehrere Treffer gelten als unklar. */
function findCategory(categories: Category[], subject: string): Category | null {
  const exact = categories.filter(({ name }) => normalize(name) === subject);
  if (exact.length === 1) return exact[0];
  const partial = categories.filter(({ name }) =>
    normalize(name).split(/ und | /).some((word) => word === subject && !filler.has(word)),
  );
  return partial.length === 1 ? partial[0] : null;
}

function bullets(rows: { label: string; cents: number }[]) {
  return rows.map(({ label, cents }) => `• ${label}: ${formatEuro(cents)}`).join('\n');
}

function balances({ accounts }: Ledger, booked: Transaction[], day: IsoDate) {
  const rows = balancesOf(accounts, booked, day).map(({ name, cents }) => ({ label: name, cents }));
  if (rows.length === 0) return 'Du hast noch kein Konto angelegt. Das geht unter **Konten**.';
  const total = rows.reduce((sum, { cents }) => sum + cents, 0);
  return `Zusammen hast du **${formatEuro(total)}**.${rows.length > 1 ? `\n\n${bullets(rows)}` : ''}`;
}

/**
 * Beantwortet Fragen nach Summen direkt aus den Buchungen. null heißt: Die Frage passt auf
 * keine Regel. Lieber keine Antwort als eine Zahl zu einer anderen Frage.
 */
export function answerFromLedger(questions: string[], ledger: AssistantData, day: IsoDate): string | null {
  if (RECURRING.test(normalize(questions[questions.length - 1] ?? ''))) return recurringCosts(ledger, day);
  const query = resolve(questions, day);
  if (!query?.topic) return null;
  const { topic, subject } = query;
  const booked = ledger.transactions.filter(({ date }) => date <= day);

  if (topic === 'balance') return subject || query.period ? null : balances(ledger, booked, day);

  const month = monthOf(day);
  const period = query.period ?? { prefix: month, label: `im ${formatMonth(month)}` };
  const items = booked.filter(({ date }) => date.startsWith(period.prefix));
  if (items.length === 0) return `Ich finde ${period.label} keine Buchungen.`;
  const { income, expenses } = totalsOf(items);

  if (subject) {
    if (topic !== 'expenses') return null;
    return expensesFor(subject, items, ledger.categories, period);
  }
  if (topic === 'income') return `Du hast ${period.label} **${formatEuro(income)}** eingenommen.`;
  if (topic === 'surplus') {
    const rest = income - expenses;
    return (
      (rest >= 0
        ? `Dir sind ${period.label} **${formatEuro(rest)}** übrig geblieben.`
        : `Du hast ${period.label} **${formatEuro(-rest)}** mehr ausgegeben als eingenommen.`) +
      `\n\n${bullets([{ label: 'Einnahmen', cents: income }, { label: 'Ausgaben', cents: expenses }])}`
    );
  }
  const rows = expensesByCategory(items, ledger.categories)
    .filter(({ cents }) => cents !== 0)
    .slice(0, 5)
    .map(({ categoryId, cents }) => ({ label: categoryLabel(ledger.categories, categoryId), cents }));
  if (rows.length === 0) return `Ich finde ${period.label} keine Ausgaben.`;
  const head =
    topic === 'ranking'
      ? `Am meisten hast du ${period.label} für **${rows[0].label}** ausgegeben.`
      : `Du hast ${period.label} **${formatEuro(expenses)}** ausgegeben.`;
  return `${head}\n\nDie größten Kategorien:\n${bullets(rows)}`;
}

function expensesFor(subject: string, items: Transaction[], categories: Category[], { label }: Period) {
  const category = findCategory(categories, subject);
  if (category) {
    const ids = new Set(
      categories.filter(({ id, parentId }) => id === category.id || parentId === category.id).map(({ id }) => id),
    );
    const { expenses } = totalsOf(items.filter(({ categoryId }) => categoryId !== null && ids.has(categoryId)));
    return `Du hast ${label} **${formatEuro(expenses)}** für ${category.name} ausgegeben.`;
  }
  const pattern = new RegExp(`(?<!\\p{L})${escape(subject)}(?!\\p{L})`, 'u');
  const matches = items.filter(({ description }) => pattern.test(normalize(description)));
  if (matches.length === 0) {
    return `Ich finde ${label} weder eine eindeutige Kategorie noch eine Buchung zu „${subject}“.`;
  }
  const { expenses } = totalsOf(matches);
  const count = matches.length === 1 ? 'eine Buchung' : `${matches.length} Buchungen`;
  return `Zu „${subject}“ finde ich ${label} ${count} mit zusammen **${formatEuro(expenses)}** Ausgaben.`;
}
