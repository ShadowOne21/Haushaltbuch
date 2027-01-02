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
  `CREATE TABLE accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL
      CHECK (kind IN ('checking', 'savings', 'call_money', 'credit_card', 'cash', 'other')),
    currency TEXT NOT NULL DEFAULT 'EUR',
    opening_balance_cents INTEGER NOT NULL DEFAULT 0,
    balance_date TEXT NOT NULL,
    iban TEXT UNIQUE,
    bank_name TEXT,
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
  ) STRICT;

  CREATE TABLE categories (
    id TEXT PRIMARY KEY NOT NULL,
    parent_id TEXT REFERENCES categories (id),
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
    name TEXT NOT NULL,
    built_in INTEGER NOT NULL DEFAULT 0 CHECK (built_in IN (0, 1))
  ) STRICT;
  INSERT INTO categories (id, kind, name, built_in) VALUES
    ('groceries', 'expense', 'Lebensmittel', 1),
    ('housing', 'expense', 'Wohnen und Miete', 1),
    ('energy', 'expense', 'Strom und Energie', 1),
    ('internet', 'expense', 'Internet und Telefon', 1),
    ('mobility', 'expense', 'Mobilität und Tanken', 1),
    ('leisure', 'expense', 'Restaurants und Freizeit', 1),
    ('health', 'expense', 'Gesundheit', 1),
    ('insurance', 'expense', 'Versicherungen', 1),
    ('subscriptions', 'expense', 'Abonnements', 1),
    ('shopping', 'expense', 'Shopping', 1),
    ('education', 'expense', 'Bildung', 1),
    ('other', 'expense', 'Sonstige Ausgaben', 1),
    ('salary', 'income', 'Gehalt', 1),
    ('other_income', 'income', 'Sonstige Einnahmen', 1);

  CREATE TABLE transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'refund', 'transfer')),
    account_id INTEGER REFERENCES accounts (id),
    to_account_id INTEGER REFERENCES accounts (id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    date TEXT NOT NULL,
    value_date TEXT,
    description TEXT NOT NULL,
    category_id TEXT REFERENCES categories (id),
    note TEXT,
    source TEXT NOT NULL CHECK (source IN ('manual', 'receipt', 'csv')),
    CHECK ((kind = 'transfer') = (to_account_id IS NOT NULL)),
    CHECK (kind <> 'transfer'
      OR (account_id IS NOT NULL AND account_id <> to_account_id AND category_id IS NULL))
  ) STRICT;
  CREATE INDEX transactions_by_date ON transactions (date);

  CREATE TABLE transaction_imports (
    import_key TEXT PRIMARY KEY NOT NULL,
    transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
    account_id INTEGER NOT NULL REFERENCES accounts (id),
    original TEXT NOT NULL
  ) STRICT;
  CREATE INDEX transaction_imports_by_transaction ON transaction_imports (transaction_id);

  INSERT INTO transactions (kind, amount_cents, date, description, category_id, source)
    SELECT 'expense', amount_cents, date, merchant,
      (SELECT id FROM categories WHERE id = receipts.category), 'receipt'
    FROM receipts ORDER BY id;
  DROP TABLE receipts;`,
  `CREATE TABLE category_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    pattern TEXT NOT NULL CHECK (pattern <> ''),
    category_id TEXT NOT NULL REFERENCES categories (id)
  ) STRICT;

  CREATE TABLE recurring_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    interval TEXT NOT NULL
      CHECK (interval IN ('weekly', 'monthly', 'quarterly', 'half_yearly', 'yearly')),
    start_date TEXT NOT NULL,
    end_date TEXT,
    pattern TEXT NOT NULL CHECK (pattern <> ''),
    account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
    category_id TEXT REFERENCES categories (id)
  ) STRICT;

  CREATE TABLE recurring_skips (
    rule_id INTEGER NOT NULL REFERENCES recurring_rules (id) ON DELETE CASCADE,
    due_date TEXT NOT NULL,
    PRIMARY KEY (rule_id, due_date)
  ) STRICT;

  CREATE TABLE recurring_ignored (
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
    pattern TEXT NOT NULL,
    PRIMARY KEY (kind, pattern)
  ) STRICT;`,
  `CREATE TABLE budgets (
    category_id TEXT PRIMARY KEY NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
    period TEXT NOT NULL CHECK (period IN ('monthly', 'yearly')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0)
  ) STRICT;

  CREATE TABLE savings_goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    name TEXT NOT NULL,
    target_cents INTEGER NOT NULL CHECK (target_cents > 0),
    saved_cents INTEGER NOT NULL DEFAULT 0 CHECK (saved_cents >= 0),
    account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
    target_date TEXT
  ) STRICT;`,
  `CREATE TABLE notification_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    event_key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    created_on TEXT NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1))
  ) STRICT;`,
  // SQLite kann Prüfregeln nicht ändern. Deshalb ziehen die Buchungen in neue Tabellen um. Die Importe
  // ziehen zuerst mit, weil sie sonst beim Löschen der alten Tabelle mit verschwinden würden.
  `CREATE TABLE new_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'refund', 'transfer')),
    account_id INTEGER REFERENCES accounts (id),
    to_account_id INTEGER REFERENCES accounts (id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    date TEXT NOT NULL,
    value_date TEXT,
    description TEXT NOT NULL,
    category_id TEXT REFERENCES categories (id),
    note TEXT,
    source TEXT NOT NULL CHECK (source IN ('manual', 'receipt', 'csv', 'bank')),
    pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1)),
    CHECK ((kind = 'transfer') = (to_account_id IS NOT NULL)),
    CHECK (kind <> 'transfer'
      OR (account_id IS NOT NULL AND account_id <> to_account_id AND category_id IS NULL))
  ) STRICT;
  INSERT INTO new_transactions (id, kind, account_id, to_account_id, amount_cents, date, value_date,
      description, category_id, note, source)
    SELECT id, kind, account_id, to_account_id, amount_cents, date, value_date,
      description, category_id, note, source FROM transactions;
  CREATE TABLE new_transaction_imports (
    import_key TEXT PRIMARY KEY NOT NULL,
    transaction_id INTEGER NOT NULL REFERENCES new_transactions (id) ON DELETE CASCADE,
    account_id INTEGER NOT NULL REFERENCES accounts (id),
    original TEXT NOT NULL
  ) STRICT;
  INSERT INTO new_transaction_imports SELECT import_key, transaction_id, account_id, original
    FROM transaction_imports ORDER BY rowid;
  DROP TABLE transaction_imports;
  DROP TABLE transactions;
  ALTER TABLE new_transactions RENAME TO transactions;
  ALTER TABLE new_transaction_imports RENAME TO transaction_imports;
  CREATE INDEX transactions_by_date ON transactions (date);
  CREATE INDEX transaction_imports_by_transaction ON transaction_imports (transaction_id);

  CREATE TABLE bank_access (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    app_id TEXT NOT NULL,
    private_key TEXT NOT NULL
  ) STRICT;

  CREATE TABLE bank_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    bank_name TEXT NOT NULL,
    country TEXT NOT NULL,
    session_id TEXT,
    valid_until TEXT NOT NULL,
    auth_state TEXT
  ) STRICT;

  CREATE TABLE bank_accounts (
    identification_hash TEXT PRIMARY KEY NOT NULL,
    connection_id INTEGER NOT NULL REFERENCES bank_connections (id) ON DELETE CASCADE,
    uid TEXT NOT NULL,
    name TEXT NOT NULL,
    iban TEXT,
    currency TEXT NOT NULL,
    account_id INTEGER UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
    synced_until TEXT
  ) STRICT;

  CREATE TABLE sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    started_at INTEGER NOT NULL,
    added INTEGER NOT NULL,
    problem TEXT
  ) STRICT;`,
  `CREATE TABLE savings_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fixed', 'surplus', 'salary')),
    source_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    target_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    amount_cents INTEGER CHECK (amount_cents > 0),
    percent INTEGER CHECK (percent BETWEEN 1 AND 100),
    interval TEXT NOT NULL
      CHECK (interval IN ('weekly', 'monthly', 'quarterly', 'half_yearly', 'yearly')),
    start_date TEXT NOT NULL,
    reserve_cents INTEGER NOT NULL CHECK (reserve_cents >= 0),
    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
    CHECK (source_account_id <> target_account_id),
    CHECK ((kind = 'fixed') = (amount_cents IS NOT NULL)),
    CHECK ((kind = 'fixed') = (percent IS NULL))
  ) STRICT;

  CREATE TABLE transfer_intents (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    rule_id INTEGER REFERENCES savings_rules (id) ON DELETE SET NULL,
    occasion TEXT NOT NULL,
    source_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    target_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    reserve_cents INTEGER NOT NULL CHECK (reserve_cents >= 0),
    created_on TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'done', 'cancelled')),
    transaction_id INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
    UNIQUE (rule_id, occasion)
  ) STRICT;`,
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
