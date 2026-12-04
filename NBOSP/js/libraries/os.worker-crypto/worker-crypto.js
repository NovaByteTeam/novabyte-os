'use strict';

// os.worker-crypto — crypto worker payload (inline blob).
//
// Extracted verbatim from js/core/services/workers.js (shared-JavaScript-to-
// NovaLib refactor). Owns exactly one job: the crypto worker source string —
// SHA-256 digests and the PBKDF2 (100k iterations, SHA-256, 256-bit)
// derivation that js/core/core/boot.js builds OS.workers.crypto from (the
// lock screen and app-secrets flows consume it). The entry keeps the
// classic-script contract: the payload is installed on window at load time
// exactly like the flat script it replaces, and the same binding is exported
// for ES-module consumers (NovaLibraries loader, vitest).

const CRYPTO_WORKER_CODE = `
'use strict';

async function sha256(data) {
  const encoder = new TextEncoder();
  const buffer = encoder.encode(data);
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  const array = Array.from(new Uint8Array(hash));
  return array.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function pbkdf2Hash(pin, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256'
  }, keyMaterial, 256);
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2,'0')).join('');
}

self.onmessage = async (e) => {
  const { id, method, args } = e.data;
  try {
    let result;
    switch (method) {
      case 'sha256': result = await sha256(args[0]); break;
      case 'pbkdf2': result = await pbkdf2Hash(args[0], args[1]); break;
      default: result = null;
    }
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
`;

// --- Classic-script global surface (preserved from workers.js) -------------
if (typeof window !== 'undefined') {
  window.CRYPTO_WORKER_CODE = CRYPTO_WORKER_CODE;
} else if (typeof globalThis !== 'undefined') {
  globalThis.CRYPTO_WORKER_CODE = CRYPTO_WORKER_CODE;
}

export { CRYPTO_WORKER_CODE };
