'use strict';
// Regression guard for body-parser GHSA-27r3-jxmh-p828: a compressed request body followed by
// trailing bytes must never terminate the process. Local loopback server only; one bounded
// request per case. Asserts survival and a healthy follow-up request, not a particular status
// code, because how the decoder treats trailing bytes depends on the Node.js version.
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const zlib = require('node:zlib');
const { startHarness } = require('../helpers/harness');

const TOOLS_LIST = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
const TRAILING = Buffer.from('TRAILING-BYTES');

function rawPost(port, encoding, frame, trailing, delayMs) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      const length = frame.length + (trailing ? trailing.length : 0);
      socket.write(
        'POST /mcp HTTP/1.1\r\n' +
          `Host: 127.0.0.1:${port}\r\n` +
          'Content-Type: application/json\r\n' +
          `Content-Encoding: ${encoding}\r\n` +
          'Accept: application/json, text/event-stream\r\n' +
          `Content-Length: ${length}\r\n` +
          'Connection: close\r\n\r\n'
      );
      socket.write(frame);
      if (trailing) setTimeout(() => socket.writable && socket.write(trailing), delayMs);
    });
    let data = '';
    socket.on('data', (d) => (data += d));
    socket.on('error', () => {});
    socket.on('close', () => resolve((data.match(/^HTTP\/1\.1 (\d{3})/) || [])[1] || null));
    setTimeout(() => socket.destroy(), 5000);
  });
}

const cases = [];
for (const encoding of ['gzip', 'deflate']) {
  for (const delayMs of [0, 10]) cases.push({ encoding, delayMs });
}

for (const { encoding, delayMs } of cases) {
  test(`${encoding} body with trailing bytes (${delayMs} ms later) does not stop the server`, async () => {
    const h = await startHarness();
    try {
      const { server, client } = h;
      const compress = encoding === 'gzip' ? zlib.gzipSync : zlib.deflateSync;
      const frame = compress(TOOLS_LIST);

      // Control: the same compressed frame without trailing bytes is accepted.
      assert.strictEqual(await rawPost(server.port, encoding, frame, null, 0), '200');

      const status = await rawPost(server.port, encoding, frame, TRAILING, delayMs);
      assert.ok(status === null || /^[24]\d\d$/.test(status), `unexpected status ${status}`);

      await new Promise((r) => setTimeout(r, 300));
      assert.strictEqual(server.isRunning(), true, 'server process exited');
      const tools = await client.listTools();
      assert.ok(tools.tools.length > 0, 'server still answers tools/list');
    } finally {
      await h.close();
    }
  });
}
