// «الاحتفاظ بالبيانات»: المدّتين التانيتين في نص السياسة — ١٢ شهر للرسائل من آخر رد، و٩٠ يوم للحساب من آخر إيقاف.
// القاعدة اللي بيتأكد منها الملف ده: المدة من النص المنشور بالحرف، والحدّ نفسه لسه جوه المدة، ومفيش حذف من غير مفتاح.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETENTION_ACCOUNT_DAYS,
  RETENTION_MESSAGE_MONTHS,
  accountsCutoff,
  accountsPastRetention,
  daysBefore,
  decidedClaimsPastRetention,
  messagesCutoff,
  repliedMessagesPastRetention,
  revokedAccountsPastRetention,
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

test('the boundary is strict: a row exactly at the cutoff is still inside its period', () => {
  // What the queries say, not what a comment says: `lt` and never `lte`.
  assert.deepEqual(repliedMessagesPastRetention(new Date('2026-01-01T00:00:00.000Z')), {
    answeredAt: { lt: new Date('2026-01-01T00:00:00.000Z') },
  });
  assert.deepEqual(decidedClaimsPastRetention(new Date('2026-01-01T00:00:00.000Z')), {
    decidedAt: { lt: new Date('2026-01-01T00:00:00.000Z') },
  });
});

test('an account is past the period only when every membership was revoked before the cutoff', () => {
  const cutoff = new Date('2026-09-30T22:00:00.000Z');
  const revoked = revokedAccountsPastRetention(cutoff);
  assert.deepEqual(revoked, { memberships: { some: {}, every: { status: 'REVOKED', revokedAt: { lt: cutoff } } } });
  // The rule that deletes also refuses an owner account and an account that is a patient's own.
  assert.deepEqual(accountsPastRetention(cutoff), {
    memberships: { some: {}, every: { status: 'REVOKED', revokedAt: { lt: cutoff } } },
    patientAccount: { is: null },
    NOT: { memberships: { some: { role: 'OWNER' } } },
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

test('the messages log line names the rows it keeps because nobody replied', () => {
  const line = describeMessages(messagesRun());
  assert.match(line, /mode=dry-run/);
  assert.match(line, /messages 4 \(contact 3, partner 1\)/);
  assert.match(line, /no-reply-kept 7 messages and 1 claims/);
  assert.match(line, /nothing deleted/);
});

test('the accounts log line names the accounts held back on purpose', () => {
  const line = describeAccounts(accountsRun({ mode: 'delete', deletedAccounts: 2, batches: 1 }));
  assert.match(line, /deleted 2 accounts in 1 batches/);
  assert.match(line, /held-patient 1, held-owner 4/);
});

test('the heartbeat note carries all three rules in one line', () => {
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
  assert.equal(note, 'dry-run: 0 bookings, 0 notes, 0 files, 4 messages, 2 claims, 2 accounts, oldest 2025-12-01');
  assert.ok(note.length <= 200, 'the heartbeat keeps its note short enough for the panel');
});

test('a rule that failed is on the note, and a pass where everything failed says why', () => {
  const bookings = { ...messagesRun({ mode: 'dry-run' }), bookings: 0, visitNotes: 0, attachments: 0 };
  assert.match(beat(bookings, messagesRun(), accountsRun(), ['accounts: connection refused']), /failed 1/);
  assert.equal(beat(null, null, null, ['accounts: connection refused']), 'connection refused');
});
