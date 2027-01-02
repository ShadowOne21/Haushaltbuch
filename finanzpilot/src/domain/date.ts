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

/** Liest "31.12.2026" oder "31.12.26". */
export function parseDate(input: string): IsoDate | null {
  const match = /^\s*(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})\s*$/.exec(input);
  if (!match) return null;
  const year = Number(match[3]);
  return toIso(year < 100 ? 2000 + year : year, Number(match[2]), Number(match[1]));
}
