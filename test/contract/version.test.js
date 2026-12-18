'use strict';
// PF-0e / BP-0e: version reporting.
// - GET /version exposes exactly {service, commit, started_at}.
// - The private startup log records node and the dependency versions actually loaded.
// - No environment value other than a validated commit SHA is ever exposed.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startHarness } = require('../helpers/harness');
const { ROOT } = require('../helpers/start-server');
const config = require('../helpers/repo-config');

const SERVICE = config.name.toLowerCase().replace(/\s+/g, '-');
const SHA = '0123456789abcdef0123456789abcdef01234567';
const CANARIES = {
  API_KEY: 'canary-api-key-7f3a91',
  PACIFICA_API_KEY: 'canary-pacifica-key-52c0de',
  BACKPACK_API_KEY: 'canary-backpack-key-9be114',
  SECRET_TOKEN: 'canary-secret-token-e8d2a6',
  DATABASE_URL: 'postgres://canary-user:canary-pass-4471@db.invalid/x'
};
const canaryValues = Object.values(CANARIES).flatMap((v) => [v, ...v.split(/[:@/]/).filter((p) => p.startsWith('canary'))]);

function installedVersion(name) {
  // Walk up from the file the package resolves to, as the server does, but from the test side.
  const entry = name === '@modelcontextprotocol/sdk' ? '@modelcontextprotocol/sdk/server/mcp.js' : name;
  let dir = path.dirname(require.resolve(entry, { paths: [ROOT] }));
  for (;;) {
    const file = path.join(dir, 'package.json');
    if (fs.existsSync(file)) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg.name === name) return pkg.version;
    }
    dir = path.dirname(dir);
  }
}

async function get(url) {
  const res = await fetch(url);
  return { status: res.status, headers: res.headers, text: await res.text() };
}

async function withServer(extraEnv, fn) {
  const h = await startHarness({ extraEnv });
  try {
    await fn(h);
  } finally {
    await h.close();
  }
}

test('GET /version returns exactly service, commit and started_at', async () => {
  await withServer({ RENDER_GIT_COMMIT: SHA }, async ({ server }) => {
    const before = Date.now();
    const r = await get(`${server.url}/version`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const body = JSON.parse(r.text);
    assert.deepEqual(Object.keys(body).sort(), ['commit', 'service', 'started_at']);
    assert.equal(body.service, SERVICE);
    assert.equal(body.commit, SHA);
    assert.match(body.started_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Date.parse(body.started_at) <= before);
  });
});

test('a missing or malformed RENDER_GIT_COMMIT is reported as "unknown"', async () => {
  for (const value of [undefined, 'not-a-sha', 'abc123', `${SHA}0`, 'abcdef1; echo hi', '<script>']) {
    const env = value === undefined ? {} : { RENDER_GIT_COMMIT: value };
    await withServer(env, async ({ server }) => {
      const body = JSON.parse((await get(`${server.url}/version`)).text);
      assert.equal(body.commit, 'unknown', `value ${JSON.stringify(value)}`);
      assert.match(server.output(), /\[startup\] [^\n]*commit=unknown /);
    });
  }
});

test('a short SHA is accepted and normalised to lower case', async () => {
  await withServer({ RENDER_GIT_COMMIT: 'ABCDEF1' }, async ({ server }) => {
    assert.equal(JSON.parse((await get(`${server.url}/version`)).text).commit, 'abcdef1');
  });
});

test('the startup log records node and the dependency versions actually loaded', async () => {
  await withServer({ RENDER_GIT_COMMIT: SHA }, async ({ server }) => {
    const lines = server.output().split('\n').filter((l) => l.startsWith('[startup] '));
    assert.equal(lines.length, 1, server.output());
    const expected =
      `[startup] service=${SERVICE} commit=${SHA} node=${process.version} ` +
      `sdk=${installedVersion('@modelcontextprotocol/sdk')} express=${installedVersion('express')} zod=${installedVersion('zod')}`;
    assert.equal(lines[0], expected);
    assert.doesNotMatch(lines[0], /unknown/);
  });
});

test('public routes expose no runtime or dependency versions', async () => {
  await withServer({ RENDER_GIT_COMMIT: SHA }, async ({ server }) => {
    for (const route of ['/version', '/']) {
      const { text } = await get(`${server.url}${route}`);
      for (const v of [process.version, installedVersion('@modelcontextprotocol/sdk'), installedVersion('express'), installedVersion('zod')]) {
        assert.ok(!text.includes(v), `${route} exposes ${v}`);
      }
      assert.doesNotMatch(text, /\b(node|sdk|express|zod)\b\s*[=:]/i, `${route} names a runtime or dependency version`);
    }
  });
});

test('no environment value (API keys, secrets, credentials) is exposed by public routes or the startup log', async () => {
  await withServer({ RENDER_GIT_COMMIT: SHA, ...CANARIES }, async ({ server }) => {
    const exposed = [];
    for (const route of ['/version', '/']) {
      const { text } = await get(`${server.url}${route}`);
      for (const c of canaryValues) if (text.includes(c)) exposed.push(`${route}: ${c}`);
    }
    const startup = server.output().split('\n').filter((l) => l.startsWith('[startup] ')).join('\n');
    for (const c of canaryValues) if (startup.includes(c)) exposed.push(`startup log: ${c}`);
    assert.deepEqual(exposed, []);
  });
});

test('GET / answers with a plain-text banner pointing at /mcp', async () => {
  await withServer({}, async ({ server }) => {
    const r = await get(`${server.url}/`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/html/);
    assert.match(r.text, /^[A-Za-z]+ Lookup MCP server is running\. Point your MCP client at \/mcp$/);
  });
});
