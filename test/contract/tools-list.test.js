'use strict';

// Contract: the exact set of registered tools and each tool's input schema.
//
// Adding, removing or renaming a tool, or changing what arguments a tool accepts,
// makes this test fail until the snapshot is regenerated, so every such change is a
// visible, reviewed diff (requirement 5: preserve existing tools and structures).

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startHarness } = require('../helpers/harness');
const { listAllTools } = require('../helpers/mcp-client');
const { matchSnapshot } = require('../helpers/snapshot');

// Different MCP SDK / zod versions serialise "number or string" arguments differently:
//   older (SDK 1.30.0, zod 4.4.3):  { "anyOf": [{ "type": "number" }, { "type": "string" }] }
//   newer (SDK 1.32.x, zod 4.6.x):  { "type": ["number", "string"] }
// Both accept exactly the same arguments. Schemas are canonicalised to one form so the
// snapshot tracks what a tool accepts, not which library version serialised it. Any
// real change (a new, removed or retyped argument) still fails the test.
function canonicalSchema(node) {
  if (Array.isArray(node)) return node.map(canonicalSchema);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = canonicalSchema(v);
  const simpleTypes = (arr) =>
    Array.isArray(arr) &&
    arr.length > 0 &&
    arr.every((s) => s && typeof s === 'object' && Object.keys(s).length === 1 && typeof s.type === 'string');
  if (out.type === undefined && simpleTypes(out.anyOf)) {
    out.type = out.anyOf.map((s) => s.type);
    delete out.anyOf;
  }
  if (Array.isArray(out.type)) out.type = [...out.type].sort();
  return out;
}

let h;
let tools;

before(async () => {
  h = await startHarness();
  tools = await listAllTools(h.client);
});

after(async () => {
  if (h) await h.close();
});

test('tool names match the recorded set', () => {
  const names = tools.map((t) => t.name).sort();
  assert.equal(new Set(names).size, names.length, 'tool names must be unique');
  matchSnapshot('tool-names', names);
});

test('every tool input schema matches the recorded schema', () => {
  const schemas = {};
  for (const t of [...tools].sort((a, b) => a.name.localeCompare(b.name))) {
    schemas[t.name] = canonicalSchema(t.inputSchema);
  }
  matchSnapshot('input-schemas', schemas);
});
