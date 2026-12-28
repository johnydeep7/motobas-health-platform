// «فحص الصحة»: the check answers, it does not wait.
//
// The live database suspends when it goes quiet, and the first query after that sits on the wake-up (about ten seconds
// on this deployment). A health check that hangs teaches the monitor nothing and holds a deploy gate open, so the
// database read has a short first deadline, one more attempt inside a total budget, and a miss is a 503 with the same
// body the unreachable database already returns. Run after `npm run build:api`:
//   node --test apps/api/test/health-timeout.unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { HealthController, dbCheckBudgets } from '../dist/health/health.controller.js';

const prismaThat = (...answers) => {
  let call = 0;
  return {
    $queryRaw: () => answers[Math.min(call++, answers.length - 1)],
    get calls() {
      return call;
    },
  };
};

const slow = () => new Promise(() => {});

const withBudgets = async (first, total, work) => {
  const before = { first: process.env.HEALTH_DB_TIMEOUT_MS, total: process.env.HEALTH_DB_TOTAL_MS };
  process.env.HEALTH_DB_TIMEOUT_MS = String(first);
  process.env.HEALTH_DB_TOTAL_MS = String(total);
  try {
    return await work();
  } finally {
    for (const [name, value] of [
      ['HEALTH_DB_TIMEOUT_MS', before.first],
      ['HEALTH_DB_TOTAL_MS', before.total],
    ]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
};

// What a healthy answer must keep carrying: the release is how a deployment proves which commit is serving.
test('an awake database answers on the first attempt with the release, unchanged', async () => {
  const controller = new HealthController(prismaThat(Promise.resolve([{ '?column?': 1 }])));
  const body = await controller.check();
  assert.equal(body.status, 'ok');
  assert.equal(body.database, 'reachable');
  assert.equal(typeof body.release, 'string');
});

test('a refused database is a 503 with the same body as before', async () => {
  // A fresh rejection per call: one promise made once and rejected before anything awaits it is an unhandled
  // rejection, and node --test fails the run for it.
  const controller = new HealthController({ $queryRaw: () => Promise.reject(new Error('refused')) });
  // Called through an arrow: assert.rejects invokes what it is given without a receiver, and a bare method reference
  // would fail on `this` before it ever reached the database.
  await assert.rejects(
    () => controller.check(),
    (error) => {
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { status: 'error', database: 'unreachable' });
      return true;
    },
  );
});

// The case that started this: the first query sits on a suspended database. The second attempt is what tells a waking
// database apart from a gone one, and the desk still gets an answer.
test('a database that was asleep answers on the second attempt instead of reading as down', async () => {
  const prisma = prismaThat(slow(), Promise.resolve([{ '?column?': 1 }]));
  const started = Date.now();
  const body = await withBudgets(100, 400, () => new HealthController(prisma).check());
  assert.equal(body.status, 'ok');
  assert.equal(body.database, 'reachable');
  assert.equal(prisma.calls, 2);
  assert.ok(Date.now() - started >= 100, 'the second attempt ran without letting the first one miss');
});

test('a database that never answers becomes a 503 inside the total budget, not a hung request', async () => {
  const controller = new HealthController(prismaThat(slow()));
  const started = Date.now();
  await assert.rejects(
    withBudgets(100, 300, () => controller.check()),
    (error) => {
      assert.equal(error.getStatus(), 503);
      assert.deepEqual(error.getResponse(), { status: 'error', database: 'unreachable' });
      return true;
    },
  );
  assert.ok(Date.now() - started < 2000, 'the check waited far longer than its budget');
});

// The shipped numbers: short enough that a monitor is not left guessing, long enough to cover the measured wake-up.
test('the shipped budgets cover a waking database and stay bounded', () => {
  const before = { first: process.env.HEALTH_DB_TIMEOUT_MS, total: process.env.HEALTH_DB_TOTAL_MS };
  delete process.env.HEALTH_DB_TIMEOUT_MS;
  delete process.env.HEALTH_DB_TOTAL_MS;
  try {
    const { firstAttemptMs, totalBudgetMs } = dbCheckBudgets();
    assert.ok(firstAttemptMs >= 1000 && firstAttemptMs <= 3000, `unexpected first attempt ${firstAttemptMs}`);
    assert.ok(totalBudgetMs >= 10000 && totalBudgetMs <= 15000, `unexpected total budget ${totalBudgetMs}`);
    assert.ok(totalBudgetMs > 10040, 'the budget has to beat the ten seconds a waking database was measured at');
  } finally {
    for (const [name, value] of [
      ['HEALTH_DB_TIMEOUT_MS', before.first],
      ['HEALTH_DB_TOTAL_MS', before.total],
    ]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
