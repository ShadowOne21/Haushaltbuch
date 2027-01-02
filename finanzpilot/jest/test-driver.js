const { DatabaseSync } = require('node:sqlite');

/** Bildet die benutzten Teile von expo-sqlite auf das SQLite aus Node ab. */
function createTestDatabase() {
  const db = new DatabaseSync(':memory:');
  return {
    execAsync: async (sql) => db.exec(sql),
    getFirstAsync: async (sql, ...params) => db.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
    runAsync: async (sql, ...params) => {
      const { changes, lastInsertRowid } = db.prepare(sql).run(...params);
      return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
    },
    closeAsync: async () => {},
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** Behält die Datenbank über das Sperren hinweg und öffnet nur mit dem richtigen Schlüssel. */
function createTestDriver() {
  let stored = null;
  return {
    async openDatabase(key) {
      const { migrate } = require('../src/database/migrations');
      const hex = Buffer.from(key).toString('hex');
      stored ??= { hex, db: createTestDatabase() };
      if (stored.hex !== hex) throw new Error('file is not a database');
      await migrate(stored.db);
      return stored.db;
    },
    changeKey: async (_db, key) => void (stored.hex = Buffer.from(key).toString('hex')),
    databaseExists: () => stored !== null,
    deleteDatabase: async () => void (stored = null),
  };
}

module.exports = { createTestDatabase, createTestDriver };
