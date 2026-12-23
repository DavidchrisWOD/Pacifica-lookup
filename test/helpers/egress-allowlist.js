'use strict';

// TEST-SIDE egress allowlist for Pacifica Lookup (Revision 2, section 3.2;
// Revision 4, section 1).
//
// Phase 0 records what the server sends upstream and checks every request against
// this list. The same list becomes the production runtime allowlist in Phase 1 (PF-3).
// Paths are relative to the fake-upstream prefixes in server-env.js.

const API_STATIC_PATHS = new Set([
  '/account',
  '/account/balance/history',
  '/account/deposit/history',
  '/account/loan',
  '/account/payout/history',
  '/account/settings',
  '/account/spot_asset/deposit/history',
  '/account/spot_asset/withdraw/history',
  '/account/spot_asset/withdraw/pending',
  '/account/spot_balance/history',
  '/account/withdraw/history',
  '/account/withdraw/pending',
  '/book',
  '/funding/history',
  '/funding_rate/aggregated',
  '/funding_rate/history',
  '/info',
  '/info/fees',
  '/info/prices',
  '/kline',
  '/kline/mark',
  '/lake/list',
  '/loan_pool',
  '/order_strategies',
  '/order_strategies/history',
  '/orders',
  '/orders/history',
  '/orders/history/records',
  '/orders/history_by_id',
  '/orders/twap',
  '/orders/twap/history',
  '/orders/twap/history_by_id',
  '/portfolio',
  '/position_liquidation_prices',
  '/positions',
  '/spot_assets',
  '/spot_assets/bridge/info',
  '/trades',
  '/trades/history',
  '/twaps',
  '/twaps/history'
]);

const API_TEMPLATES = [
  /^\/order_strategies\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/order_strategies\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/timeline$/i,
  /^\/spot_assets\/bridge\/parameters\/[^/]+$/
];

const RPC_METHODS = new Set([
  'eth_chainId',
  'eth_getTransactionByHash',
  'eth_getTransactionReceipt',
  'eth_blockNumber',
  'eth_getBlockByNumber',
  'eth_getBalance',
  'eth_call'
]);

const ETH_CALL_SELECTORS = new Set(['0x70a08231', '0xdd62ed3e']); // balanceOf, allowance

// Returns null if allowed, otherwise a reason string.
function checkRequest(r) {
  if (r.path.startsWith('/api/v1/')) {
    if (r.method !== 'GET') return `non-GET API request ${r.method} ${r.path}`;
    const p = r.path.slice('/api/v1'.length);
    if (API_STATIC_PATHS.has(p) || API_TEMPLATES.some((re) => re.test(p))) return null;
    return `API path not in allowlist: ${p}`;
  }
  if (r.path === '/docs/llms.txt' || /^\/docs\/[A-Za-z0-9_\-/]+\.md$/.test(r.path)) {
    return r.method === 'GET' ? null : `non-GET docs request ${r.method} ${r.path}`;
  }
  if (['/status/index.json', '/status', '/status/', '/status/incidents', '/status/maintenance'].includes(r.path)) {
    return r.method === 'GET' ? null : `non-GET status request ${r.method} ${r.path}`;
  }
  if (r.path === '/arbitrum-one' || r.path === '/arbitrum-sepolia') {
    if (r.method !== 'POST') return `RPC must be POST, got ${r.method}`;
    let msg;
    try {
      msg = JSON.parse(r.body);
    } catch {
      return 'RPC body is not JSON';
    }
    if (!RPC_METHODS.has(msg.method)) return `RPC method not allowed: ${msg.method}`;
    if (msg.method === 'eth_call') {
      const data = String((msg.params && msg.params[0] && msg.params[0].data) || '').slice(0, 10).toLowerCase();
      if (!ETH_CALL_SELECTORS.has(data)) return `eth_call selector not allowed: ${data}`;
    }
    return null;
  }
  return `unexpected upstream request ${r.method} ${r.path}`;
}

module.exports = { checkRequest, API_STATIC_PATHS, API_TEMPLATES, RPC_METHODS, ETH_CALL_SELECTORS };
