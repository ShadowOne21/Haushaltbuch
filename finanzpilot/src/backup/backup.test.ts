/// <reference types="node" />
import { createMemoryStorage } from '@/security/memory-storage';
import { createVault } from '@/security/vault';
import { createSession } from '@/session/session';

import { createTestDriver } from '../../jest/test-driver';
import { readBackup } from './backup';

const MASTER = 'korrekt pferd batterie';
const PASSWORD = 'backup passwort 1';

async function open() {
  const session = createSession(createVault(createMemoryStorage()), createTestDriver());
  await session.start();
  await session.setup(MASTER);
  return session;
}

async function filled() {
  const session = await open();
  const base = { balanceDate: '2027-01-01', bankName: null, openingCents: 1000 };
  const giro = await session.accounts().add({ ...base, name: 'Geheimes Giro', kind: 'checking', iban: null });
  const savings = await session.accounts().add({ ...base, name: 'Tagesgeld', kind: 'call_money', iban: null });
  await session.categories().add({ name: 'Bäcker', kind: 'expense', parentId: 'groceries' });
  const child = (await session.categories().list()).at(-1)!;
  const transaction = {
    kind: 'expense',
    accountId: giro,
    toAccountId: null,
    cents: 350,
    date: '2027-01-02',
    valueDate: null,
    description: 'Brötchen "süß" 🥐',
    categoryId: child.id,
    note: null,
    source: 'csv',
  } as const;
  await session
    .transactions()
    .applyImport(giro, [{ key: 'k', original: [['a', 'b']], transaction }], [], '2027-01-02');
  await session.categoryRules().save({ pattern: 'baecker', categoryId: child.id });
  await session.budgets().save({ categoryId: 'groceries', period: 'monthly', cents: 40_000 });
  await session.goals().add({ name: 'Urlaub', targetCents: 5, savedCents: 1, accountId: savings, targetDate: null });
  await session.savings().addRule({
    kind: 'fixed',
    sourceAccountId: giro,
    targetAccountId: savings,
    cents: 100,
    percent: null,
    interval: 'monthly',
    startDate: '2027-01-01',
    reserveCents: 0,
    active: true,
  });
  await session.setAutoLock(300);
  await session.bank().saveAccess({ appId: 'app', privateKey: 'GEHEIMER-SCHLUESSEL' });
  return session;
}

async function snapshot(session: Awaited<ReturnType<typeof open>>) {
  return {
    accounts: await session.accounts().list(),
    categories: await session.categories().list(),
    transactions: await session.transactions().list(),
    imports: await session.transactions().listImports(),
    rules: await session.categoryRules().list(),
    budgets: await session.budgets().list(),
    goals: await session.goals().list(),
    savings: await session.savings().listRules(),
  };
}

it('überträgt alle Daten auf ein anderes Gerät, aber nicht den Bankzugang', async () => {
  const old = await filled();
  const file = await old.createBackup(PASSWORD);
  const text = Buffer.from(file).toString('latin1');
  expect(text).not.toContain('Geheimes Giro');
  expect(JSON.stringify(await readBackup(file, PASSWORD))).not.toContain('GEHEIMER');

  const next = await open();
  await next.accounts().add({
    name: 'Alt', kind: 'cash', openingCents: 5, balanceDate: '2027-01-01', iban: null, bankName: null,
  });
  await next.restoreBackup(file, PASSWORD);
  expect(await snapshot(next)).toEqual(await snapshot(old));
  expect(next.getState()).toMatchObject({ status: 'unlocked', autoLock: 300 });
  expect(await next.bank().getAccess()).toBeNull();
  // Danach vergibt die Datenbank weiter neue Nummern.
  const id = await next.accounts().add({
    name: 'Neu', kind: 'cash', openingCents: 0, balanceDate: '2027-01-01', iban: null, bankName: null,
  });
  expect(id).toBe(3);
});

it('lehnt falsche Passwörter, fremde und veränderte Dateien ab, ohne etwas zu ändern', async () => {
  const session = await filled();
  const before = await snapshot(session);
  const file = await session.createBackup(PASSWORD);
  await expect(session.restoreBackup(file, 'falsches passwort')).rejects.toThrow(/Passwort passt nicht/);
  const changed = file.slice();
  changed[changed.length - 1] ^= 1;
  await expect(session.restoreBackup(changed, PASSWORD)).rejects.toThrow(/Passwort passt nicht/);
  const weaker = Buffer.from(Buffer.from(file).toString('latin1').replace('"passes":3', '"passes":2'), 'latin1');
  await expect(session.restoreBackup(new Uint8Array(weaker), PASSWORD)).rejects.toThrow(/Passwort passt nicht/);
  const greedy = Buffer.from(
    Buffer.from(file).toString('latin1').replace('"memoryKiB":65536', '"memoryKiB":99999999'), 'latin1',
  );
  await expect(session.restoreBackup(new Uint8Array(greedy), PASSWORD)).rejects.toThrow(/kein Backup/);
  for (const other of [new Uint8Array(0), new TextEncoder().encode('Datum;Betrag\n1;2')]) {
    await expect(session.restoreBackup(other, PASSWORD)).rejects.toThrow(/kein Backup/);
  }
  await expect(session.createBackup('kurz')).rejects.toThrow(RangeError);
  expect(await snapshot(session)).toEqual(before);
});
