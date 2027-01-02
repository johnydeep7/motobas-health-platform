// «الاحتفاظ بالبيانات»: الحساب نفسه (٢٤ شهر تقويمي، والحدّ)، والمفتاح اللي بيقفل الحذف، والنبضة اللي بتظهر في لوحة الإدارة.
// القاعدة اللي بيتأكد منها الملف ده: المدة شهر تقويمي مش عدد أيام، ومفيش حذف غير بالمفتاح، والحدّ نفسه مش "أقدم من".
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETENTION_MONTHS,
  appointmentOf,
  monthsBefore,
  retentionCutoff,
  retentionDeletionEnabled,
} from '../dist/retention/retention.policy.js';
import { RetentionJobs, beat, describe } from '../dist/retention/retention.jobs.js';

const iso = (d) => d.toISOString();

test('the period is the one the published policy states', () => {
  assert.equal(RETENTION_MONTHS, 24);
});

test('24 months back is the same instant two calendar years earlier', () => {
  assert.equal(iso(retentionCutoff(new Date('2026-12-29T22:00:00.000Z'))), '2024-12-29T22:00:00.000Z');
  assert.equal(iso(retentionCutoff(new Date('2027-01-01T00:00:00.000Z'))), '2025-01-01T00:00:00.000Z');
});

test('29 February lands on the last day of a month that has no 29th, and never rolls into March', () => {
  assert.equal(iso(monthsBefore(new Date('2028-02-29T08:30:00.000Z'), 24)), '2026-02-28T08:30:00.000Z');
  assert.equal(iso(monthsBefore(new Date('2026-03-31T00:00:00.000Z'), 1)), '2026-02-28T00:00:00.000Z');
  assert.equal(iso(monthsBefore(new Date('2026-05-31T12:00:00.000Z'), 3)), '2026-02-28T12:00:00.000Z');
});

test('the age is taken from the appointment: confirmed, else requested, else the moment the request was made', () => {
  const confirmed = new Date('2024-11-01T09:00:00.000Z');
  const preferred = new Date('2024-11-02T09:00:00.000Z');
  const created = new Date('2024-10-30T09:00:00.000Z');
  assert.equal(iso(appointmentOf({ confirmedStartAt: confirmed, preferredStartAt: preferred, createdAt: created })), iso(confirmed));
  assert.equal(iso(appointmentOf({ confirmedStartAt: null, preferredStartAt: preferred, createdAt: created })), iso(preferred));
  assert.equal(iso(appointmentOf({ confirmedStartAt: null, preferredStartAt: null, createdAt: created })), iso(created));
});

test('deletion runs unless somebody says otherwise: only the exact string false closes it', () => {
  assert.equal(retentionDeletionEnabled({}), true, 'unset is the state the published policy needs');
  assert.equal(retentionDeletionEnabled({ RETENTION_DELETE_ENABLED: '' }), true);
  assert.equal(retentionDeletionEnabled({ RETENTION_DELETE_ENABLED: 'true' }), true);
  assert.equal(retentionDeletionEnabled({ RETENTION_DELETE_ENABLED: '1' }), true);
  assert.equal(retentionDeletionEnabled({ RETENTION_DELETE_ENABLED: 'false' }), false);
  assert.equal(retentionDeletionEnabled({ RETENTION_DELETE_ENABLED: ' FALSE ' }), false);
});

/** When the fake audit log says the notice was written; null means "just now". */
// The gate reads its clock from the audit log, which outlives the process, so the fake below is shared by the three
// passes this test runs: one notice, then a wait, then the deletion it announced.
let audit = [];

const messageRun = (over = {}) => ({
  messages: 0,
  contact: 0,
  partner: 0,
  claims: 0,
  unanswered: 0,
  undecidedClaims: 0,
  oldest: null,
  mode: 'dry-run',
  deletedMessages: 0,
  deletedClaims: 0,
  batches: 0,
  ...over,
});

const accountRun = (over = {}) => ({
  accounts: 0,
  memberships: 0,
  heldPatientAccounts: 0,
  heldOwnerAccounts: 0,
  oldest: null,
  mode: 'dry-run',
  deletedAccounts: 0,
  failedAccounts: 0,
  batches: 0,
  ...over,
});

const run = (over = {}) => ({
  bookings: 3,
  visitNotes: 1,
  attachments: 2,
  attachmentsWithBytes: 2,
  oldest: '2024-12-01T09:00:00.000Z',
  newest: '2024-12-29T09:00:00.000Z',
  profilesLeftBehind: 1,
  keptForMoney: 2,
  truncated: false,
  mode: 'dry-run',
  deletedBookings: 0,
  deletedAttachments: 0,
  failedBookings: 0,
  batches: 0,
  ...over,
});

test('the log line for a dry run says plainly that nothing was deleted', () => {
  const line = describe(run());
  assert.match(line, /mode=dry-run/);
  assert.match(line, /nothing deleted/);
  assert.match(line, /kept-for-money 2/);
});

test('the log line for a delete pass carries the counts it deleted', () => {
  const line = describe(run({ mode: 'delete', deletedBookings: 3, deletedAttachments: 2, batches: 1 }));
  assert.match(line, /deleted 3 bookings and 2 files in 1 batches/);
});

test('the heartbeat note carries the counts and the oldest date, so the panel shows the number without a log', () => {
  assert.equal(beat(run()), 'dry-run: 3 bookings, 1 notes, 2 files, oldest 2024-12-01');
  assert.equal(
    beat(run({ mode: 'delete', deletedBookings: 3, deletedAttachments: 2 })),
    'delete: 3 bookings, 2 files, failed 0, oldest 2024-12-01',
  );
  assert.equal(beat(run({ oldest: null })), 'dry-run: 3 bookings, 1 notes, 2 files');
});

/** The job with a service that answers at once, so the questions here are about the switch and the beat, not the table. */
function jobsWith(answer, seen = []) {
  const service = {
    calls: [],
    async run(options) {
      this.calls.push(options);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  const heartbeat = { seen, beat: (name, ok, note) => seen.push({ name, ok, note }) };
  // The other two rules answer with nothing past their periods, so these questions stay about the switch and the beat.
  const failure = answer instanceof Error ? answer : null;
  const messages = {
    async run() {
      if (failure) throw failure;
      return messageRun();
    },
  };
  const accounts = {
    async run() {
      if (failure) throw failure;
      return accountRun();
    },
  };
  // The gate reads its clock from the audit log and tells the owner on his phone; both are faked here.
  const prisma = {
    auditLog: {
      findFirst: async ({ where }) => {
        const rows = audit.filter((row) => row.action === where.action);
        return rows.length ? rows[rows.length - 1] : null;
      },
      create: async ({ data }) => {
        audit.push({ ...data, createdAt: new Date() });
        return data;
      },
    },
  };
  const pushes = [];
  const push = { notify: async (title, body) => pushes.push({ title, body }) };
  return {
    jobs: new RetentionJobs(service, messages, accounts, heartbeat, prisma, push),
    service,
    seen,
    audit,
    pushes,
  };
}

test('with the switch closed the job asks for a dry run and beats green', async () => {
  process.env.RETENTION_DELETE_ENABLED = 'false';
  const { jobs, service, seen } = jobsWith(run());
  await jobs.runOnce('boot');
  assert.deepEqual(service.calls, [{ delete: false }]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].name, 'data-retention');
  assert.equal(seen[0].ok, true);
  assert.match(seen[0].note, /^dry-run:/);
});

test('with the switch open the job counts first, and deletes only after the notice has stood its week', async () => {
  process.env.RETENTION_DELETE_ENABLED = 'true';
  audit = [];
  try {
    // First pass: something is past its line and no notice has gone yet. It counts, it tells him, and it waits.
    const first = jobsWith(run({ mode: 'delete' }));
    await first.jobs.runOnce('cadence');
    assert.deepEqual(first.service.calls, [{ delete: false }]);
    assert.equal(first.pushes.length, 1);
    assert.match(first.pushes[0].title, /٧ أيام/);
    assert.equal(first.audit.length, 1);
    assert.equal(first.audit[0].action, 'RETENTION_DELETION_NOTICE');

    // Second pass, a day later: still waiting.
    audit[0].createdAt = new Date(Date.now() - 86_400_000);
    const second = jobsWith(run({ mode: 'delete' }));
    await second.jobs.runOnce('cadence');
    assert.deepEqual(second.service.calls, [{ delete: false }]);
    assert.equal(second.pushes.length, 0, 'one notice, not one a pass');

    // Third pass, eight days after the notice: the deletion runs and he hears what went.
    audit[0].createdAt = new Date(Date.now() - 8 * 86_400_000);
    const third = jobsWith(run({ mode: 'delete' }));
    await third.jobs.runOnce('cadence');
    assert.deepEqual(third.service.calls, [{ delete: false }, { delete: true }]);
    assert.equal(third.audit.at(-1).action, 'RETENTION_DELETION_DONE');
    assert.equal(third.pushes.at(-1).title, 'حذف الاحتفاظ تم');
  } finally {
    delete process.env.RETENTION_DELETE_ENABLED;
    audit = [];
  }
});

test('a failing pass beats red, says why, and never throws into the timer', async () => {
  const { jobs, seen } = jobsWith(new Error('database is asleep'));
  await jobs.runOnce('cadence');
  assert.deepEqual(seen, [{ name: 'data-retention', ok: false, note: 'database is asleep' }]);
});

test('two passes do not overlap: the second returns while the first is still counting', async () => {
  let release;
  const service = {
    calls: 0,
    async run() {
      this.calls++;
      await new Promise((resolve) => (release = resolve));
      return run();
    },
  };
  const seen = [];
  const jobs = new RetentionJobs(
    service,
    {
      async run() {
        return messageRun();
      },
    },
    {
      async run() {
        return accountRun();
      },
    },
    { seen, beat: (name, ok, note) => seen.push({ name, ok, note }) },
    { auditLog: { findFirst: async () => null, create: async () => ({}) } },
    { notify: async () => undefined },
  );
  const first = jobs.runOnce('cadence');
  await jobs.runOnce('cadence');
  assert.equal(service.calls, 1);
  release();
  await first;
  assert.equal(seen.length, 1);
});
