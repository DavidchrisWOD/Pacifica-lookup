'use strict';

// Proves the harness really isolates the server: startup docs indexing and a real tool
// call are both served by the local fake. It also proves that no API-key header is
// sent when PACIFICA_API_KEY is unset (requirement 1: public lookups need no
// credentials).

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startHarness } = require('../helpers/harness');

const PRICES_FIXTURE = { success: true, data: [{ symbol: 'BTC', mark: '100000', oracle: '100001' }], error: null, code: null };

let h;

before(async () => {
  h = await startHarness({
    routes: [{ method: 'GET', path: '/api/v1/info/prices', reply: () => ({ json: PRICES_FIXTURE }) }]
  });
});

after(async () => {
  if (h) await h.close();
});

async function waitFor(predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return predicate();
}

test('startup docs indexing is served by the fake', async () => {
  assert.ok(
    await waitFor(() => h.fake.requests.some((r) => r.method === 'GET' && r.path === '/docs/llms.txt')),
    'expected the server to request /docs/llms.txt from the fake at startup'
  );
});

test('an API tool call is served by the fake, as a GET without any API-key header', async () => {
  const res = await h.client.callTool({ name: 'pacifica_get_prices', arguments: {} });
  const req = h.fake.requests.find((r) => r.path === '/api/v1/info/prices');
  assert.ok(req, 'expected GET /api/v1/info/prices at the fake');
  assert.equal(req.method, 'GET');
  assert.equal(req.headers['pf-api-key'], undefined, 'PF-API-KEY must not be sent when PACIFICA_API_KEY is unset');
  assert.equal(req.headers.authorization, undefined);
  assert.notEqual(res.isError, true);
  assert.deepEqual(JSON.parse(res.content[0].text), PRICES_FIXTURE);
});
