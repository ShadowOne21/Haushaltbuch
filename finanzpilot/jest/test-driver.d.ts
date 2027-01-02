import type { SQLiteDatabase } from 'expo-sqlite';

export function createTestDatabase(): SQLiteDatabase;
export function createTestDriver(): {
  openDatabase: (key: Uint8Array) => Promise<SQLiteDatabase>;
  databaseExists: () => boolean;
  deleteDatabase: () => Promise<void>;
};
