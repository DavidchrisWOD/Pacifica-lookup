'use strict';

// Deterministic, format-valid synthetic identifiers for fixtures (Revision 4, section 4.1).
//
// Each value is derived from a fixed label and a sequence number, never from real data,
// so it cannot be reversed to, or matched against, any real wallet or transaction.
//
//   solanaPubkey(n)    base58, decodes to exactly 32 bytes
//   solanaSignature(n) base58, decodes to exactly 64 bytes
//   evmAddress(n)      0x + 40 lowercase hex (20 bytes)
//   evmTxHash(n)       0x + 64 lowercase hex (32 bytes)
//   uuid(n)            RFC 4122 version-4 format
//
// Generated public keys are format-valid but are not guaranteed to be ed25519 curve
// points. Real Solana addresses include off-curve program-derived addresses, and no
// server code path checks curve membership.

const crypto = require('node:crypto');
const base58 = require('./base58');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest();
const sha512 = (s) => crypto.createHash('sha512').update(s).digest();

const solanaPubkey = (n) => base58.encode(sha256(`pacifica-fixture-pubkey:${n}`));
const solanaSignature = (n) => base58.encode(sha512(`pacifica-fixture-signature:${n}`));
const evmAddress = (n) => '0x' + sha256(`pacifica-fixture-evm:${n}`).subarray(12).toString('hex');
const evmTxHash = (n) => '0x' + sha256(`pacifica-fixture-evmtx:${n}`).toString('hex');

function uuid(n) {
  const b = Buffer.from(sha256(`pacifica-fixture-uuid:${n}`).subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Every placeholder value the fixtures are allowed to contain (used by the fixture guard).
function registry(count = 64) {
  const out = new Set();
  for (let n = 1; n <= count; n++) {
    for (const f of [solanaPubkey, solanaSignature, evmAddress, evmTxHash, uuid]) out.add(f(n));
  }
  return out;
}

module.exports = { solanaPubkey, solanaSignature, evmAddress, evmTxHash, uuid, registry };
