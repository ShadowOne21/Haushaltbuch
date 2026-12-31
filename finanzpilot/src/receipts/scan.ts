import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { parseReceipt, type ParsedReceipt } from './parse-receipt';
import { recognizeLines } from './recognize';

/** Liest das Foto aus und löscht es danach, auch wenn das Auslesen scheitert. */
export async function scanReceipt(uri: string): Promise<ParsedReceipt> {
  try {
    return parseReceipt(await recognizeLines(uri));
  } finally {
    if (Platform.OS !== 'web') new File(uri).delete();
  }
}
