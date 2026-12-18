'use strict';

// Repository-specific expectations used by the shared contract tests.

module.exports = {
  name: 'Pacifica Lookup',

  // Files that make up the server's own code (scanned by the dependency and source checks).
  sourceFiles: ['server.js'],

  // Modules the server's own code may require. Relative paths ('./lib/...') are always allowed.
  allowedRequires: ['express', 'zod', 'http', 'https', 'url', 'crypto', 'node:http', 'node:https', 'node:url', 'node:crypto', 'node:fs', 'node:path'],
  // node:fs and node:path are used only to read installed package.json files for the startup version log.
  allowedRequirePrefixes: ['@modelcontextprotocol/sdk/'],

  // Supplementary source scan: the only function allowed to send a non-GET HTTP request.
  // It is the Arbitrum JSON-RPC client, which uses read-only RPC methods only.
  nonGetAllowedInFunction: 'httpPostJson',

  // Exact Pacifica write endpoints (matched only when followed by a quote or '?', so the
  // read paths /account/withdraw/history and /account/withdraw/pending are not flagged).
  forbiddenEndpoints: [
    '/orders/create',
    '/orders/create_market',
    '/orders/stop/create',
    '/orders/cancel',
    '/orders/cancel_all',
    '/orders/edit',
    '/account/withdraw',
    '/account/leverage',
    '/account/margin',
    '/subaccounts/create',
    '/subaccounts/transfer',
    '/agent/bind',
    '/game/deposit'
  ],
  forbiddenTokens: []
};
