import { Directory, File } from 'expo-file-system';
import { Platform } from 'react-native';

import { MAX_FILE_BYTES, StatementError } from './read-statement';

/**
 * Gibt null zurück, wenn die Auswahl abgebrochen wurde. Der Name der Datei fehlt,
 * weil Android hier nur eine interne Kennung wie "document:38" liefert.
 */
export async function pickCsvFile(): Promise<Uint8Array | null> {
  // Viele Dateimanager kennen CSV nicht als eigenen Typ. Deshalb keine Einschränkung.
  const picked = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (picked.canceled) return null;
  const file = picked.result;
  try {
    if (file.size > MAX_FILE_BYTES) throw new StatementError('Die Datei ist größer als 10 MB.');
    return await file.bytes();
  } finally {
    // Nur iOS legt eine Kopie an. Auf Android wäre es das Original.
    if (Platform.OS === 'ios') file.delete();
  }
}

/** Gibt false zurück, wenn kein Ordner gewählt wurde. */
export async function saveCsvFile(name: string, content: string): Promise<boolean> {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(`${error.name} ${error.message}`)) return false;
    throw error;
  }
  await directory.createFile(name, 'text/csv').write(content);
  return true;
}
