'use strict';

// Contract: every registered tool carries the exact read-only MCP annotations
// (requirement 4).
//
// The expected value is a constant in this file, not a snapshot, so a snapshot update
// can never relax it.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startHarness } = require('../helpers/harness');
const { listAllTools } = require('../helpers/mcp-client');
const { ROOT } = require('../helpers/start-server');
const config = require('../helpers/repo-config');

const EXPECTED_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
});

let h;
let tools;

before(async () => {
  h = await startHarness();
  tools = await listAllTools(h.client);
});

after(async () => {
  if (h) await h.close();
});

test('the server registers at least one tool', () => {
  assert.ok(tools.length > 0, 'tools/list returned no tools');
});

test('every tool has exactly the read-only annotations', () => {
  const offenders = tools
    .filter((t) => {
      try {
        assert.deepStrictEqual(t.annotations, EXPECTED_ANNOTATIONS);
        return false;
      } catch {
        return true;
      }
    })
    .map((t) => `${t.name}: ${JSON.stringify(t.annotations)}`);
  assert.deepEqual(offenders, [], `Tools without the exact read-only annotations:\n${offenders.join('\n')}`);
});

test('no tool is registered through server.tool(), which bypasses the annotation wrapper', () => {
  for (const file of config.sourceFiles) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/\bserver\.tool\s*\(/.test(src), `${file} calls server.tool(); use server.registerTool() so annotations apply`);
  }
});
