// «الاحتفاظ بالبيانات»: المدّتين التانيتين في نص السياسة — ١٢ شهر للرسائل من آخر رد، و٩٠ يوم للحساب من آخر إيقاف.
// القاعدة اللي بيتأكد منها الملف ده: المدة من النص المنشور بالحرف، والحدّ نفسه لسه جوه المدة، ومفيش حذف من غير مفتاح.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETENTION_ACCOUNT_DAYS,
  RETENTION_MESSAGE_MONTHS,
  accountsCutoff,
  accountsPastRetention,
  claimsPastRetention,
  daysBefore,
  endedMembership,
  heldPatientAccountsPastRetention,
  messagesCutoff,
  messagesPastRetention,
  undatedOwnerAccounts,
} from '../dist/retention/retention.policy.js';
import { beat, describeAccounts, describeMessages } from '../dist/retention/retention.jobs.js';

const iso = (d) => d.toISOString();

test('the two periods are the ones the published policy states', () => {
  assert.equal(RETENTION_MESSAGE_MONTHS, 12);
  assert.equal(RETENTION_ACCOUNT_DAYS, 90);
});

test('12 months back is the same instant a calendar year earlier', () => {
  assert.equal(iso(messagesCutoff(new Date('2026-12-29T22:00:00.000Z'))), '2025-12-29T22:00:00.000Z');
  assert.equal(iso(messagesCutoff(new Date('2027-01-15T00:00:00.000Z'))), '2026-01-15T00:00:00.000Z');
});

test('29 February lands on the last day of a month that has no 29th, and never rolls into March', () => {
  assert.equal(iso(messagesCutoff(new Date('2028-02-29T08:30:00.000Z'))), '2027-02-28T08:30:00.000Z');
});

test('90 days back is exactly 90 days, to the millisecond', () => {
  assert.equal(iso(accountsCutoff(new Date('2026-12-29T22:00:00.000Z'))), '2026-09-30T22:00:00.000Z');
  assert.equal(iso(daysBefore(new Date('2026-03-31T00:00:00.000Z'), 90)), '2025-12-31T00:00:00.000Z');
});

test('a message is aged from its reply, and from the moment it arrived when nobody replied', () => {
  // What the queries say, not what a comment says: `lt` and never `lte`, so a row exactly at the cutoff stays inside.
  const cutoff = new Date('2026-01-01T00:00:00.000Z');
  assert.deepEqual(messagesPastRetention(cutoff), {
    OR: [{ answeredAt: { lt: cutoff } }, { answeredAt: null, createdAt: { lt: cutoff } }],
  });
  assert.deepEqual(claimsPastRetention(cutoff), {
    OR: [{ decidedAt: { lt: cutoff } }, { decidedAt: null, createdAt: { lt: cutoff } }],
  });
});

test('access ends by a revocation or by a suspension, and both are aged from their own instant', () => {
  const cutoff = new Date('2026-09-30T22:00:00.000Z');
  assert.deepEqual(endedMembership(cutoff), {
    OR: [
      { status: 'REVOKED', revokedAt: { not: null, lt: cutoff } },
      { organization: { verificationStatus: 'SUSPENDED', suspendedAt: { not: null, lt: cutoff } } },
    ],
  });
});

test('an account is past the period only when every membership ended before the cutoff, and it is not a patient account', () => {
  const cutoff = new Date('2026-09-30T22:00:00.000Z');
  const ended = endedMembership(cutoff);
  assert.deepEqual(accountsPastRetention(cutoff), {
    memberships: { some: {}, every: ended },
    patientAccount: { is: null },
  });
  // The two kinds held back on purpose are their own queries, so the numbers can name them.
  assert.deepEqual(heldPatientAccountsPastRetention(cutoff), {
    memberships: { some: {}, every: ended },
    patientAccount: { isNot: null },
  });
  assert.deepEqual(undatedOwnerAccounts(), {
    memberships: { some: { role: 'OWNER', organization: { verificationStatus: 'SUSPENDED', suspendedAt: null } } },
    patientAccount: { is: null },
  });
});

const messagesRun = (over = {}) => ({
  messages: 4,
  contact: 3,
  partner: 1,
  claims: 2,
  unanswered: 7,
  undecidedClaims: 1,
  oldest: '2025-12-01T09:00:00.000Z',
  mode: 'dry-run',
  deletedMessages: 0,
  deletedClaims: 0,
  batches: 0,
  ...over,
});

const accountsRun = (over = {}) => ({
  accounts: 2,
  memberships: 3,
  heldPatientAccounts: 1,
  heldOwnerAccounts: 4,
  oldest: '2026-09-01T09:00:00.000Z',
  mode: 'dry-run',
  deletedAccounts: 0,
  failedAccounts: 0,
  batches: 0,
  ...over,
});

test('the messages log line says how many rows had no reply, since those are aged from arrival', () => {
  const line = describeMessages(messagesRun());
  assert.match(line, /mode=dry-run/);
  assert.match(line, /messages 4 \(contact 3, partner 1\)/);
  assert.match(line, /no-reply-aged 7 messages and 1 claims/);
  assert.match(line, /nothing deleted/);
});

test('the accounts log line names the accounts held back on purpose', () => {
  const line = describeAccounts(accountsRun({ mode: 'delete', deletedAccounts: 2, batches: 1 }));
  assert.match(line, /deleted 2 accounts in 1 batches/);
  assert.match(line, /held-patient 1, held-owner 4/);
});

test('the heartbeat note carries all three rules, and the accounts held back, in one line', () => {
  const bookings = {
    bookings: 0,
    visitNotes: 0,
    attachments: 0,
    attachmentsWithBytes: 0,
    oldest: null,
    newest: null,
    profilesLeftBehind: 0,
    keptForMoney: 0,
    truncated: false,
    mode: 'dry-run',
    deletedBookings: 0,
    deletedAttachments: 0,
    failedBookings: 0,
    batches: 0,
  };
  const note = beat(bookings, messagesRun(), accountsRun());
  assert.equal(
    note,
    'dry-run: 0 bookings, 0 notes, 0 files, 4 messages, 2 claims, 2 accounts, held-patient 1, held-owner 4, oldest 2025-12-01',
  );
  assert.ok(note.length <= 200, 'the heartbeat keeps its note short enough for the panel');
});

test('a rule that failed is on the note, and a pass where everything failed says why', () => {
  const bookings = { ...messagesRun({ mode: 'dry-run' }), bookings: 0, visitNotes: 0, attachments: 0 };
  assert.match(beat(bookings, messagesRun(), accountsRun(), ['accounts: connection refused']), /failed 1/);
  assert.equal(beat(null, null, null, ['accounts: connection refused']), 'connection refused');
});
