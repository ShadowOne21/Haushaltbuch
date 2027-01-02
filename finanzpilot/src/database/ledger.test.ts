import type { NewAccount } from '@/domain/accounts';
import type { NewTransaction } from '@/domain/transactions';

import { createTestDatabase } from '../../jest/test-driver';
import { createAccountsRepository } from './accounts-repository';
import { createCategoriesRepository } from './categories-repository';
import { migrate, migrations } from './migrations';
import { createTransactionsRepository } from './transactions-repository';

const giro: NewAccount = {
  name: 'Giro',
  kind: 'checking',
  openingCents: 100,
  balanceDate: '2026-12-01',
  iban: null,
  bankName: null,
};
const rewe: NewTransaction = {
  kind: 'expense',
  accountId: null,
  toAccountId: null,
  cents: 4280,
  date: '2026-12-30',
  valueDate: null,
  description: 'REWE',
  categoryId: 'groceries',
  note: null,
  source: 'manual',
};

async function setUp() {
  const db = createTestDatabase();
  await migrate(db);
  return {
    accounts: createAccountsRepository(db),
    categories: createCategoriesRepository(db),
    transactions: createTransactionsRepository(db),
  };
}

it('übernimmt vorhandene Quittungen als Buchungen', async () => {
  const db = createTestDatabase();
  await migrate(db, migrations.slice(0, 2));
  await db.runAsync(
    "INSERT INTO receipts (merchant, amount_cents, date, category) VALUES ('REWE', 4280, '2026-12-30', 'groceries'), ('Alt', 100, '2026-12-01', 'gibt-es-nicht')",
  );
  await migrate(db);
  const list = await createTransactionsRepository(db).list();
  expect(list).toEqual([
    { ...rewe, id: 1, source: 'receipt' },
    { ...rewe, id: 2, description: 'Alt', cents: 100, date: '2026-12-01', categoryId: null, source: 'receipt' },
  ]);
});

it('speichert, ändert und löscht Buchungen', async () => {
  const { transactions } = await setUp();
  const id = await transactions.add(rewe);
  await transactions.update({ ...rewe, id, categoryId: 'shopping' });
  expect(await transactions.get(id)).toEqual({ ...rewe, id, categoryId: 'shopping' });
  await transactions.remove(id);
  expect(await transactions.list()).toEqual([]);
});

it('lässt nur sinnvolle Umbuchungen zu', async () => {
  const { accounts, transactions } = await setUp();
  const from = await accounts.add(giro);
  const to = await accounts.add({ ...giro, name: 'Tagesgeld', kind: 'call_money' });
  const transfer = { ...rewe, kind: 'transfer', accountId: from, toAccountId: to, categoryId: null } as const;
  await transactions.add(transfer);
  await expect(transactions.add({ ...transfer, toAccountId: from })).rejects.toThrow();
  await expect(transactions.add({ ...transfer, toAccountId: null })).rejects.toThrow();
  await expect(transactions.add({ ...transfer, categoryId: 'other' })).rejects.toThrow();
  await expect(transactions.add({ ...rewe, toAccountId: to })).rejects.toThrow();
});

it('löscht nur Konten ohne Buchungen, archivieren geht immer', async () => {
  const { accounts, transactions } = await setUp();
  const id = await accounts.add(giro);
  await transactions.add({ ...rewe, accountId: id });
  await expect(accounts.remove(id)).rejects.toThrow();
  await accounts.update({ ...giro, id, archived: true });
  expect(await accounts.list()).toEqual([{ ...giro, id, archived: true }]);
});

it('verschiebt Buchungen beim Löschen eigener Kategorien', async () => {
  const { categories, transactions } = await setUp();
  const find = async (name: string) => (await categories.list()).find((item) => item.name === name)!;
  await categories.add({ name: 'Benzin', kind: 'income', parentId: 'mobility' });
  await categories.add({ name: 'Haustier', kind: 'expense', parentId: null });
  const fuel = await find('Benzin');
  expect(fuel).toMatchObject({ kind: 'expense', parentId: 'mobility', builtIn: false });
  await expect(categories.add({ name: 'Zu tief', kind: 'expense', parentId: fuel.id })).rejects.toThrow();
  const pet = await find('Haustier');
  await categories.add({ name: 'Futter', kind: 'expense', parentId: pet.id });
  const food = await find('Futter');

  const first = await transactions.add({ ...rewe, categoryId: fuel.id });
  const second = await transactions.add({ ...rewe, categoryId: food.id });
  await categories.remove(fuel);
  await categories.remove(pet);
  expect((await transactions.get(first))?.categoryId).toBe('mobility');
  expect((await transactions.get(second))?.categoryId).toBeNull();
  expect((await categories.list()).every(({ builtIn }) => builtIn)).toBe(true);
  await expect(categories.remove(await find('Shopping'))).rejects.toThrow();
});

it('importiert ganz oder gar nicht und behält die Angaben der Bank', async () => {
  const { accounts, transactions } = await setUp();
  const id = await accounts.add(giro);
  const entry = {
    key: 'a',
    original: [['Buchungstext', 'REWE SAGT DANKE']] as [string, string][],
    transaction: { ...rewe, accountId: id, source: 'csv' as const },
  };
  const change = [{ accountId: id, cents: 5 }];
  await expect(transactions.applyImport(id, [entry, entry], change, '2026-12-31')).rejects.toThrow();
  expect(await transactions.list()).toEqual([]);

  await transactions.applyImport(id, [entry], change, '2026-12-31');
  const [saved] = await transactions.list();
  await transactions.update({ ...saved, description: 'Einkauf' });
  expect(await transactions.originalsOf(saved.id)).toEqual([entry.original]);
  expect((await accounts.list())[0]).toMatchObject({ openingCents: 105, balanceDate: '2026-12-31' });
  await transactions.remove(saved.id);
  expect(await transactions.listImports()).toEqual([]);
});
