// «الاستهلاك»: كل مؤقّت بيضرب الداتابيز لازم يكون ٥ دقايق أو أكتر، وإلا الـcompute بتاع Neon المجاني مينامش أبدًا.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OutboxDispatcher } from '../dist/messaging/outbox.dispatcher.js';
import { WaitlistJobs } from '../dist/waitlist/waitlist.jobs.js';

const FIVE_MINUTES = 5 * 60_000;

function captureInterval(run) {
  const original = globalThis.setInterval;
  const delays = [];
  globalThis.setInterval = (fn, delay) => {
    delays.push(delay);
    return { unref() {} };
  };
  try {
    run();
  } finally {
    globalThis.setInterval = original;
  }
  return delays;
}

test('the outbox dispatcher polls the database no faster than every five minutes by default', () => {
  const previous = process.env.OUTBOX_INTERVAL_MS;
  delete process.env.OUTBOX_INTERVAL_MS;
  try {
    const dispatcher = new OutboxDispatcher({}, { canDeliver: false }, {}, { beat() {} }, {}, { enabled: false, ready: false });
    const delays = captureInterval(() => dispatcher.onModuleInit());
    assert.deepEqual(delays, [FIVE_MINUTES]);
  } finally {
    if (previous !== undefined) process.env.OUTBOX_INTERVAL_MS = previous;
  }
});

test('the waitlist sweep polls the database no faster than every five minutes by default', () => {
  const previous = process.env.WAITLIST_INTERVAL_MS;
  delete process.env.WAITLIST_INTERVAL_MS;
  try {
    const jobs = new WaitlistJobs({ sweep: async () => ({ expired: 0, offered: 0 }) }, { beat() {} });
    const delays = captureInterval(() => jobs.onModuleInit());
    assert.deepEqual(delays, [FIVE_MINUTES]);
  } finally {
    if (previous !== undefined) process.env.WAITLIST_INTERVAL_MS = previous;
  }
});
