import { Directory, File } from 'expo-file-system';
import { Platform } from 'react-native';

import { MAX_BACKUP_BYTES } from '@/backup/backup';

import { MAX_FILE_BYTES, StatementError } from './read-statement';

const MAX_TEXT_BYTES = 1024 * 1024;

/**
 * Gibt null zurück, wenn die Auswahl abgebrochen wurde. Der Name der Datei fehlt,
 * weil Android hier nur eine interne Kennung wie "document:38" liefert.
 */
async function pickFile(maxBytes: number): Promise<Uint8Array | null> {
  // Viele Dateimanager kennen CSV, PEM und Backups nicht als eigenen Typ. Deshalb keine Einschränkung.
  const picked = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (picked.canceled) return null;
  const file = picked.result;
  try {
    if (file.size > maxBytes) throw new StatementError(`Die Datei ist größer als ${maxBytes / 1024 / 1024} MB.`);
    return await file.bytes();
  } finally {
    // Nur iOS legt eine Kopie an. Auf Android wäre es das Original.
    if (Platform.OS === 'ios') file.delete();
  }
}

export const pickCsvFile = () => pickFile(MAX_FILE_BYTES);
export const pickBackupFile = () => pickFile(MAX_BACKUP_BYTES);

export async function pickTextFile(): Promise<string | null> {
  const bytes = await pickFile(MAX_TEXT_BYTES);
  return bytes && new TextDecoder().decode(bytes);
}

/** Gibt false zurück, wenn kein Ordner gewählt wurde. */
export async function saveFile(name: string, mimeType: string, content: string | Uint8Array): Promise<boolean> {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(`${error.name} ${error.message}`)) return false;
    throw error;
  }
  await directory.createFile(name, mimeType).write(content);
  return true;
}
