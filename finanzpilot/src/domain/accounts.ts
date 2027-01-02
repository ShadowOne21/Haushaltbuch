import type { IconName } from '@/components/icon';

import type { IsoDate } from './date';
import type { Cents } from './money';

export const accountKinds = {
  checking: { label: 'Girokonto', icon: { ios: 'building.columns', android: 'account_balance' } },
  savings: { label: 'Sparkonto', icon: { ios: 'banknote', android: 'savings' } },
  call_money: { label: 'Tagesgeld', icon: { ios: 'percent', android: 'percent' } },
  credit_card: { label: 'Kreditkarte', icon: { ios: 'creditcard', android: 'credit_card' } },
  cash: { label: 'Bargeld', icon: { ios: 'eurosign.circle', android: 'euro' } },
  other: { label: 'Anderes Konto', icon: { ios: 'folder', android: 'folder' } },
} as const satisfies Record<string, { label: string; icon: IconName }>;

export type AccountKind = keyof typeof accountKinds;

export const accountKindKeys = Object.keys(accountKinds) as AccountKind[];

export type NewAccount = {
  name: string;
  kind: AccountKind;
  /** Stand vor der ersten Buchung in der App. Der Kontostand ergibt sich daraus. */
  openingCents: Cents;
  /** An diesem Tag hat der Mensch den Kontostand zuletzt eingetragen oder bestätigt. */
  balanceDate: IsoDate;
  iban: string | null;
  bankName: string | null;
};

export type Account = NewAccount & { id: number; archived: boolean };

export function normalizeIban(input: string): string {
  return input.replace(/\s/g, '').toUpperCase();
}

/** Prüft Aufbau und Prüfziffer (ISO 7064, Modulo 97). */
export function isValidIban(input: string): boolean {
  const iban = normalizeIban(input);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith('DE') && !/^DE\d{20}$/.test(iban)) return false;
  let remainder = 0;
  for (const character of iban.slice(4) + iban.slice(0, 4)) {
    for (const digit of String(parseInt(character, 36))) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

export function formatIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, '$1 ');
}
