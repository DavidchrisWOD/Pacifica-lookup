'use strict';

// CHARACTERIZATION SCENARIOS: paging, rate limits, upstream errors and redirects,
// as they behave TODAY.
//
// Tests marked [KNOWN-WEAK BASELINE] record current behaviour that the hardening plan
// deliberately changes later:
//   - PF-1: API key forwarded on cross-origin redirects
//   - PF-4: early date stop without verified ordering; non-numeric timestamps silently
//     included; empty-but-incomplete results without an explicit warning
// When those PRs land, these tests are updated in the same PR, so the change is
// explicit and reviewed.
//
// All data is synthetic.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { startHarness } = require('../helpers/harness');
const { startFakeUpstream } = require('../helpers/fake-upstream');
const { matchSnapshot } = require('../helpers/snapshot');
const { normalise } = require('../helpers/normalise');
const fx = require('../fixtures/pacifica/synthetic');

const SNAP_DIR = path.join(__dirname, '__snapshots__');
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const A = fx.ADDRESS;
const WINDOW = { start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-02T00:00:00Z' }; // [T0, T0 + 1 day]
const DEPOSITS = '/api/v1/account/deposit/history';
const recorded = {};

// Serves pages keyed by the `cursor` query parameter (first page: no cursor).
function pagedRoute(pathname, pages) {
  return {
    method: 'GET',
    path: pathname,
    reply: (req) => {
      const key = req.query.cursor || 'first';
      const page = pages[key];
      if (!page) return { status: 500, json: { error: `no page ${key}` } };
      return typeof page === 'function' ? page(req) : page;
    }
  };
}

// Only API traffic is recorded: the startup docs request is timing-dependent and unrelated.
const apiRequests = (fake) => fake.requests.filter((r) => r.path.startsWith('/api/v1/'));

const row = (createdAt, amount = '10') => ({ amount, transaction_id: 'synthetic', created_at: createdAt });

async function run(id, { routes, extraEnv, tool, args }) {
  const h = await startHarness({ routes, extraEnv });
  try {
    const res = await h.client.callTool({ name: tool, arguments: args });
    const text = res.content[0].text;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    recorded[id] = normalise(
      { tool, args, requests: apiRequests(h.fake).map((r) => ({ method: r.method, path: r.path, cursor: r.query.cursor || null })), isError: res.isError === true, output: parsed },
      h.fake.url
    );
    return { res, parsed, fake: h.fake };
  } finally {
    await h.close();
  }
}

test('4xx upstream error with a JSON body is returned as a normal (non-error) result', async () => {
  const { res, parsed } = await run('error-400-json', {
    routes: [{ method: 'GET', path: '/api/v1/account', reply: () => ({ status: 400, json: { success: false, data: null, error: 'Invalid address.', code: 400, error_id: 'malformed_request' } }) }],
    tool: 'pacifica_get_account',
    args: { address: A }
  });
  assert.notEqual(res.isError, true);
  assert.equal(parsed.error_id, 'malformed_request');
});

test('upstream 502 with a non-JSON body becomes an error result with a short excerpt', async () => {
  const { res, parsed } = await run('error-502-html', {
    routes: [{ method: 'GET', path: '/api/v1/account', reply: () => ({ status: 502, headers: { 'content-type': 'text/html' }, body: '<html>Bad gateway</html>' }) }],
    tool: 'pacifica_get_account',
    args: { address: A }
  });
  assert.equal(res.isError, true);
  assert.match(String(parsed), /HTTP 502 with unexpected \(non-JSON\) data/);
});

test('429 on the first request becomes the shared-budget error message', async () => {
  const { res, parsed } = await run('rate-limited-first-page', {
    routes: [{ method: 'GET', path: '/api/v1/account', reply: () => ({ status: 429, headers: { ratelimit: '"credits";r=0;t=45' }, json: { error: 'rate limited' } }) }],
    tool: 'pacifica_get_account',
    args: { address: A }
  });
  assert.equal(res.isError, true);
  assert.match(String(parsed), /Pacifica rate limit hit \(HTTP 429\)/);
  assert.match(String(parsed), /about 45s/);
});

test('429 on page 2 returns the rows found so far, marked rate_limited', async () => {
  const { parsed } = await run('rate-limited-second-page', {
    routes: [
      pagedRoute(DEPOSITS, {
        first: { json: fx.ok([row(fx.T0 + 20 * HOUR), row(fx.T0 + 10 * HOUR)], { next_cursor: 'p2', has_more: true }) },
        p2: { status: 429, headers: { ratelimit: '"credits";r=0;t=30' }, json: { error: 'rate limited' } }
      })
    ],
    tool: 'pacifica_get_deposit_history',
    args: { address: A, ...WINDOW }
  });
  assert.equal(parsed.stopped_because, 'rate_limited');
  assert.equal(parsed.data.length, 2);
});

test('low remaining credits stop multi-page fetching early', async () => {
  const { parsed } = await run('low-credits-stop', {
    routes: [
      pagedRoute(DEPOSITS, {
        first: { headers: { ratelimit: '"credits";r=150;t=30' }, json: fx.ok([row(fx.T0 + 20 * HOUR), row(fx.T0 + 10 * HOUR)], { next_cursor: 'p2', has_more: true }) }
      })
    ],
    tool: 'pacifica_get_deposit_history',
    args: { address: A, ...WINDOW }
  });
  assert.equal(parsed.stopped_because, 'low_rate_limit_credits');
  assert.deepEqual(parsed.rate_limit, { remaining_credits: 15, resets_in_seconds: 30 });
});

test('[KNOWN-WEAK BASELINE, changes in PF-4] window beyond max_pages returns empty data without an explicit warning', async () => {
  const newer = (d) => fx.ok([row(fx.T0 + d * DAY), row(fx.T0 + (d - 1) * DAY + HOUR)], { next_cursor: `c${d}`, has_more: true });
  const { parsed } = await run('empty-but-incomplete', {
    routes: [pagedRoute(DEPOSITS, { first: { json: newer(30) }, c30: { json: newer(20) }, c20: { json: newer(10) } })],
    tool: 'pacifica_get_deposit_history',
    args: { address: A, ...WINDOW }
  });
  assert.deepEqual(parsed.data, []);
  assert.equal(parsed.stopped_because, 'max_pages_reached');
  assert.equal(parsed.has_more, true);
  assert.equal(parsed.warning, undefined, 'today there is no explicit "incomplete" warning (PF-4 adds one)');
});

test('[KNOWN-WEAK BASELINE, changes in PF-4] an unordered page triggers an early date stop and misses later in-window rows', async () => {
  const { parsed, fake } = await run('early-stop-unordered', {
    routes: [
      pagedRoute(DEPOSITS, {
        // first > last looks "descending", and min < start triggers the date stop, but the
        // page is not actually ordered, and page 2 still holds an in-window row.
        first: { json: fx.ok([row(fx.T0 + 5 * HOUR), row(fx.T0 - HOUR), row(fx.T0 + 3 * HOUR)], { next_cursor: 'p2', has_more: true }) },
        p2: { json: fx.ok([row(fx.T0 + 2 * HOUR, '99')], { next_cursor: null, has_more: false }) }
      })
    ],
    tool: 'pacifica_get_deposit_history',
    args: { address: A, ...WINDOW }
  });
  assert.equal(parsed.stopped_because, 'reached_start_time');
  assert.equal(apiRequests(fake).length, 1, 'page 2 is never fetched today');
  assert.ok(!parsed.data.some((r) => r.amount === '99'), 'the in-window row on page 2 is missed today');
  assert.equal(parsed.has_more, undefined);
});

test('[KNOWN-WEAK BASELINE, changes in PF-4] rows with a non-numeric timestamp are included without filtering', async () => {
  const { parsed } = await run('non-numeric-timestamps', {
    routes: [pagedRoute(DEPOSITS, { first: { json: fx.ok([row(fx.T0 + HOUR), row('2026-11-01T00:00:00Z', '77'), row(null, '78')], { next_cursor: null, has_more: false }) } })],
    tool: 'pacifica_get_deposit_history',
    args: { address: A, ...WINDOW }
  });
  assert.equal(parsed.stopped_because, 'end_of_data');
  assert.ok(parsed.data.some((r) => r.amount === '77'), 'a row dated outside the window (as a string) is included today');
  assert.ok(parsed.data.some((r) => r.amount === '78'), 'a row with no timestamp is included today');
});

test('[KNOWN-WEAK BASELINE, changes in PF-1] the API key follows a redirect to a different origin', async () => {
  const other = await startFakeUpstream({ routes: [{ method: 'GET', path: '/elsewhere/prices', reply: () => ({ json: fx.ok([]) }) }] });
  try {
    await run('redirect-cross-origin', {
      routes: [{ method: 'GET', path: '/api/v1/info/prices', reply: () => ({ status: 302, headers: { location: `${other.url}/elsewhere/prices` } }) }],
      extraEnv: { PACIFICA_API_KEY: 'test-key-not-a-real-credential' },
      tool: 'pacifica_get_prices',
      args: {}
    });
    assert.equal(other.requests.length, 1, 'the redirect was followed to the other origin');
    assert.equal(other.requests[0].headers['pf-api-key'], 'test-key-not-a-real-credential', 'today the key is forwarded (PF-1 stops this)');
  } finally {
    await other.close();
  }
});

test('the API key is sent to the configured API origin when set', async () => {
  const h = await startHarness({
    routes: [{ method: 'GET', path: '/api/v1/info/prices', reply: () => ({ json: fx.ok([]) }) }],
    extraEnv: { PACIFICA_API_KEY: 'test-key-not-a-real-credential' }
  });
  try {
    await h.client.callTool({ name: 'pacifica_get_prices', arguments: {} });
    const apiReqs = h.fake.requests.filter((r) => r.path.startsWith('/api/v1/'));
    const otherReqs = h.fake.requests.filter((r) => !r.path.startsWith('/api/v1/'));
    assert.ok(apiReqs.length > 0 && apiReqs.every((r) => r.headers['pf-api-key'] === 'test-key-not-a-real-credential'));
    assert.ok(otherReqs.every((r) => r.headers['pf-api-key'] === undefined), 'docs and status requests never carry the key');
  } finally {
    await h.close();
  }
});

test('recorded scenario behaviour matches the snapshot', () => {
  matchSnapshot('pacifica-scenarios', recorded, { dir: SNAP_DIR });
});
