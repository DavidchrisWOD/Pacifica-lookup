'use strict';

// Minimal JSON snapshot helper.
//
// A snapshot records today's behaviour (for example every tool's input schema) so any
// later change shows up as a reviewed diff.
//
//   Normal run:   compares against test/contract/__snapshots__/<name>.json
//   Update run:   UPDATE_SNAPSHOTS=1 npm test   (rewrites the files; review the git diff)
//
// Safety expectations (read-only annotations, dependency allowlists and similar) are
// NOT snapshots. They are constants in the tests, so a snapshot update can never
// change them.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SNAPSHOT_DIR = path.resolve(__dirname, '..', 'contract', '__snapshots__');

function matchSnapshot(name, actual, { dir = SNAPSHOT_DIR } = {}) {
  const file = path.join(dir, `${name}.json`);
  const serialised = JSON.stringify(actual, null, 2) + '\n';

  if (process.env.UPDATE_SNAPSHOTS === '1') {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, serialised);
    return;
  }

  if (!fs.existsSync(file)) {
    assert.fail(`Snapshot "${name}" is missing. Generate it with UPDATE_SNAPSHOTS=1 npm test and review the diff.`);
  }

  const expected = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual(
    actual,
    expected,
    `Snapshot "${name}" differs from the recorded behaviour. If the change is intentional, regenerate the snapshot and review the diff.`
  );
}

module.exports = { matchSnapshot };
