'use strict';

// Fake-upstream routes serving the synthetic fixtures. The paths match
// test/helpers/server-env.js:
//   /api/v1/*                  Pacifica REST API (GET)
//   /docs/llms.txt, /docs/*.md documentation site
//   /status/*                  status page
//   /arbitrum-one, /arbitrum-sepolia   JSON-RPC (POST)

const fx = require('./synthetic');

const DEFAULT_API_BODY = fx.ok([]);

function apiRoute() {
  return {
    method: 'GET',
    path: /^\/api\/v1\//,
    reply: (req) => {
      const p = req.path.slice('/api/v1'.length);
      const body = Object.prototype.hasOwnProperty.call(fx.api, p) ? fx.api[p] : DEFAULT_API_BODY;
      return { json: typeof body === 'function' ? body(req) : body };
    }
  };
}

function docsRoutes() {
  return [
    { method: 'GET', path: '/docs/llms.txt', reply: () => ({ headers: { 'content-type': 'text/plain' }, body: fx.docsIndex }) },
    {
      method: 'GET',
      path: /^\/docs\/.+\.md$/,
      reply: (req) => {
        const page = fx.docsPages[req.path.slice('/docs'.length)];
        return page ? { headers: { 'content-type': 'text/markdown' }, body: page } : { status: 404, body: 'not found' };
      }
    }
  ];
}

function statusRoutes() {
  return [
    { method: 'GET', path: '/status/index.json', reply: () => ({ json: fx.statusJson }) },
    { method: 'GET', path: '/status/incidents', reply: () => ({ headers: { 'content-type': 'text/html' }, body: fx.statusIncidentsHtml }) }
  ];
}

function rpcRoutes() {
  const handler = (network) => (req) => {
    const msg = JSON.parse(req.body || '{}');
    return { json: { jsonrpc: '2.0', id: msg.id, result: fx.rpcResult(network, msg.method, msg.params) } };
  };
  return [
    { method: 'POST', path: '/arbitrum-one', reply: handler('one') },
    { method: 'POST', path: '/arbitrum-sepolia', reply: handler('sepolia') }
  ];
}

function allRoutes() {
  return [apiRoute(), ...docsRoutes(), ...statusRoutes(), ...rpcRoutes()];
}

module.exports = { allRoutes, apiRoute, docsRoutes, statusRoutes, rpcRoutes };
