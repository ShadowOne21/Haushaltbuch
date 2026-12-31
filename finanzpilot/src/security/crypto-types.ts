export type Argon2Params = {
  memoryKiB: number;
  passes: number;
  parallelism: number;
  salt: Uint8Array;
};

export type Sealed = {
  nonce: Uint8Array;
  /** Geheimtext mit angehängtem 16-Byte-Prüfwert von GCM. */
  ciphertext: Uint8Array;
};

/** Die Daten passen nicht zum Schlüssel: falsches Passwort oder verändert. */
export class DecryptionError extends Error {}
