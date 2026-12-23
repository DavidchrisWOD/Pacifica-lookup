'use strict';

// Verifies startServer() reliably terminates and reaps the spawned child process
// when startup times out, leaving no orphaned background server process.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startFakeUpstream } = require('../helpers/fake-upstream');
const { startServer } = require('../helpers/start-server');
const { serverEnv } = require('../helpers/server-env');

test('startServer terminates the child process when startup times out', async () => {
  const fake = await startFakeUpstream();
  try {
    let caught;
    try {
      await startServer(serverEnv(fake.url), {
        readyPattern: /__NEVER_MATCHES_STARTUP_PATTERN__/,
        timeoutMs: 400
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'expected startServer to reject on timeout');
    assert.match(caught.message, /server did not start within 400 ms/);
    assert.equal(typeof caught.childPid, 'number', 'expected childPid on timeout error');
    assert.throws(
      () => process.kill(caught.childPid, 0),
      { code: 'ESRCH' },
      `child process ${caught.childPid} should already be terminated after startup timeout`
    );
  } finally {
    await fake.close();
  }
});
