import { formatIban, isValidIban } from './accounts';

it('prüft die Prüfziffer einer IBAN', () => {
  expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
  expect(isValidIban('de89370400440532013000')).toBe(true);
  expect(isValidIban('DE89370400440532013001')).toBe(false);
  expect(isValidIban('DE8937040044053201300')).toBe(false);
  expect(isValidIban('')).toBe(false);
});

it('gruppiert die IBAN zum Lesen', () => {
  expect(formatIban('DE89370400440532013000')).toBe('DE89 3704 0044 0532 0130 00');
});
