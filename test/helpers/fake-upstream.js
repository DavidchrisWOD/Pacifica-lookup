'use strict';

// A small, scriptable stand-in for the upstream services (exchange API, docs site,
// status page, RPC node). Tests point the server under test at this fake through
// environment variables, so no test ever reaches the real internet.
//
// Every request the server sends upstream is recorded, so tests can assert exactly
// what left the server (method, path, query, headers, body).
// Routes that have no fixture answer 404 with a JSON body.

const http = require('node:http');

/**
 * @param {object} [options]
 * @param {Array<{method?: string, path: string|RegExp, reply: (req: object) => object|Promise<object>}>} [options.routes]
 *   reply() returns { status?, headers?, json?, body? }.
 * @param {string} [options.host] interface to listen on (default 127.0.0.1)
 */
async function startFakeUpstream({ routes = [], host = '127.0.0.1' } = {}) {
  const requests = [];

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const url = new URL(req.url, 'http://fake.invalid');
      const record = {
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers: { ...req.headers },
        body: Buffer.concat(chunks).toString('utf8')
      };
      requests.push(record);

      const route = routes.find(
        (r) =>
          (!r.method || r.method === req.method) &&
          (typeof r.path === 'string' ? r.path === url.pathname : r.path.test(url.pathname))
      );

      let reply;
      try {
        reply = route
          ? await route.reply(record)
          : { status: 404, json: { error: `no fixture for ${req.method} ${url.pathname}` } };
      } catch (err) {
        reply = { status: 500, json: { error: `fixture error: ${err.message}` } };
      }

      const headers = { ...(reply.headers || {}) };
      let body = reply.body;
      if (reply.json !== undefined) {
        body = JSON.stringify(reply.json);
        if (!headers['content-type']) headers['content-type'] = 'application/json';
      }
      res.writeHead(reply.status || 200, headers);
      res.end(body === undefined ? '' : body);
    });
  });

  await new Promise((resolve) => server.listen(0, host, resolve));
  const { port } = server.address();

  return {
    url: `http://${host}:${port}`,
    port,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      })
  };
}

module.exports = { startFakeUpstream };
