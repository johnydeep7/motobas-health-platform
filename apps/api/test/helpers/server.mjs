// One way to start the API for an integration test.
//
// Every file used to spawn `node dist/main.js` itself, on a hardcoded port from a list somebody had to keep
// unique, and then wait for /health in its own copy of a polling loop. The ports collided when two files ran
// at once, the loop had drifted between files, and the same five environment variables were repeated in
// twenty-two combinations. This is that code once.
//
// A file says only what makes it different:
//
//   const { api: API } = await startApi();                       // the common setup
//   const { api: API } = await startApi({ env: { PUBLIC_DIRECTORY_ENABLED: 'true' } });
//   const { api: API } = await startApi({ env: { DISABLE_OUTBOX_DISPATCHER: undefined } });  // omit a default
//   await startApi({ env: ({ api }) => ({ PUBLIC_API_BASE_URL: api }) });  // a variable that names the server
//
// Two files asking for the same environment in the same process share one server, which matters when the
// runner is told not to isolate files (`--test-isolation=none`). Under the default per-file isolation each
// file still gets its own server, on its own free port.
//
// TODO: give the suite its own rate-limit counters. When REDIS_URL is unset the API keeps them in the
// Postgres database (common/rate-limit.ts), so every file shares one budget: abuse.integration.test.mjs sets
// RATE_LIMIT_MULTIPLIER to 1 and expects 60 booking requests per IP, and it gets 429 on the first one if it
// runs after other files have spent that budget. It passes today only because the glob puts it first. Either
// start a throwaway Redis for the suite (the same way it starts Postgres) or prefix the counter key with a
// per-file tag, so the order of the files stops mattering.
import { after } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** What an integration test wants by default: no background job racing it, and no rate limit in the way. */
export const BASE_ENV = {
  DISABLE_BOOKING_EXPIRY_JOB: 'true',
  DISABLE_OUTBOX_DISPATCHER: 'true',
  // The retention pass counts the whole table; a suite that inserts old bookings must not have it looking at them.
  DISABLE_RETENTION_JOB: 'true',
  RATE_LIMIT_MULTIPLIER: '1000',
  OTP_REQUIRED: 'false',
};

const started = new Map();
const children = new Set();

function killAll() {
  for (const child of children) {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  }
  children.clear();
}
process.on('exit', killAll);
process.on('SIGINT', () => {
  killAll();
  process.exit(130);
});
process.on('SIGTERM', () => {
  killAll();
  process.exit(143);
});
// The file's own root-level teardown: without this the child keeps the runner's event loop open and the
// whole file hangs after its last test, which looks exactly like a slow suite rather than a stuck one.
after(killAll);

/** A port nothing is listening on, asked of the kernel rather than kept in a list. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => (port ? resolve(port) : reject(new Error('could not find a free port'))));
    });
  });
}

async function waitForHealth(api, child) {
  let exited = null;
  child.once('exit', (code, signal) => {
    exited = { code, signal };
  });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (exited) throw new Error(`the API exited before it answered /health (code ${exited.code}, signal ${exited.signal})`);
    try {
      const response = await fetch(`${api}/health`);
      if (response.ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`the API did not answer /health at ${api} within 30 seconds`);
}

/**
 * Start the built API and wait until it answers. `env` is merged over BASE_ENV; a key set to undefined is
 * dropped, which is how a file says it needs the default switched off.
 *
 * `env` may also be a function of the chosen port, for a variable that has to name the server itself
 * (PUBLIC_API_BASE_URL): the port is not known until it has been asked for.
 *
 * `reuse: false` starts a second server with the same configuration instead of handing back the first. That is
 * what a test of two instances sharing a counter needs. Neither of those servers is ever shared with another
 * file; everything else is keyed by its environment.
 */
export async function startApi({ env = {}, stdio = 'ignore', reuse = true } = {}) {
  const dynamic = typeof env === 'function';
  const shareable = reuse && !dynamic;
  const merged = {};
  const fill = (raw) => {
    for (const [key, value] of Object.entries({ ...BASE_ENV, ...raw })) {
      if (value !== undefined) merged[key] = String(value);
    }
  };
  if (!dynamic) fill(env);
  const key = shareable ? JSON.stringify(Object.entries(merged).sort()) : null;
  if (key) {
    const existing = started.get(key);
    if (existing) return existing;
  }

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const api = `${base}/api/v1`;
  if (dynamic) fill(env({ port, base, api }));

  const child = spawn('node', ['dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, ...merged, API_PORT: String(port) },
    stdio,
  });
  children.add(child);
  try {
    await waitForHealth(api, child);
  } catch (error) {
    child.kill();
    children.delete(child);
    throw error;
  }
  const handle = {
    api,
    base,
    port,
    child,
    stop: () => {
      child.kill();
      children.delete(child);
      if (key) started.delete(key);
    },
  };
  if (key) started.set(key, handle);
  return handle;
}
