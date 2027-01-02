import QuickCrypto, {
  argon2,
  createCipheriv,
  createDecipheriv,
  createSign,
  randomBytes as nativeRandomBytes,
} from 'react-native-quick-crypto';

import { DecryptionError, type Argon2Params, type Sealed } from './crypto-types';

const KEY_LENGTH = 32;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;

export function randomBytes(length: number): Uint8Array {
  return new Uint8Array(nativeRandomBytes(length));
}

/** Leitet mit Argon2id einen 256-Bit-Schlüssel ab, ohne die Oberfläche zu blockieren. */
export function deriveKey(password: string, params: Argon2Params): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: password,
        nonce: params.salt,
        parallelism: params.parallelism,
        memory: params.memoryKiB,
        passes: params.passes,
        tagLength: KEY_LENGTH,
      },
      (error, key) => (error ? reject(error) : resolve(new Uint8Array(key))),
    );
  });
}

/** Verschlüsselt mit AES-256-GCM. `context` wird mitgeprüft, aber nicht verschlüsselt. */
export async function seal(
  key: Uint8Array,
  plaintext: Uint8Array,
  context: Uint8Array,
): Promise<Sealed> {
  const nonce = randomBytes(NONCE_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_LENGTH });
  cipher.setAAD(QuickCrypto.Buffer.from(context));
  const parts = [cipher.update(plaintext), cipher.final(), cipher.getAuthTag()];
  return { nonce, ciphertext: concat(parts as Uint8Array[]) };
}

export async function unseal(
  key: Uint8Array,
  { nonce, ciphertext }: Sealed,
  context: Uint8Array,
): Promise<Uint8Array> {
  if (ciphertext.length < TAG_LENGTH) throw new DecryptionError('Daten sind unvollständig.');
  const tagStart = ciphertext.length - TAG_LENGTH;
  const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_LENGTH });
  decipher.setAAD(QuickCrypto.Buffer.from(context));
  decipher.setAuthTag(QuickCrypto.Buffer.from(ciphertext.slice(tagStart)));
  const start = decipher.update(ciphertext.slice(0, tagStart)) as Uint8Array;
  try {
    return concat([start, decipher.final() as Uint8Array]);
  } catch {
    throw new DecryptionError('Falscher Schlüssel oder veränderte Daten.');
  }
}

/** Unterschreibt mit RSA und SHA-256. privateKey ist ein Schlüssel im PEM-Format. */
export async function signRs256(privateKey: string, text: string): Promise<Uint8Array> {
  const signer = createSign('RSA-SHA256');
  signer.update(text);
  return new Uint8Array(signer.sign(privateKey));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
