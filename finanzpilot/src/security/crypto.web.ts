/** Browser-Vorschau: gleiche Verfahren, umgesetzt mit WebCrypto und JavaScript. */
import { argon2idAsync } from '@noble/hashes/argon2';

import { DecryptionError, type Argon2Params, type Sealed } from './crypto-types';

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function deriveKey(password: string, params: Argon2Params): Promise<Uint8Array> {
  return argon2idAsync(password, params.salt, {
    m: params.memoryKiB,
    t: params.passes,
    p: params.parallelism,
    dkLen: 32,
  });
}

export async function seal(
  key: Uint8Array,
  plaintext: Uint8Array,
  context: Uint8Array,
): Promise<Sealed> {
  const nonce = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: new Uint8Array(context) },
    await importKey(key),
    new Uint8Array(plaintext),
  );
  return { nonce, ciphertext: new Uint8Array(ciphertext) };
}

export async function unseal(
  key: Uint8Array,
  { nonce, ciphertext }: Sealed,
  context: Uint8Array,
): Promise<Uint8Array> {
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(nonce), additionalData: new Uint8Array(context) },
      await importKey(key),
      new Uint8Array(ciphertext),
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new DecryptionError('Falscher Schlüssel oder veränderte Daten.');
  }
}

function importKey(key: Uint8Array) {
  return crypto.subtle.importKey('raw', new Uint8Array(key), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}
