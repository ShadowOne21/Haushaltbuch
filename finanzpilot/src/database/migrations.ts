import type { SQLiteDatabase } from 'expo-sqlite';

export type MigrationDatabase = Pick<
  SQLiteDatabase,
  'execAsync' | 'getFirstAsync' | 'runAsync' | 'withTransactionAsync'
>;

/** Neue Einträge hinten anfügen. Ausgelieferte Einträge nie mehr ändern. */
export const migrations: string[] = [
  `CREATE TABLE app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  ) STRICT;`,
  `CREATE TABLE receipts (
    id INTEGER PRIMARY KEY NOT NULL,
    merchant TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    date TEXT NOT NULL,
    category TEXT NOT NULL
  ) STRICT;
  CREATE INDEX receipts_by_date ON receipts (date);`,
];

export async function migrate(db: MigrationDatabase, steps: string[] = migrations) {
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    ) STRICT;`,
  );
  const row = await db.getFirstAsync<{ version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  const current = row?.version ?? 0;
  if (current > steps.length) {
    throw new Error('Die Datenbank stammt aus einer neueren App-Version.');
  }

  for (let version = current + 1; version <= steps.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(steps[version - 1]);
      await db.runAsync(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        version,
        new Date().toISOString(),
      );
    });
  }
}
