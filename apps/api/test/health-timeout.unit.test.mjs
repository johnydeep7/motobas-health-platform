// «فحص الصحة»: the check answers, it does not wait.
//
// The live database suspends when it goes quiet, and the first query after that sits on the wake-up. A health check
// that hangs teaches the monitor nothing and holds a deploy gate open, so the database read has a short deadline and
// a miss is a 503 with the same body the unreachable database already returns. Run after `npm run build:api`:
//   node --test apps/api/test/health-timeout.unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { HealthController, dbCheckTimeoutMs } from '../dist/health/health.controller.js';

const prismaThat = (query) => ({ $queryRaw: query });

// What a healthy answer must keep carrying: the release is how a deployment proves which commit is serving.
test('a reachable database answers with the release, unchanged', async () => {
  const controller = new HealthController(prismaThat(async () => [{ '?column?': 1 }]));
  const body = await controller.check();
  assert.equal(body.status, 'ok');
  assert.equal(body.database, 'reachable');
  assert.equal(typeof body.release, 'string');
});

test('a refused database is a 503 with the same body as before', async () => {
  const controller = new HealthController(prismaThat(async () => Promise.reject(new Error('refused'))));
  await assert.rejects(controller.check, (error) => {
    assert.equal(error.getStatus(), 503);
    assert.deepEqual(error.getResponse(), { status: 'error', database: 'unreachable' });
    return true;
  });
});

// The case that started this: the query never comes back. The check has to give up on its own, quickly.
test('a database that never answers becomes a 503 instead of a hung request', async () => {
  const before = process.env.HEALTH_DB_TIMEOUT_MS;
  process.env.HEALTH_DB_TIMEOUT_MS = '150';
  const started = Date.now();
  try {
    const controller = new HealthController(prismaThat(() => new Promise(() => {})));
    await assert.rejects(controller.check, (error) => {
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { status: 'error', database: 'unreachable' });
      return true;
    });
    assert.ok(Date.now() - started < 2000, 'the check waited far longer than its deadline');
  } finally {
    if (before === undefined) delete process.env.HEALTH_DB_TIMEOUT_MS;
    else process.env.HEALTH_DB_TIMEOUT_MS = before;
  }
});

// The shipped deadline is short enough that a monitor is not left guessing, and not so short that a slow-but-awake
// database reads as down.
test('the shipped deadline is a couple of seconds', () => {
  const before = process.env.HEALTH_DB_TIMEOUT_MS;
  delete process.env.HEALTH_DB_TIMEOUT_MS;
  try {
    assert.ok(dbCheckTimeoutMs() >= 1000 && dbCheckTimeoutMs() <= 3000, `unexpected deadline ${dbCheckTimeoutMs()}`);
  } finally {
    if (before !== undefined) process.env.HEALTH_DB_TIMEOUT_MS = before;
  }
});
