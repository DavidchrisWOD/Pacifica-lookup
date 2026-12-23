'use strict';

// CHARACTERIZATION: records what every tool does TODAY, given synthetic upstream data.
// It records which requests go upstream and what text the tool returns.
//
// It does not judge whether today's behaviour is right. It makes any future change
// visible as a snapshot diff (requirement 5: preserve existing behaviour).
// Fixtures are synthetic only (no wallet data); see test/fixtures/pacifica/synthetic.js.
//
// The last test checks every upstream request seen during the run against the
// test-side egress allowlist (requirement 3).

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { startHarness } = require('../helpers/harness');
const { listAllTools } = require('../helpers/mcp-client');
const { matchSnapshot } = require('../helpers/snapshot');
const { normalise } = require('../helpers/normalise');
const { checkRequest } = require('../helpers/egress-allowlist');
const { allRoutes } = require('../fixtures/pacifica/routes');
const fx = require('../fixtures/pacifica/synthetic');
const ph = require('../helpers/placeholders');

const SNAP_DIR = path.join(__dirname, '__snapshots__');
const A = fx.ADDRESS;
const WINDOW = { start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-02T00:00:00Z' };

// [case id, tool, arguments]
const CASES = [
  // Market data
  ['prices', 'pacifica_get_prices', {}],
  ['orderbook', 'pacifica_get_orderbook', { symbol: 'BTC' }],
  ['orderbook-agg', 'pacifica_get_orderbook', { symbol: 'BTC', agg_level: 2 }],
  ['recent-trades', 'pacifica_get_recent_trades', { symbol: 'BTC' }],
  ['klines', 'pacifica_get_klines', { symbol: 'BTC', interval: '1m', start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-01T01:00:00Z' }],
  ['klines-ms-start', 'pacifica_get_klines', { symbol: 'BTC', interval: '1h', start_time: fx.T0, end_time: fx.T0 + 3600000 }],
  ['mark-klines', 'pacifica_get_mark_price_klines', { symbol: 'BTC', interval: '1m', start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-01T01:00:00Z', limit: 10 }],
  ['market-info', 'pacifica_get_market_info', {}],
  ['funding-rate-history', 'pacifica_get_funding_rate_history', { symbol: 'BTC', limit: 10 }],
  ['aggregated-funding', 'pacifica_get_aggregated_funding_rates', {}],
  ['fees', 'pacifica_get_fees', {}],
  ['loan-pool', 'pacifica_get_loan_pool', {}],
  ['vaults', 'pacifica_get_vaults', {}],
  ['vaults-with-address', 'pacifica_get_vaults', { address: A }],
  ['spot-assets', 'pacifica_get_spot_assets', {}],
  ['spot-assets-filters', 'pacifica_get_spot_assets', { include_inactive: true, collateral_enabled_only: true }],
  ['bridge-info', 'pacifica_get_bridge_info', {}],
  ['bridge-info-symbol', 'pacifica_get_bridge_info', { symbol: 'SOL' }],

  // Status, docs, time
  ['status-current', 'pacifica_get_status', {}],
  ['status-incidents', 'pacifica_get_status', { section: 'incidents' }],
  ['status-maintenance-unavailable', 'pacifica_get_status', { section: 'maintenance' }],
  ['docs-search', 'pacifica_search_docs', { query: 'liquidation price maintenance margin' }],
  ['docs-search-stopwords-only', 'pacifica_search_docs', { query: 'the and of' }],
  ['docs-read-path', 'pacifica_read_doc', { path_or_url: '/trading/liquidations' }],
  ['docs-read-url', 'pacifica_read_doc', { path_or_url: 'https://docs.pacifica.fi/trading/funding-rates' }],
  ['docs-read-foreign-host', 'pacifica_read_doc', { path_or_url: 'https://example.com/trading/liquidations' }],
  ['docs-read-unknown', 'pacifica_read_doc', { path_or_url: '/no/such/page' }],
  ['convert-time', 'pacifica_convert_time', { values: [fx.T0, fx.T0 / 1000, '2026-12-01T12:30:00Z'] }],
  ['convert-time-invalid', 'pacifica_convert_time', { values: ['not a time'] }],

  // Public account lookups by address (synthetic address)
  ['account', 'pacifica_get_account', { address: A }],
  ['account-full', 'pacifica_get_account', { address: A, full: true }],
  ['account-evm-mixed-case', 'pacifica_get_account', { address: fx.EVM_ACCOUNT.toUpperCase().replace('0X', '0x') }],
  ['account-evm-malformed', 'pacifica_get_account', { address: '0x1234' }],
  ['positions', 'pacifica_get_positions', { address: A }],
  ['liquidation-prices', 'pacifica_get_position_liquidation_prices', { address: A, symbol: 'BTC', limit: 5 }],
  ['account-settings', 'pacifica_get_account_settings', { address: A }],
  ['account-loan', 'pacifica_get_account_loan', { address: A }],
  ['equity-history', 'pacifica_get_equity_history', { address: A, time_range: '7d' }],
  ['balance-history', 'pacifica_get_balance_history', { address: A }],
  ['balance-history-full-window', 'pacifica_get_balance_history', { address: A, include_trades: true, limit: 20, ...WINDOW }],
  ['trade-history', 'pacifica_get_trade_history', { address: A, symbol: 'BTC', limit: 50, ...WINDOW }],
  ['funding-history', 'pacifica_get_account_funding_history', { address: A }],
  ['deposit-history', 'pacifica_get_deposit_history', { address: A }],
  ['withdrawal-history', 'pacifica_get_withdrawal_history', { address: A }],
  ['pending-withdrawals', 'pacifica_get_pending_withdrawals', { address: A }],
  ['payout-history', 'pacifica_get_payout_history', { address: A }],
  ['open-orders', 'pacifica_get_open_orders', { address: A }],
  ['order-history', 'pacifica_get_order_history', { address: A }],
  ['order-by-id-number', 'pacifica_get_order_history_by_id', { order_id: 123456 }],
  ['order-by-id-string', 'pacifica_get_order_history_by_id', { order_id: '123456' }],
  ['order-records', 'pacifica_get_order_history_records', { address: A }],
  ['twap-open', 'pacifica_get_twap_orders', { view: 'open', address: A }],
  ['twap-history', 'pacifica_get_twap_orders', { view: 'history', address: A }],
  ['twap-by-id', 'pacifica_get_twap_orders', { view: 'by_id', order_id: 77 }],
  ['twap-by-id-missing-id', 'pacifica_get_twap_orders', { view: 'by_id' }],
  ['twap-records-open', 'pacifica_get_twap_orders', { view: 'records_open', address: A }],
  ['twap-records-history', 'pacifica_get_twap_orders', { view: 'records_history', address: A }],
  ['twap-records-limit-too-high', 'pacifica_get_twap_orders', { view: 'records_open', address: A, limit: 501 }],
  ['twap-missing-address', 'pacifica_get_twap_orders', { view: 'open' }],
  ['strategies-open', 'pacifica_get_order_strategies', { view: 'open', address: A }],
  ['strategies-history-typed', 'pacifica_get_order_strategies', { view: 'history', address: A, type: 'oco', limit: 10, offset: 0 }],
  ['strategy-by-id', 'pacifica_get_order_strategies', { view: 'by_id', address: A, strategy_id: ph.uuid(1) }],
  ['strategy-timeline', 'pacifica_get_order_strategies', { view: 'timeline', address: A, strategy_id: ph.uuid(1) }],
  ['strategy-invalid-uuid', 'pacifica_get_order_strategies', { view: 'by_id', address: A, strategy_id: 'not-a-uuid' }],
  ['strategy-missing-id', 'pacifica_get_order_strategies', { view: 'timeline', address: A }],
  ['spot-balance-history', 'pacifica_get_spot_balance_history', { address: A, symbol: 'SOL' }],
  ['spot-deposit-history', 'pacifica_get_spot_deposit_history', { address: A }],
  ['spot-withdraw-history', 'pacifica_get_spot_withdraw_history', { address: A }],
  ['spot-withdraw-pending', 'pacifica_get_spot_withdraw_pending', { address: A }],

  // Arbitrum (synthetic JSON-RPC)
  ['arb-tx-not-found', 'pacifica_check_arbitrum_tx', { tx_hash: fx.TX.notFound }],
  ['arb-tx-pending', 'pacifica_check_arbitrum_tx', { tx_hash: fx.TX.pending }],
  ['arb-tx-reverted', 'pacifica_check_arbitrum_tx', { tx_hash: fx.TX.reverted }],
  ['arb-tx-direct-transfer', 'pacifica_check_arbitrum_tx', { tx_hash: fx.TX.directTransfer, expected_account: fx.EVM_ACCOUNT }],
  ['arb-tx-wrong-chain-id', 'pacifica_check_arbitrum_tx', { tx_hash: fx.TX.notFound, network: 'testnet' }],
  ['arb-wallet-balances', 'pacifica_get_arbitrum_wallet_balances', { address: fx.EVM_SENDER }]
];

let h;
let tools;
const results = {};

before(async () => {
  h = await startHarness({ routes: allRoutes() });
  tools = await listAllTools(h.client);
});

after(async () => {
  if (h) await h.close();
});

// Request fields that matter for behaviour. Volatile headers (host, user-agent,
// connection) are left out; the API-key header is recorded as present or absent.
function describeRequest(r) {
  const out = { method: r.method, path: r.path };
  if (Object.keys(r.query).length) out.query = r.query;
  if (r.headers['pf-api-key'] !== undefined) out.pf_api_key = 'present';
  if (r.method === 'POST') {
    try {
      const m = JSON.parse(r.body);
      out.rpc = { method: m.method, params: m.params };
    } catch {
      out.body = r.body;
    }
  }
  return out;
}

function describeResult(res) {
  const content = (res.content || []).map((c) => {
    if (c.type !== 'text') return { type: c.type };
    try {
      return { type: 'text', json: JSON.parse(c.text) };
    } catch {
      return { type: 'text', text: c.text };
    }
  });
  return { isError: res.isError === true, content };
}

test('every registered tool has at least one characterization case', () => {
  const covered = new Set(CASES.map((c) => c[1]));
  const missing = tools.map((t) => t.name).filter((n) => !covered.has(n));
  assert.deepEqual(missing, [], `Tools without a characterization case: ${missing.join(', ')}`);
});

for (const [id, tool, args] of CASES) {
  test(`characterize ${id} (${tool})`, async () => {
    // Docs cases depend on the background docs index; wait until it has loaded.
    if (tool === 'pacifica_search_docs' || tool === 'pacifica_read_doc') {
      for (let i = 0; i < 100 && !h.fake.requests.some((r) => r.path === '/docs/api-documentation/api/overview.md'); i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    const before = h.fake.requests.length;
    let outcome;
    try {
      outcome = describeResult(await h.client.callTool({ name: tool, arguments: args }));
    } catch (err) {
      // Protocol-level errors (for example invalid arguments) are behaviour too.
      outcome = { protocolError: String(err.message) };
    }
    const requests = h.fake.requests.slice(before).map(describeRequest);
    results[id] = normalise({ tool, args, requests, outcome }, h.fake.url);
  });
}

test('recorded behaviour matches the snapshot', () => {
  matchSnapshot('pacifica-tools', results, { dir: SNAP_DIR });
});

test('every upstream request during the run is on the egress allowlist', () => {
  const violations = h.fake.requests.map((r) => checkRequest(r)).filter(Boolean);
  assert.deepEqual(violations, [], `Requests outside the allowlist:\n${violations.join('\n')}`);
});

test('no request carried an API key, because PACIFICA_API_KEY is unset in tests', () => {
  assert.equal(h.fake.requests.filter((r) => r.headers['pf-api-key'] !== undefined).length, 0);
});
