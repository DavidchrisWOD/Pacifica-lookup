'use strict';

// SYNTHETIC FIXTURES. No real wallet, transaction or account data.
//
// Shapes follow Pacifica's public API responses. Every address, signature, transaction
// hash and ID comes from test/helpers/placeholders.js, which derives it from a label
// and a sequence number, never from real data.
// Market numbers are invented, round values.
// Times are fixed in the past (from 2026-12-01T00:00:00Z) so that snapshots stay
// stable.

const ph = require('../../helpers/placeholders');

const T0 = Date.parse('2026-12-01T00:00:00Z'); // 1796083200000
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

const ADDRESS = ph.solanaPubkey(1); // the synthetic Solana account used throughout
const EVM_ACCOUNT = ph.evmAddress(1);
const EVM_SENDER = ph.evmAddress(2);

const ok = (data, extra = {}) => ({ success: true, data, error: null, code: null, ...extra });

// ---------------------------------------------------------------- Pacifica REST API
// Keyed by path after /api/v1. Each value is a response body, or a function of the
// recorded request that returns one.
const api = {
  '/info/prices': ok([
    { symbol: 'BTC', mark: '100000.5', mid: '100000', oracle: '100001.2', funding: '0.0000125', next_funding: '0.000011', open_interest: '1520.37', volume_24h: '250000000', yesterday_price: '98000', timestamp: T0 },
    { symbol: 'SOL', mark: '150.25', mid: '150.2', oracle: '150.3', funding: '-0.00001', next_funding: '-0.000008', open_interest: '82000', volume_24h: '41000000', yesterday_price: '149', timestamp: T0 }
  ]),
  '/book': ok({ s: 'BTC', l: [[{ p: '99999', a: '1.5', n: 3 }, { p: '99998', a: '0.4', n: 1 }], [{ p: '100001', a: '2', n: 4 }]], t: T0 }),
  '/trades': ok([
    { event_type: 'fulfill_taker', price: '100000', amount: '0.01', side: 'open_long', cause: 'normal', created_at: T0 + MIN },
    { event_type: 'fulfill_taker', price: '99990', amount: '0.2', side: 'close_long', cause: 'normal', created_at: T0 }
  ]),
  '/kline': ok([{ t: T0, T: T0 + MIN, s: 'BTC', i: '1m', o: '100000', c: '100010', h: '100020', l: '99990', v: '12.5', n: 42 }]),
  '/kline/mark': ok([{ t: T0, T: T0 + MIN, s: 'BTC', i: '1m', o: '100001', c: '100009', h: '100018', l: '99992', v: '0', n: 0 }]),
  '/info': ok([
    { symbol: 'BTC', tick_size: '1', min_tick: '0', max_tick: '1000000', lot_size: '0.00001', max_leverage: 50, isolated_only: false, min_order_size: '10', max_order_size: '5000000', funding_rate: '0.0000125', next_funding_rate: '0.000011', created_at: T0 }
  ]),
  '/funding_rate/history': ok([{ oracle_price: '100001', bid_impact_price: '99990', ask_impact_price: '100010', funding_rate: '0.0000125', next_funding_rate: '0.000011', created_at: T0 }], { next_cursor: null, has_more: false }),
  '/funding_rate/aggregated': ok([{ symbol: 'BTC', avg_funding_rate_24h: '0.000012', annualized: '0.1314' }]),
  '/info/fees': ok({ tiers: [{ level: 0, maker_fee: '0.00015', taker_fee: '0.0004' }] }),
  '/loan_pool': ok([{ symbol: 'USDC', total_supplied: '1000000', total_borrowed: '250000', utilization: '0.25' }]),
  '/lake/list': ok([{ address: ph.solanaPubkey(10), nickname: 'Synthetic Vault', manager: ph.solanaPubkey(11), equity: '50000', share_price: '1.05' }]),
  '/spot_assets': ok([{ symbol: 'SOL', decimals: 9, collateral_enabled: true, active: true }]),
  '/spot_assets/bridge/info': ok([{ symbol: 'SOL', min_deposit: '0.05', withdraw_fee: '0.01' }]),
  '/spot_assets/bridge/parameters/SOL': ok({ symbol: 'SOL', min_deposit: '0.05', withdraw_fee: '0.01', confirmations: 32 }),

  // Account data: synthetic account ADDRESS
  '/account': ok({ balance: '1000', fee_level: 0, account_equity: '1012.5', available_to_spend: '900', available_to_withdraw: '850', pending_balance: '0', total_margin_used: '112.5', cross_mmr: '0.01', positions_count: 1, orders_count: 2, stop_orders_count: 1, updated_at: T0 }),
  '/positions': ok([{ symbol: 'BTC', side: 'bid', amount: '0.01', entry_price: '99000', margin: '0', funding: '-0.12', isolated: false, created_at: T0, updated_at: T0 }]),
  '/position_liquidation_prices': ok([{ symbol: 'BTC', side: 'bid', amount: '0.01', entry_price: '99000', liquidation_price: '60000' }]),
  '/account/settings': ok({ margin_settings: [], spot_settings: [], auto_lend_disabled: false, use_ltp_for_stop_orders: false }),
  '/account/loan': ok({ borrowed: '0', pending_interest: '0', collateral_utilization: '0', assets: [] }),
  '/portfolio': ok([{ account_equity: '1000', pnl: '0', timestamp: T0 }, { account_equity: '1012.5', pnl: '12.5', timestamp: T0 + HOUR }], { next_cursor: null, has_more: false }),
  '/account/balance/history': ok(
    [
      { amount: '-0.04', balance: '1012.5', pending_balance: '0', event_type: 'trade', created_at: T0 + 2 * HOUR },
      { amount: '1000', balance: '1000', pending_balance: '0', event_type: 'deposit', created_at: T0 }
    ],
    { next_cursor: null, has_more: false }
  ),
  '/trades/history': ok([{ history_id: 9001, order_id: 123456, symbol: 'BTC', amount: '0.01', price: '99000', entry_price: '99000', fee: '0.04', pnl: '0', event_type: 'fulfill_taker', side: 'open_long', cause: 'normal', created_at: T0 + HOUR }], { next_cursor: null, has_more: false }),
  '/funding/history': ok([{ history_id: 501, symbol: 'BTC', side: 'bid', amount: '0.01', payout: '-0.12', rate: '0.0000125', created_at: T0 + HOUR }], { next_cursor: null, has_more: false }),
  '/account/deposit/history': ok([{ amount: '1000', transaction_id: ph.solanaSignature(1), created_at: T0 }], { next_cursor: null, has_more: false }),
  '/account/withdraw/history': ok([], { next_cursor: null, has_more: false }),
  '/account/withdraw/pending': ok([]),
  '/account/payout/history': ok([], { next_cursor: null, has_more: false }),
  '/orders': ok([{ order_id: 123457, symbol: 'BTC', side: 'bid', price: '90000', initial_amount: '0.01', filled_amount: '0', order_type: 'limit', reduce_only: false, created_at: T0 + HOUR }]),
  '/orders/history': ok([{ order_id: 123456, symbol: 'BTC', side: 'bid', order_type: 'market', order_status: 'filled', created_at: T0 + HOUR }], { next_cursor: null, has_more: false }),
  '/orders/history_by_id': ok([{ history_id: 1, order_id: 123456, symbol: 'BTC', order_type: 'market', event_type: 'make', created_at: T0 + HOUR }]),
  '/orders/history/records': ok([{ kind: 'order', record: { order_id: 123456, symbol: 'BTC', order_status: 'filled', created_at: T0 + HOUR } }], { next_cursor: null, has_more: false }),
  '/orders/twap': ok([]),
  '/orders/twap/history': ok([], { next_cursor: null, has_more: false }),
  '/orders/twap/history_by_id': ok([]),
  '/twaps': ok({ records: [], next_cursor: null, has_more: false }),
  '/twaps/history': ok({ records: [], next_cursor: null, has_more: false }),
  '/order_strategies': ok([]),
  '/order_strategies/history': ok([]),
  [`/order_strategies/${ph.uuid(1)}`]: ok({ strategy_id: ph.uuid(1), type: 'oco', status: 'cancelled', created_at: T0 }),
  [`/order_strategies/${ph.uuid(1)}/timeline`]: ok([{ event: 'created', created_at: T0 }]),
  '/account/spot_balance/history': ok([{ symbol: 'SOL', amount: '1', balance: '1', event_type: 'deposit', created_at: T0 }], { next_cursor: null, has_more: false }),
  '/account/spot_asset/deposit/history': ok([], { next_cursor: null, has_more: false }),
  '/account/spot_asset/withdraw/history': ok([], { next_cursor: null, has_more: false }),
  '/account/spot_asset/withdraw/pending': ok([])
};

// ---------------------------------------------------------------- Documentation (synthetic text)
const docsIndex = [
  '# Pacifica (synthetic test index)',
  '',
  '- [Liquidations](https://docs.pacifica.fi/trading/liquidations.md): How positions are liquidated',
  '- [Funding rates](https://docs.pacifica.fi/trading/funding-rates.md): How funding is paid',
  '- [API overview](https://docs.pacifica.fi/api-documentation/api/overview.md): REST API basics',
  ''
].join('\n');

const docsPages = {
  '/trading/liquidations.md':
    '# Liquidations\n\nSynthetic test page. A position is liquidated when account equity falls below the maintenance margin. The liquidation price depends on leverage and the maintenance margin ratio.',
  '/trading/funding-rates.md':
    '# Funding rates\n\nSynthetic test page. Funding is exchanged between longs and shorts every hour based on the funding rate.',
  '/api-documentation/api/overview.md': '# API overview\n\nSynthetic test page. The REST API base path is /api/v1.'
};

// ---------------------------------------------------------------- Status page (synthetic)
const statusJson = { page: { name: 'Pacifica (synthetic)' }, status: { indicator: 'none', description: 'All Systems Operational' }, components: [{ name: 'API', status: 'operational' }] };
const statusIncidentsHtml = '<html><body><h1>Incidents</h1><p>No incidents reported (synthetic).</p><script>ignored()</script></body></html>';

// ---------------------------------------------------------------- Arbitrum JSON-RPC (synthetic)
const BRIDGE = '0xa549288dd12deda8c209e1bae3752edb6ac900b4'; // public Pacifica bridge (server default)
const USDC = '0xaf88d065e77c8cc2239327c5edb3a432268e5831'; // public USDC contract (server default)
const pad32 = (hexNo0x) => hexNo0x.replace(/^0x/, '').padStart(64, '0');
const TOPIC_TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const TX = {
  notFound: ph.evmTxHash(1),
  pending: ph.evmTxHash(2),
  reverted: ph.evmTxHash(3),
  directTransfer: ph.evmTxHash(4)
};

const AMOUNT_50_USDC = (50n * 10n ** 6n).toString(16);

function rpcResult(network, method, params) {
  const chainId = network === 'one' ? '0xa4b1' : '0xa4b1'; // the Sepolia endpoint deliberately answers with the WRONG chain id
  const hash = params && params[0];
  const transferTx = {
    hash: TX.directTransfer,
    from: EVM_SENDER,
    to: USDC,
    value: '0x0',
    blockNumber: '0x10',
    input: '0xa9059cbb' + pad32(BRIDGE) + pad32(AMOUNT_50_USDC)
  };
  switch (method) {
    case 'eth_chainId':
      return chainId;
    case 'eth_blockNumber':
      return '0x40';
    case 'eth_getBlockByNumber':
      return { number: params[0], timestamp: '0x' + (T0 / 1000).toString(16) };
    case 'eth_getTransactionByHash':
      if (hash === TX.pending) return { hash, from: EVM_SENDER, to: BRIDGE, value: '0x0', blockNumber: null, input: '0x' };
      if (hash === TX.reverted) return { hash, from: EVM_SENDER, to: BRIDGE, value: '0x0', blockNumber: '0x10', input: '0x' };
      if (hash === TX.directTransfer) return transferTx;
      return null;
    case 'eth_getTransactionReceipt':
      if (hash === TX.reverted) return { transactionHash: hash, status: '0x0', blockNumber: '0x10', logs: [] };
      if (hash === TX.directTransfer)
        return {
          transactionHash: hash,
          status: '0x1',
          blockNumber: '0x10',
          logs: [{ address: USDC, topics: [TOPIC_TRANSFER, '0x' + pad32(EVM_SENDER), '0x' + pad32(BRIDGE)], data: '0x' + pad32(AMOUNT_50_USDC) }]
        };
      return null;
    case 'eth_getBalance':
      return '0xde0b6b3a7640000'; // 1 ETH
    case 'eth_call':
      return '0x' + pad32((25n * 10n ** 6n).toString(16)); // 25 units for balanceOf / allowance
    default:
      return null;
  }
}

module.exports = { T0, ADDRESS, EVM_ACCOUNT, EVM_SENDER, TX, api, docsIndex, docsPages, statusJson, statusIncidentsHtml, rpcResult, ok };
