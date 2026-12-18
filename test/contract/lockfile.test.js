'use strict';

// Contract: reproducible, reviewed dependency installs.
//
// - Direct dependencies are pinned to exact versions (no ^ or ~ ranges).
// - package-lock.json exists, uses lockfile format v3, and agrees with package.json.
// - Every locked package comes from the public npm registry and carries a sha512
//   integrity hash, so `npm ci` (CI) and `npm install` (Render) install exactly
//   the reviewed versions.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/start-server');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lockPath = path.join(ROOT, 'package-lock.json');

test('direct dependencies are pinned to exact versions', () => {
  const loose = Object.entries(pkg.dependencies || {}).filter(([, v]) => !/^\d+\.\d+\.\d+$/.test(v));
  assert.deepEqual(loose, [], `Not exact: ${JSON.stringify(loose)}`);
});

test('package-lock.json exists, is format v3 and matches package.json', () => {
  assert.ok(fs.existsSync(lockPath), 'package-lock.json must be committed');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(lock.lockfileVersion, 3);
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies, 'lockfile root dependencies must equal package.json');
  for (const [name, version] of Object.entries(pkg.dependencies)) {
    assert.equal(lock.packages[`node_modules/${name}`].version, version, `${name} locked at a different version`);
  }
});

test('every locked package comes from the npm registry with a sha512 integrity hash', () => {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const bad = [];
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (!key) continue;
    if (!String(entry.resolved || '').startsWith('https://registry.npmjs.org/')) bad.push(`${key}: resolved=${entry.resolved}`);
    if (!String(entry.integrity || '').startsWith('sha512-')) bad.push(`${key}: integrity=${entry.integrity}`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});
