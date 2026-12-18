'use strict';

// Starts the real server (node server.js) as a child process on a free port and waits
// until it is listening.
//
// The child gets a minimal, explicit environment. Nothing is inherited from the
// developer's shell or the CI runner (for example a real PACIFICA_API_KEY), so tests
// are deterministic and never send credentials anywhere.

const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/**
 * @param {Record<string,string>} env extra environment variables for the server
 * @param {{ readyPattern?: RegExp, timeoutMs?: number }} [options]
 */
async function startServer(env = {}, { readyPattern = /listening on port/i, timeoutMs = 20000 } = {}) {
  const port = await freePort();
  const childEnv = { PATH: process.env.PATH, ...env, PORT: String(port) };
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  child.stdout.on('data', (d) => (output += d.toString()));
  child.stderr.on('data', (d) => (output += d.toString()));

  const exited = new Promise((resolve) => child.once('exit', resolve));

  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`server did not start within ${timeoutMs} ms. Output:\n${output}`)),
      timeoutMs
    );
    const check = () => {
      if (readyPattern.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on('data', check);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited early with code ${code}. Output:\n${output}`));
    });
  });

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    output: () => output,
    isRunning: () => child.exitCode === null && child.signalCode === null,
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await exited;
    }
  };
}

module.exports = { startServer, ROOT };
