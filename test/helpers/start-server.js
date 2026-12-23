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

  async function terminateChild() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    let forceTimer;
    try {
      child.kill('SIGTERM');
    } catch {
      return;
    }
    try {
      await Promise.race([
        exited,
        new Promise((resolve) => {
          forceTimer = setTimeout(() => {
            if (child.exitCode === null && child.signalCode === null) {
              try {
                child.kill('SIGKILL');
              } catch {
                // process already exited
              }
            }
            resolve();
          }, 3000);
          if (typeof forceTimer.unref === 'function') forceTimer.unref();
        })
      ]);
    } finally {
      if (forceTimer) clearTimeout(forceTimer);
    }
    await exited;
  }

  try {
    await new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        child.stdout.off('data', check);
        child.off('exit', onExit);
        child.off('error', onError);
      };
      const timer = setTimeout(() => {
        cleanup();
        const err = new Error(`server did not start within ${timeoutMs} ms. Output:\n${output}`);
        err.childPid = child.pid;
        reject(err);
      }, timeoutMs);
      const check = () => {
        if (readyPattern.test(output)) {
          cleanup();
          resolve();
        }
      };
      const onExit = (code, signal) => {
        cleanup();
        const err = new Error(`server exited early with code ${code}${signal ? ` (signal ${signal})` : ''}. Output:\n${output}`);
        err.childPid = child.pid;
        reject(err);
      };
      const onError = (err) => {
        cleanup();
        err.childPid = child.pid;
        reject(err);
      };
      child.stdout.on('data', check);
      child.once('exit', onExit);
      child.once('error', onError);
    });
  } catch (err) {
    await terminateChild();
    throw err;
  }

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    output: () => output,
    async stop() {
      await terminateChild();
    }
  };
}

module.exports = { startServer, ROOT };
