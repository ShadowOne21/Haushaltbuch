// AES-GCM und Zufall kommen in Tests aus Node, das dieselbe Schnittstelle hat.
// Argon2 fehlt dort und läuft in JavaScript, mit einem Bruchteil des Speichers,
// damit die Tests schnell bleiben. Die echten Werte prüft vault.test.ts.
const crypto = require('node:crypto');
const { Buffer } = require('node:buffer');
const { argon2id } = require('@noble/hashes/argon2');

function argon2(algorithm, params, callback) {
  if (algorithm !== 'argon2id') throw new Error(`Unerwartetes Verfahren: ${algorithm}`);
  const key = argon2id(params.message, params.nonce, {
    m: params.memory / 256,
    t: params.passes,
    p: params.parallelism,
    dkLen: params.tagLength,
  });
  // Kein Timer, weil expo-router in Tests alle Timer anhält.
  Promise.resolve().then(() => callback(null, Buffer.from(key)));
}

const quickCrypto = { ...crypto, Buffer, argon2 };
module.exports = { __esModule: true, default: quickCrypto, ...quickCrypto };
