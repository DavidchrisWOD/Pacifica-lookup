'use strict';

// One call that starts a fake upstream, starts the real server pointed at it, and
// connects an MCP client. Call close() when done.

const { startFakeUpstream } = require('./fake-upstream');
const { startServer } = require('./start-server');
const { connectClient } = require('./mcp-client');
const { serverEnv } = require('./server-env');

async function startHarness({ routes = [], extraEnv = {} } = {}) {
  const fake = await startFakeUpstream({ routes });
  let server;
  try {
    server = await startServer({ ...serverEnv(fake.url), ...extraEnv });
  } catch (err) {
    // Close the fake too, so a server that fails to start makes the test fail
    // promptly instead of leaving an open socket that keeps the run alive.
    await fake.close();
    throw err;
  }
  let client;
  try {
    client = await connectClient(server.url);
  } catch (err) {
    await server.stop();
    await fake.close();
    throw err;
  }
  return {
    fake,
    server,
    client,
    async close() {
      await client.close().catch(() => {});
      await server.stop();
      await fake.close();
    }
  };
}

module.exports = { startHarness };
