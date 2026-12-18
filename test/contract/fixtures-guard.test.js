'use strict';

// Fixture guard (Revision 4, section 4.4).
//
// Scans everything committed under test/fixtures and test/characterization/__snapshots__
// and fails on anything that looks like real identifying data or a secret:
//   - base58 strings of 32 to 88 characters that are not synthetic placeholders
//   - 0x addresses (40 hex) or hashes (64 hex) that are not placeholders or published
//     public constants
//   - a 12-or-more-word run of BIP-39 words (a recovery phrase)
//   - a JSON array of 64 integers 0 to 255 (the Solana secret-key format)
//   - PEM blocks
//   - key, secret or mnemonic fields carrying a value
// It also checks that every Solana-style placeholder decodes to exactly 32 or 64 bytes.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/start-server');
const ph = require('../helpers/placeholders');
const base58 = require('../helpers/base58');

const SCAN_DIRS = ['test/fixtures', 'test/characterization/__snapshots__'];
const SKIP_FILES = new Set(['test/fixtures/bip39-english.txt']); // the detector's own word list

// Published, public constants (not personal data), lower-cased.
const PUBLIC_CONSTANTS = new Set([
  '0xa549288dd12deda8c209e1bae3752edb6ac900b4', // Pacifica bridge, Arbitrum One
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831', // USDC, Arbitrum One
  '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8', // USDC.e, Arbitrum One
  '0xf1ebae01a80cde42a9a13b3c14abc9bc30ce7a7b', // Pacifica bridge, Arbitrum Sepolia
  '0x0b7557838ace0c0f2a9bce24b005248c1f3505eb', // test token, Arbitrum Sepolia
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // ERC-20 Transfer event topic
]);

const REGISTRY = ph.registry(64);
const BIP39 = new Set(fs.readFileSync(path.join(ROOT, 'test/fixtures/bip39-english.txt'), 'utf8').split('\n').filter(Boolean));

function listFiles(dir) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(rel));
    else if (!SKIP_FILES.has(rel)) out.push(rel);
  }
  return out;
}

const files = SCAN_DIRS.flatMap(listFiles).map((rel) => ({ rel, text: fs.readFileSync(path.join(ROOT, rel), 'utf8') }));

test('the guard scans at least one fixture file', () => {
  assert.ok(files.length > 0);
});

test('base58 identifiers in fixtures are synthetic placeholders only', () => {
  const bad = [];
  for (const { rel, text } of files) {
    for (const m of text.matchAll(/(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{32,88}(?![A-Za-z0-9])/g)) {
      if (!REGISTRY.has(m[0])) bad.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, [], `Non-placeholder base58 values found:\n${bad.join('\n')}`);
});

test('0x addresses and hashes in fixtures are placeholders or public constants only', () => {
  const bad = [];
  for (const { rel, text } of files) {
    for (const m of text.matchAll(/(?<![0-9A-Za-z])0[xX][0-9a-fA-F]+(?![0-9A-Za-z])/g)) {
      const v = m[0].toLowerCase();
      const hexLen = v.length - 2;
      if (hexLen !== 40 && hexLen !== 64) continue; // calldata, amounts, small numbers
      if (!REGISTRY.has(v) && !PUBLIC_CONSTANTS.has(v)) bad.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, [], `Non-placeholder 0x values found:\n${bad.join('\n')}`);
});

test('placeholders decode to the correct sizes', () => {
  for (let n = 1; n <= 64; n++) {
    assert.equal(base58.decode(ph.solanaPubkey(n)).length, 32);
    assert.equal(base58.decode(ph.solanaSignature(n)).length, 64);
    assert.match(ph.evmAddress(n), /^0x[0-9a-f]{40}$/);
    assert.match(ph.evmTxHash(n), /^0x[0-9a-f]{64}$/);
    assert.match(ph.uuid(n), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test('no recovery phrase (12 or more consecutive BIP-39 words) appears in fixtures', () => {
  const bad = [];
  for (const { rel, text } of files) {
    let run = [];
    for (const tok of text.split(/[^A-Za-z]+/)) {
      if (tok && BIP39.has(tok)) {
        run.push(tok);
        if (run.length >= 12) {
          bad.push(`${rel}: "${run.slice(0, 3).join(' ')} ..."`);
          run = [];
        }
      } else run = [];
    }
  }
  assert.deepEqual(bad, [], `Possible recovery phrases:\n${bad.join('\n')}`);
});

test('no secret-key byte arrays, PEM blocks or populated secret fields appear in fixtures', () => {
  const bad = [];
  const byteArray = /\[\s*(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*){63}(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*\]/;
  const secretField = /["']?(private_?key|secret_?key|secret|mnemonic|seed_?phrase|api_?key|pf-api-key)["']?\s*[:=]\s*["'][^"']{8,}["']/i;
  for (const { rel, text } of files) {
    if (byteArray.test(text)) bad.push(`${rel}: 64-byte integer array`);
    if (text.includes('-----BEGIN')) bad.push(`${rel}: PEM block`);
    const m = secretField.exec(text);
    if (m) bad.push(`${rel}: populated "${m[1]}" field`);
  }
  assert.deepEqual(bad, [], `Possible secrets:\n${bad.join('\n')}`);
});
