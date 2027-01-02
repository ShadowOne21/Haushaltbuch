import { recognizeText } from 'rn-mlkit-ocr';

import type { TextLine } from './parse-receipt';

/** Liest den Text eines Fotos auf dem Gerät. Das Modell ist in der App enthalten. */
export async function recognizeLines(uri: string): Promise<TextLine[]> {
  const { blocks } = await recognizeText(uri);
  return blocks.flatMap(({ lines }) =>
    lines.map(({ text, frame }) => ({ text, x: frame.x, y: frame.y, height: frame.height })),
  );
}
