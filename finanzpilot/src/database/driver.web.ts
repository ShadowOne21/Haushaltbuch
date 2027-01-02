import * as SQLite from 'expo-sqlite';

import { migrate } from './migrations';

let exists = false;

/** Die Browser-Vorschau hält die Datenbank nur im Arbeitsspeicher, unverschlüsselt. */
export async function openDatabase(_key: Uint8Array): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  exists = true;
  return db;
}

/** Ohne Verschlüsselung gibt es im Browser nichts zu tun. */
export async function changeKey(): Promise<void> {}

export function databaseExists(): boolean {
  return exists;
}

export async function deleteDatabase(): Promise<void> {
  exists = false;
}
