import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { toHex } from '@/security/bytes';

import { migrate } from './migrations';

const FILE_NAME = 'finanzpilot.db';

export async function openDatabase(key: Uint8Array): Promise<SQLite.SQLiteDatabase> {
  // Eigene Verbindung, damit nach dem Sperren keine offene wiederverwendet wird.
  const db = await SQLite.openDatabaseAsync(FILE_NAME, { useNewConnection: true });
  try {
    // Ohne SQLCipher würde "PRAGMA key" still ignoriert und unverschlüsselt gespeichert.
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (!cipher?.cipher_version) throw new Error('Diese App-Version enthält kein SQLCipher.');

    await db.execAsync(`PRAGMA key = "x'${toHex(key)}'"`);
    await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
    await migrate(db);
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export async function changeKey(db: SQLite.SQLiteDatabase, key: Uint8Array): Promise<void> {
  await db.execAsync(`PRAGMA rekey = "x'${toHex(key)}'"`);
  // Erst wenn die Datenbank mit dem neuen Schlüssel lesbar ist, darf der alte weg.
  const check = await openDatabase(key);
  await check.closeAsync();
}

export function databaseExists(): boolean {
  return new File(toUri(SQLite.defaultDatabaseDirectory), FILE_NAME).exists;
}

export async function deleteDatabase(): Promise<void> {
  if (databaseExists()) await SQLite.deleteDatabaseAsync(FILE_NAME);
}

function toUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}
