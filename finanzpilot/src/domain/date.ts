/** Kalendertage als Text im Format JJJJ-MM-TT, ohne Uhrzeit und Zeitzone. */
export type IsoDate = string;

function toIso(year: number, month: number, day: number): IsoDate | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid && year >= 2000 ? date.toISOString().slice(0, 10) : null;
}

export function today(now = new Date()): IsoDate {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatDate(date: IsoDate): string {
  return date.split('-').reverse().join('.');
}

/** Monat als "JJJJ-MM". */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

export function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
}

const monthNames = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export function formatMonth(month: string): string {
  const [year, index] = month.split('-').map(Number);
  return `${monthNames[index - 1]} ${year}`;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Der 31. wird in kürzeren Monaten zum letzten Tag. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const month = shiftMonth(monthOf(date), months);
  const [year, index] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return `${month}-${String(Math.min(Number(date.slice(8)), lastDay)).padStart(2, '0')}`;
}

export function endOfMonth(month: string): IsoDate {
  return addDays(`${shiftMonth(month, 1)}-01`, -1);
}

export function shortMonthName(month: string): string {
  return monthNames[Number(month.slice(5)) - 1].slice(0, 3);
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/** Liest "2026-12-31", wie es manche Banken exportieren. */
export function parseIsoDate(input: string): IsoDate | null {
  const match = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(input);
  return match && toIso(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** Liest "31.12.2026" oder "31.12.26". */
export function parseDate(input: string): IsoDate | null {
  const match = /^\s*(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})\s*$/.exec(input);
  if (!match) return null;
  const year = Number(match[3]);
  return toIso(year < 100 ? 2000 + year : year, Number(match[2]), Number(match[1]));
}
