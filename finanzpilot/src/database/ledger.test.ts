import type { NewAccount } from '@/domain/accounts';
import type { NewRecurringRule } from '@/domain/recurring';
import type { NewTransaction } from '@/domain/transactions';

import { createTestDatabase } from '../../jest/test-driver';
import { createAccountsRepository } from './accounts-repository';
import { createCategoriesRepository } from './categories-repository';
import { createCategoryRulesRepository } from './category-rules-repository';
import { migrate, migrations } from './migrations';
import { createRecurringRepository } from './recurring-repository';
import { createSavingsRepository } from './savings-repository';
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
  pending: false,
};

const netflix: NewRecurringRule = {
  name: 'Netflix',
  kind: 'expense',
  cents: 1299,
  interval: 'monthly',
  startDate: '2026-12-05',
  endDate: null,
  pattern: 'netflix',
  accountId: null,
  categoryId: 'subscriptions',
};

async function setUp() {
  const db = createTestDatabase();
  await migrate(db);
  return {
    accounts: createAccountsRepository(db),
    categories: createCategoriesRepository(db),
    categoryRules: createCategoryRulesRepository(db),
    recurring: createRecurringRepository(db),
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
  const { categories, categoryRules, recurring, transactions } = await setUp();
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
  await categoryRules.save({ pattern: 'aral', categoryId: fuel.id });
  await categoryRules.save({ pattern: 'fressnapf', categoryId: food.id });
  await recurring.add({ ...netflix, categoryId: food.id });
  await categories.remove(fuel);
  await categories.remove(pet);
  expect(await categoryRules.list()).toMatchObject([{ pattern: 'aral', categoryId: 'mobility' }]);
  expect(await recurring.list()).toMatchObject([{ categoryId: null }]);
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

it('ersetzt Regeln je Text, aber getrennt nach Ausgaben und Einnahmen', async () => {
  const { categoryRules } = await setUp();
  await categoryRules.save({ pattern: 'muster', categoryId: 'shopping' });
  await categoryRules.save({ pattern: 'muster', categoryId: 'salary' });
  await categoryRules.save({ pattern: 'muster', categoryId: 'leisure' });
  const rules = await categoryRules.list();
  expect(rules.map(({ categoryId }) => categoryId)).toEqual(['salary', 'leisure']);
  await categoryRules.remove(rules[0].id);
  expect(await categoryRules.list()).toEqual([rules[1]]);
});

it('füllt nur fehlende Kategorien', async () => {
  const { transactions } = await setUp();
  const open = await transactions.add({ ...rewe, categoryId: null });
  const decided = await transactions.add(rewe);
  await transactions.fillCategories([open, decided].map((id) => ({ id, categoryId: 'shopping' })));
  expect((await transactions.get(open))?.categoryId).toBe('shopping');
  expect((await transactions.get(decided))?.categoryId).toBe('groceries');
});

it('speichert wiederkehrende Zahlungen, Ausfälle und abgelehnte Vorschläge', async () => {
  const { recurring } = await setUp();
  await recurring.add(netflix);
  const [rule] = await recurring.list();
  await recurring.update({ ...rule, cents: 1599 });
  await recurring.setSkipped(rule.id, '2027-01-05', true);
  await recurring.setSkipped(rule.id, '2027-01-05', true);
  expect(await recurring.list()).toEqual([{ ...netflix, id: rule.id, cents: 1599, skipped: ['2027-01-05'] }]);
  await recurring.setSkipped(rule.id, '2027-01-05', false);
  expect((await recurring.list())[0].skipped).toEqual([]);
  await recurring.ignore({ kind: 'expense', pattern: 'rewe' });
  expect(await recurring.listIgnored()).toEqual([{ kind: 'expense', pattern: 'rewe' }]);
  await recurring.remove(rule.id);
  expect(await recurring.list()).toEqual([]);
});

it('behält beim Umzug der Buchungen die Angaben der Bank und die Verweise', async () => {
  const db = createTestDatabase();
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db, migrations.slice(0, 6));
  await db.execAsync(`
    INSERT INTO accounts (name, kind, balance_date) VALUES ('Giro', 'checking', '2026-12-01');
    INSERT INTO transactions (id, kind, account_id, amount_cents, date, description, source)
      VALUES (7, 'expense', 1, 500, '2026-12-01', 'REWE', 'csv');
    INSERT INTO transaction_imports VALUES ('k', 7, 1, '[["Betrag","-5,00"]]');`);
  await migrate(db);
  const transactions = createTransactionsRepository(db);
  expect(await transactions.list()).toEqual([expect.objectContaining({ id: 7, source: 'csv', pending: false })]);
  expect(await transactions.originalsOf(7)).toEqual([[['Betrag', '-5,00']]]);
  expect(await transactions.add({ ...rewe, source: 'bank' })).toBe(8);
  await transactions.remove(7);
  expect(await transactions.listImports()).toEqual([]);
  expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
});

it('trägt eine bestätigte Überweisung genau einmal ein', async () => {
  const db = createTestDatabase();
  await migrate(db);
  const savings = createSavingsRepository(db);
  const accounts = createAccountsRepository(db);
  const source = await accounts.add(giro);
  const target = await accounts.add({ ...giro, name: 'Tagesgeld' });
  await savings.addRule({
    kind: 'fixed', sourceAccountId: source, targetAccountId: target, cents: 100, percent: null,
    interval: 'monthly', startDate: '2026-12-01', reserveCents: 0, active: true,
  });
  const draft = {
    ruleId: 1, occasion: '2026-12-01', sourceAccountId: source, targetAccountId: target,
    cents: 100, reserveCents: 0, createdOn: '2026-12-01',
  };
  await savings.addIntents([draft, draft]);
  await savings.addIntents([draft]);
  expect(await savings.listIntents()).toHaveLength(1);
  // Ohne Bestätigung geht nichts, und danach ist der Betrag fest.
  await expect(savings.complete(1, '2026-12-02', 'Sparen')).rejects.toThrow();
  await savings.confirm(1);
  await expect(savings.setAmount(1, 999_999)).rejects.toThrow();
  await savings.complete(1, '2026-12-02', 'Sparen');
  await expect(savings.complete(1, '2026-12-02', 'Sparen')).rejects.toThrow();
  await expect(savings.cancel(1)).rejects.toThrow();
  const booked = await createTransactionsRepository(db).list();
  expect(booked).toEqual([expect.objectContaining({ kind: 'transfer', cents: 100, toAccountId: target })]);
  expect(await savings.listIntents()).toEqual([expect.objectContaining({ status: 'done', transactionId: booked[0].id })]);
});
