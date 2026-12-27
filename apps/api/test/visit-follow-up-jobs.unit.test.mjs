// «تذكير المتابعة» كل دورة: بتسأل الخدمة، بتكتب نبضة، وبتحمي نفسها من دورتين متزامنتين.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VisitFollowUpJobs } from '../dist/visit-follow-ups/visit-follow-up.jobs.js';

const beats = () => {
  const seen = [];
  return { seen, beat: (name, ok, summary) => seen.push({ name, ok, summary }) };
};

test('a good pass beats with the counts it got back', async () => {
  const heartbeat = beats();
  const jobs = new VisitFollowUpJobs({ sendDue: async () => ({ checked: 3, sent: 2, skipped: 1 }) }, heartbeat);
  await jobs.runOnce('boot');
  assert.equal(heartbeat.seen.length, 1);
  assert.deepEqual(heartbeat.seen[0], {
    name: 'visit-follow-ups',
    ok: true,
    summary: 'trigger=boot checked 3, sent 2, no-device 1',
  });
});

test('a failing pass beats red, says why, and never throws into the timer', async () => {
  const heartbeat = beats();
  const jobs = new VisitFollowUpJobs(
    {
      sendDue: async () => {
        throw new Error('database is asleep');
      },
    },
    heartbeat,
  );
  await jobs.runOnce();
  assert.equal(heartbeat.seen[0].ok, false);
  assert.equal(heartbeat.seen[0].summary, 'database is asleep');
});

test('a second pass does not start while the first is still running', async () => {
  const heartbeat = beats();
  let running = 0;
  let started = 0;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const jobs = new VisitFollowUpJobs(
    {
      sendDue: async () => {
        started += 1;
        running += 1;
        await gate;
        running -= 1;
        return { checked: 0, sent: 0, skipped: 0 };
      },
    },
    heartbeat,
  );
  const first = jobs.runOnce('cadence');
  await jobs.runOnce('cadence');
  assert.equal(started, 1, 'the overlapping pass returned without asking the service again');
  release();
  await first;
  assert.equal(heartbeat.seen.length, 1);
});

test('the timer is not armed at all when the jobs are switched off', () => {
  process.env.DISABLE_FOLLOW_UP_JOBS = 'true';
  const jobs = new VisitFollowUpJobs({ sendDue: async () => ({ checked: 0, sent: 0, skipped: 0 }) }, beats());
  jobs.onModuleInit();
  assert.equal(jobs.timer, undefined);
  assert.equal(jobs.bootTimer, undefined);
  delete process.env.DISABLE_FOLLOW_UP_JOBS;
});

test('the timers are cleared when the module goes down', () => {
  process.env.FOLLOW_UP_INTERVAL_MS = '600000';
  process.env.FOLLOW_UP_BOOT_DELAY_MS = '600000';
  const jobs = new VisitFollowUpJobs({ sendDue: async () => ({ checked: 0, sent: 0, skipped: 0 }) }, beats());
  jobs.onModuleInit();
  assert.ok(jobs.timer);
  assert.ok(jobs.bootTimer);
  jobs.onModuleDestroy();
  assert.equal(jobs.timer.hasRef?.() ?? false, false);
  delete process.env.FOLLOW_UP_INTERVAL_MS;
  delete process.env.FOLLOW_UP_BOOT_DELAY_MS;
});
