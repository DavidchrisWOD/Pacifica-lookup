'use strict';

// Contract: dependencies stay within an approved set, and no wallet or chain-signing
// library is ever installed (requirement 3).
//
// Note: `jose` (JWT) and `express-rate-limit` are transitive dependencies of the MCP
// SDK. They are not wallet signers and are allowed in the tree, but the server's own
// code may not require them (see the last test).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/start-server');
const config = require('../helpers/repo-config');

const APPROVED_DIRECT_DEPENDENCIES = ['@modelcontextprotocol/sdk', 'express', 'zod'];

// Libraries able to hold keys or sign blockchain transactions or messages.
const DENIED_PACKAGES = [
  '@solana/web3.js',
  '@solana/kit',
  '@solana/keys',
  '@solana/signers',
  'ethers',
  'viem',
  'web3',
  'web3-eth-accounts',
  'tweetnacl',
  '@noble/ed25519',
  '@noble/secp256k1',
  '@noble/curves',
  'bip39',
  '@scure/bip39',
  '@scure/bip32',
  'ed25519-hd-key',
  'hdkey',
  'secp256k1',
  'elliptic',
  'bs58',
  '@ethereumjs/tx',
  'ethereumjs-wallet'
];

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('direct runtime dependencies are exactly the approved set', () => {
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), [...APPROVED_DIRECT_DEPENDENCIES].sort());
});

test('no wallet or signing library is declared as a dependency of any kind', () => {
  const declared = [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {})
  ];
  const hits = declared.filter((d) => DENIED_PACKAGES.includes(d));
  assert.deepEqual(hits, [], `Denied packages declared: ${hits.join(', ')}`);
});

test('the installed dependency tree contains no wallet or signing library', () => {
  const candidates = [path.join(ROOT, 'package-lock.json'), path.join(ROOT, 'node_modules', '.package-lock.json')];
  const lockPath = candidates.find((p) => fs.existsSync(p));
  assert.ok(lockPath, 'No lockfile found (package-lock.json or node_modules/.package-lock.json). Run npm install first.');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const installed = Object.keys(lock.packages || {})
    .filter((k) => k.includes('node_modules/'))
    .map((k) => k.slice(k.lastIndexOf('node_modules/') + 'node_modules/'.length));
  const hits = [...new Set(installed.filter((n) => DENIED_PACKAGES.includes(n)))];
  assert.deepEqual(hits, [], `Denied packages present in the dependency tree: ${hits.join(', ')}`);
});

test("the server's own code requires only approved modules", () => {
  const patterns = [/require\(\s*['"]([^'"]+)['"]\s*\)/g, /\bfrom\s+['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g];
  const unexpected = [];
  for (const file of config.sourceFiles) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const re of patterns) {
      for (const m of src.matchAll(re)) {
        const mod = m[1];
        const ok =
          mod.startsWith('.') ||
          config.allowedRequires.includes(mod) ||
          config.allowedRequirePrefixes.some((p) => mod.startsWith(p));
        if (!ok) unexpected.push(`${file}: ${mod}`);
      }
    }
  }
  assert.deepEqual(unexpected, [], `Unapproved modules required:\n${unexpected.join('\n')}`);
});
