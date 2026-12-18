'use strict';

// Minimal base58 (Bitcoin alphabet, as used by Solana) encoder and decoder.
// In-house on purpose: no new dependency (and `bs58` is on the deny-list because it is
// commonly used with keys). Used only by tests, to generate and validate synthetic
// placeholders.

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INDEX = new Map([...ALPHABET].map((c, i) => [c, BigInt(i)]));

function encode(bytes) {
  const buf = Buffer.from(bytes);
  let n = 0n;
  for (const b of buf) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of buf) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

// Returns a Buffer, or null if the string is not valid base58.
function decode(str) {
  if (typeof str !== 'string' || str.length === 0) return null;
  let n = 0n;
  for (const c of str) {
    const v = INDEX.get(c);
    if (v === undefined) return null;
    n = n * 58n + v;
  }
  const bytes = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const c of str) {
    if (c !== '1') break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

module.exports = { encode, decode, ALPHABET };
