/** Zeichen, die Windows-1252 an den Stellen 0x80 bis 0x9F hat. */
const WINDOWS_1252 =
  '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

/** Hermes hat keinen TextDecoder für alte Zeichensätze, deutsche Banken nutzen sie aber noch. */
function decodeWindows1252(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += 4096) {
    parts.push(
      String.fromCharCode(
        ...Array.from(bytes.subarray(start, start + 4096), (byte) =>
          byte >= 0x80 && byte < 0xa0 ? WINDOWS_1252.charCodeAt(byte - 0x80) : byte,
        ),
      ),
    );
  }
  return parts.join('');
}

/** Gibt null zurück, wenn die Daten kein gültiges UTF-8 sind. */
function decodeUtf8(bytes: Uint8Array): string | null {
  const parts: string[] = [];
  let codes: number[] = [];
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i++];
    const extra = first < 0x80 ? 0 : first >= 0xc2 && first < 0xe0 ? 1 : first >= 0xe0 && first < 0xf0 ? 2 : first >= 0xf0 && first < 0xf5 ? 3 : -1;
    if (extra < 0 || i + extra > bytes.length) return null;
    let code = extra === 0 ? first : first & (0x3f >> extra);
    for (let n = 0; n < extra; n++) {
      const next = bytes[i++];
      if ((next & 0xc0) !== 0x80) return null;
      code = (code << 6) | (next & 0x3f);
    }
    if (code > 0x10ffff || (code >= 0xd800 && code < 0xe000)) return null;
    codes.push(code);
    if (codes.length === 4096) {
      parts.push(String.fromCodePoint(...codes));
      codes = [];
    }
  }
  return parts.join('') + String.fromCodePoint(...codes);
}

export function decodeText(bytes: Uint8Array): string {
  const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return decodeUtf8(hasBom ? bytes.subarray(3) : bytes) ?? decodeWindows1252(bytes);
}
