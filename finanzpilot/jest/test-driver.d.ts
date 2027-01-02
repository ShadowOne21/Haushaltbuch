import type { SQLiteDatabase } from 'expo-sqlite';

export function createTestDatabase(): SQLiteDatabase;
export function createTestDriver(): {
  openDatabase: (key: Uint8Array) => Promise<SQLiteDatabase>;
  changeKey: (db: SQLiteDatabase, key: Uint8Array) => Promise<void>;
  databaseExists: () => boolean;
  deleteDatabase: () => Promise<void>;
};
