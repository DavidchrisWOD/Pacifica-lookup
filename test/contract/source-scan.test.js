'use strict';

// SUPPLEMENTARY source scan.
//
// This flags code patterns that would need human review: signing primitives, exchange
// write endpoints, TLS-verification bypasses, and non-GET HTTP requests outside the
// one approved function.
//
// It is NOT proof of read-only behaviour (code can be written in ways a text scan does
// not see). Runtime enforcement arrives with the outbound allowlist in Phase 1.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/start-server');
const config = require('../helpers/repo-config');

const SIGNING_TOKENS = [
  'eth_sendRawTransaction',
  'eth_sendTransaction',
  'eth_sign',
  'personal_sign',
  'signTypedData',
  'signTransaction',
  'signMessage',
  'Keypair.fromSecretKey',
  'secretKey',
  'privateKey',
  'mnemonic',
  'createSign',
  'crypto.sign',
  'nacl.sign'
];

const TLS_BYPASS_TOKENS = ['rejectUnauthorized', 'NODE_TLS_REJECT_UNAUTHORIZED', 'checkServerIdentity'];

const sources = config.sourceFiles.map((file) => ({ file, src: fs.readFileSync(path.join(ROOT, file), 'utf8') }));

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('no signing primitives appear in the server code', () => {
  const hits = [];
  for (const { file, src } of sources) {
    for (const t of [...SIGNING_TOKENS, ...config.forbiddenTokens]) if (src.includes(t)) hits.push(`${file}: ${t}`);
  }
  assert.deepEqual(hits, [], `Review required:\n${hits.join('\n')}`);
});

test('no exchange write endpoints appear in the server code', () => {
  const hits = [];
  for (const { file, src } of sources) {
    for (const ep of config.forbiddenEndpoints) {
      const re = new RegExp(`['"\`]${escapeRegex(ep)}['"\`?]`);
      if (re.test(src)) hits.push(`${file}: ${ep}`);
    }
  }
  assert.deepEqual(hits, [], `Review required:\n${hits.join('\n')}`);
});

test('TLS certificate verification is never disabled', () => {
  const hits = [];
  for (const { file, src } of sources) for (const t of TLS_BYPASS_TOKENS) if (src.includes(t)) hits.push(`${file}: ${t}`);
  assert.deepEqual(hits, [], `Review required:\n${hits.join('\n')}`);
});

// Returns [start, end) of a top-level function declaration, or null.
function functionRange(src, name) {
  const start = src.search(new RegExp(`\\n(async\\s+)?function\\s+${escapeRegex(name)}\\s*\\(`));
  if (start === -1) return null;
  const rest = src.slice(start + 1);
  const next = rest.search(/\n(async\s+)?function\s+\w+\s*\(/);
  return [start, next === -1 ? src.length : start + 1 + next];
}

test('non-GET HTTP requests appear only in the approved function', () => {
  const hits = [];
  for (const { file, src } of sources) {
    const range = config.nonGetAllowedInFunction ? functionRange(src, config.nonGetAllowedInFunction) : null;
    const inRange = (i) => range && i >= range[0] && i < range[1];
    for (const m of src.matchAll(/\bmethod\s*:\s*['"`]([A-Za-z]+)['"`]/g)) {
      if (m[1].toUpperCase() === 'GET') continue;
      if (!inRange(m.index)) hits.push(`${file}: method ${m[1]} at offset ${m.index}`);
    }
    for (const m of src.matchAll(/\.request\s*\(/g)) {
      if (!inRange(m.index)) hits.push(`${file}: .request( at offset ${m.index}`);
    }
  }
  assert.deepEqual(hits, [], `Review required:\n${hits.join('\n')}`);
});
