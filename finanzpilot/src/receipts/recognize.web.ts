import type { TextLine } from './parse-receipt';

/** Die Browser-Vorschau hat keine Texterkennung. Alle Felder bleiben leer. */
export async function recognizeLines(_uri: string): Promise<TextLine[]> {
  return [];
}
