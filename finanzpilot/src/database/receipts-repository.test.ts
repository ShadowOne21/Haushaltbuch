import { createTestDatabase } from '../../jest/test-driver';
import { migrate } from './migrations';
import { createReceiptsRepository } from './receipts-repository';

const rewe = { merchant: 'REWE', cents: 4280, date: '2026-12-30', category: 'groceries' } as const;

async function setUp() {
  const db = createTestDatabase();
  await migrate(db);
  return createReceiptsRepository(db);
}

it('speichert, ändert, sortiert und löscht Quittungen', async () => {
  const receipts = await setUp();
  await receipts.add(rewe);
  await receipts.add({ ...rewe, merchant: 'Shell', date: '2026-12-31', category: 'mobility' });
  const [shell, first] = await receipts.list();
  expect(first).toEqual({ ...rewe, id: first.id });
  await receipts.update({ ...shell, cents: 6010 });
  expect(await receipts.get(shell.id)).toMatchObject({ merchant: 'Shell', cents: 6010 });
  await receipts.remove(shell.id);
  expect(await receipts.list()).toEqual([first]);
});

it('merkt sich die zuletzt gewählte Kategorie eines Händlers', async () => {
  const receipts = await setUp();
  expect(await receipts.lastCategoryFor('REWE')).toBeNull();
  await receipts.add(rewe);
  await receipts.add({ ...rewe, category: 'shopping' });
  expect(await receipts.lastCategoryFor('rewe')).toBe('shopping');
});
