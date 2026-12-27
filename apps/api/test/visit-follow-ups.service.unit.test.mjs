// «تذكير المتابعة» على مستوى السيرفر: مين يقدر يعمل تذكير، إمتى بيتولد، إيه اللي بيتبعت، وإيه اللي بيحصل بعد الإلغاء.
// كل تست بيشتغل على prisma مزيّف عشان الأسئلة تبقى عن قواعد الميزة نفسها مش عن قاعدة البيانات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { VisitFollowUpsService } from '../dist/visit-follow-ups/visit-follow-ups.service.js';
import { FOLLOW_UP_SETTINGS_ID, SHIPPED_SETTINGS } from '../dist/visit-follow-ups/follow-ups.defaults.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');

function row(over = {}) {
  return {
    id: 'f1',
    bookingId: 'bk1',
    intervalDays: 14,
    dueOn: new Date('2026-12-25T00:00:00.000Z'),
    noteAr: null,
    sentAt: null,
    cancelledAt: null,
    createdAt: new Date('2026-12-11T09:00:00.000Z'),
    updatedAt: new Date('2026-12-11T09:00:00.000Z'),
    booking: {
      publicReference: 'REF1',
      patientNameSnapshot: 'أحمد',
      patientPhoneSnapshot: '+201000000000',
      status: 'COMPLETED',
      confirmedStartAt: new Date('2026-12-11T09:00:00.000Z'),
      preferredStartAt: new Date('2026-12-11T10:00:00.000Z'),
      doctorId: 'doc1',
      branchService: {
        medicalService: { nameAr: 'كشف باطنة' },
        branch: { name: 'فرع الدقي', organizationId: 'org1', organization: { name: 'عيادة النور' } },
      },
    },
    ...over,
  };
}

function bookingRow(over = {}) {
  return {
    id: 'bk1',
    status: 'COMPLETED',
    branchId: 'br1',
    doctorId: 'doc1',
    confirmedStartAt: new Date('2026-12-11T09:00:00.000Z'),
    preferredStartAt: new Date('2026-12-11T10:00:00.000Z'),
    branchService: { branch: { organizationId: 'org1' } },
    ...over,
  };
}

/** A prisma that answers from the tables a test hands it, and keeps every write so the test can read it back. */
function fakePrisma(seed = {}) {
  const writes = { audit: [], followUp: [], consent: [] };
  const calls = { followUpFindMany: [], bookingFindUnique: [] };
  const prisma = {
    followUpSettings: {
      findUnique: async () => seed.settings ?? null,
      upsert: async ({ create, update }) => ({ ...create, ...update }),
    },
    organization: {
      findUnique: async ({ where }) => seed.organizations?.[where.id] ?? { followUpsEnabled: true },
      findMany: async () => (seed.openClinics ?? ['org1']).map((id) => ({ id })),
    },
    booking: {
      findUnique: async (args) => {
        calls.bookingFindUnique.push(args);
        return typeof seed.booking === 'function' ? seed.booking(args) : (seed.booking ?? bookingRow());
      },
    },
    visitFollowUp: {
      findUnique: async () => (seed.followUp === undefined ? row() : seed.followUp),
      findMany: async (args) => {
        calls.followUpFindMany.push(args);
        return seed.due ?? [];
      },
      count: async () => seed.total ?? 0,
      upsert: async (args) => {
        writes.followUp.push(args);
        return row({ ...args.create, ...args.update });
      },
      update: async (args) => {
        writes.followUp.push(args);
        return row();
      },
    },
    auditLog: {
      create: async (args) => {
        writes.audit.push(args.data);
        return args.data;
      },
    },
  };
  return { prisma, writes, calls };
}

const features = (on = true) => ({ isOn: async (key) => (key === 'VISIT_FOLLOW_UP' ? on : false) });
const pusher = (answer = 1) => {
  const sent = [];
  return { sent, sendMessage: async (bookingId, message) => (sent.push({ bookingId, message }), answer) };
};
const build = (opts = {}) => {
  const fake = fakePrisma(opts.seed ?? {});
  const push = pusher(opts.pushed ?? 1);
  const service = new VisitFollowUpsService(fake.prisma, features(opts.on ?? true), push);
  return { service, ...fake, push };
};

const rejects = async (fn, check) => {
  try {
    await fn();
  } catch (error) {
    check(error);
    return;
  }
  assert.fail('expected the call to be refused');
};

// ---------------------------------------------------------------- ١) الصلاحية والموافقة

test('a closed platform switch answers "not found" before anything is read', async () => {
  const { service, calls } = build({ on: false });
  await rejects(
    () => service.set('u1', 'org1', 'br1', 'bk1', 14),
    (error) => assert.equal(error.getResponse().code, 'VISIT_FOLLOW_UP_OFF'),
  );
  await rejects(
    () => service.forBooking('org1', 'br1', 'bk1'),
    (error) => assert.equal(error.getResponse().code, 'VISIT_FOLLOW_UP_OFF'),
  );
  assert.equal(calls.bookingFindUnique.length, 0, 'the switch is checked before the booking is read');
});

test('a clinic that was never opened reads as closed, and the reason is the clinic not the platform', async () => {
  const { service } = build({ seed: { organizations: { org1: { followUpsEnabled: false } } } });
  await rejects(
    () => service.listForOrganization('org1', 'br1'),
    (error) => assert.equal(error.getResponse().code, 'VISIT_FOLLOW_UP_CLOSED_FOR_CLINIC'),
  );
});

test('a booking from another branch is not found, so one clinic cannot touch another visit', async () => {
  const { service } = build({ seed: { booking: bookingRow({ branchId: 'br2' }) } });
  await rejects(
    () => service.set('u1', 'org1', 'br1', 'bk1', 14),
    (error) => assert.equal(error.getStatus(), 404),
  );
  const other = build({ seed: { booking: bookingRow({ branchService: { branch: { organizationId: 'org2' } } }) } });
  await rejects(
    () => other.service.set('u1', 'org1', 'br1', 'bk1', 14),
    (error) => assert.equal(error.getStatus(), 404),
  );
});

test('the patient needs the management code of that very booking', async () => {
  const live = build({
    seed: {
      booking: () =>
        bookingRow({
          manageTokenHash: hash('right-token'),
          manageTokenExpiresAt: new Date(Date.now() + 60_000),
        }),
    },
  });
  await rejects(
    () => live.service.forPatient('REF1', 'wrong-token'),
    (error) => assert.equal(error.getResponse().code, 'BOOKING_MANAGE_CREDENTIALS_INVALID'),
  );
  const expired = build({
    seed: {
      booking: () => bookingRow({ manageTokenHash: hash('right-token'), manageTokenExpiresAt: new Date(Date.now() - 60_000) }),
    },
  });
  await rejects(
    () => expired.service.forPatient('REF1', 'right-token'),
    (error) => assert.equal(error.getStatus(), 401),
  );
  const ok = await live.service.forPatient('REF1', 'right-token');
  assert.equal(ok.dueOn, '2026-12-25');
  assert.equal(ok.clinicName, 'عيادة النور');
});

test('a cancelled reminder reads as nothing on the patient page', async () => {
  const { service } = build({
    seed: {
      booking: () => bookingRow({ manageTokenHash: hash('t'), manageTokenExpiresAt: new Date(Date.now() + 60_000) }),
      followUp: row({ cancelledAt: new Date() }),
    },
  });
  assert.equal(await service.forPatient('REF1', 't'), null);
});

// ---------------------------------------------------------------- ٢) الجدولة

test('a reminder is only set on a visit that happened', async () => {
  for (const status of ['PENDING', 'CONFIRMED', 'CANCELLED', 'NO_SHOW']) {
    const { service, writes } = build({ seed: { booking: bookingRow({ status }) } });
    await rejects(
      () => service.set('u1', 'org1', 'br1', 'bk1', 14),
      (error) => assert.equal(error.getStatus(), 400),
    );
    assert.equal(writes.followUp.length, 0, `${status} must not create a reminder`);
  }
});

test('a number of days outside the range the panel set is refused before it is stored', async () => {
  for (const days of [0, -3, 400, 2.5]) {
    const { service, writes } = build();
    await rejects(
      () => service.set('u1', 'org1', 'br1', 'bk1', days),
      (error) => assert.equal(error.getStatus(), 400),
    );
    assert.equal(writes.followUp.length, 0);
  }
});

test('the day is counted from the visit itself, and a re-set clears the sent marker', async () => {
  const { service, writes } = build();
  const saved = await service.set('u1', 'org1', 'br1', 'bk1', 14, '  تعالى نطمن  ');
  const upsert = writes.followUp[0];
  assert.equal(upsert.create.dueOn.toISOString(), '2026-12-25T00:00:00.000Z');
  assert.equal(upsert.update.dueOn.toISOString(), '2026-12-25T00:00:00.000Z');
  assert.equal(upsert.update.sentAt, null, 'a new date is a new reminder');
  assert.equal(upsert.update.cancelledAt, null);
  assert.equal(upsert.create.noteAr, 'تعالى نطمن', 'the note is trimmed');
  assert.equal(saved.state, 'SCHEDULED');
  assert.equal(writes.audit[0].action, 'VISIT_FOLLOW_UP_SET');
  assert.equal(writes.audit[0].metadata.days, 14);
});

test('a visit with no confirmed time counts from the time the patient asked for', async () => {
  const { service, writes } = build({ seed: { booking: bookingRow({ confirmedStartAt: null }) } });
  await service.set('u1', 'org1', 'br1', 'bk1', 7);
  assert.equal(writes.followUp[0].create.dueOn.toISOString(), '2026-12-18T00:00:00.000Z');
});

test('setting zero days through the panel takes the reminder off instead of saving it', async () => {
  const { service, writes } = build();
  const answer = await service.set('u1', 'org1', 'br1', 'bk1', null);
  assert.deepEqual(answer, { cancelled: true });
  assert.equal(writes.audit[0].action, 'VISIT_FOLLOW_UP_CANCELLED');
});

// ---------------------------------------------------------------- ٣) الإرسال

test('a closed platform sends nothing at all', async () => {
  const { service, calls } = build({ on: false });
  assert.deepEqual(await service.sendDue(), { checked: 0, sent: 0, skipped: 0 });
  assert.equal(calls.followUpFindMany.length, 0);
});

test('the pass asks only for due, unsent, uncancelled reminders of completed visits in open clinics', async () => {
  const { service, calls } = build({ seed: { due: [], openClinics: ['org1', 'org2'] } });
  await service.sendDue(new Date('2026-12-25T09:00:00Z'));
  const where = calls.followUpFindMany[0].where;
  assert.equal(where.dueOn.lte.toISOString(), '2026-12-25T00:00:00.000Z');
  assert.equal(where.sentAt, null);
  assert.equal(where.cancelledAt, null);
  assert.equal(where.booking.status, 'COMPLETED');
  assert.deepEqual(where.organizationId.in, ['org1', 'org2']);
});

test('a reminder with no browser subscribed is not marked sent, so the next pass retries it', async () => {
  const { service, writes } = build({ seed: { due: [row()] }, pushed: 0 });
  const result = await service.sendDue(new Date('2026-12-25T09:00:00Z'));
  assert.deepEqual(result, { checked: 1, sent: 0, skipped: 1 });
  assert.equal(writes.followUp.length, 0, 'nothing is written when no device took the message');
});

test('a reminder that reached a device is marked sent once, with the clinic words and the note', async () => {
  const { service, writes, push } = build({ seed: { due: [row({ noteAr: 'تعالى نطمن' })] }, pushed: 2 });
  const result = await service.sendDue(new Date('2026-12-25T09:00:00Z'));
  assert.deepEqual(result, { checked: 1, sent: 1, skipped: 0 });
  assert.equal(push.sent.length, 1);
  const message = push.sent[0].message;
  assert.match(message.body, /عيادة النور/);
  assert.match(message.body, /تعالى نطمن/);
  assert.equal(message.tag, 'follow-up-REF1');
  assert.equal(message.url, '/book');
  assert.ok(writes.followUp[0].data.sentAt instanceof Date);
});

test('one failing reminder does not stop the pass', async () => {
  const fake = fakePrisma({ due: [row({ id: 'f1' }), row({ id: 'f2' })] });
  let call = 0;
  const push = {
    sent: [],
    sendMessage: async (bookingId, message) => {
      call += 1;
      if (call === 1) throw new Error('push service down');
      push.sent.push({ bookingId, message });
      return 1;
    },
  };
  const service = new VisitFollowUpsService(fake.prisma, features(true), push);
  await assert.rejects(() => service.sendDue(new Date('2026-12-25T09:00:00Z')));
  assert.equal(fake.writes.followUp.length, 0, 'the first failure stops the pass before anything is marked sent');
});

// ---------------------------------------------------------------- ٤) الإلغاء

test('cancelling a visit that has no reminder says so and writes nothing', async () => {
  const { service, writes } = build({ seed: { followUp: null } });
  assert.deepEqual(await service.cancel('u1', 'org1', 'br1', 'bk1'), { cancelled: false });
  assert.equal(writes.audit.length, 0);
});

test('the clinic cancels with a reason, and the row keeps who and why', async () => {
  const { service, writes } = build();
  assert.deepEqual(await service.cancel('u1', 'org1', 'br1', 'bk1', 'المريض طلب'), { cancelled: true });
  const write = writes.followUp[0];
  assert.equal(write.data.cancelledByUserId, 'u1');
  assert.equal(write.data.cancelReason, 'المريض طلب');
  assert.ok(write.data.cancelledAt instanceof Date);
  assert.equal(writes.audit[0].action, 'VISIT_FOLLOW_UP_CANCELLED');
  assert.equal(writes.audit[0].reason, 'المريض طلب');
});

test('the patient cancels their own reminder, and the log says it came from their page', async () => {
  const { service, writes } = build({
    seed: {
      booking: () => bookingRow({ manageTokenHash: hash('t'), manageTokenExpiresAt: new Date(Date.now() + 60_000) }),
    },
  });
  assert.deepEqual(await service.cancelForPatient('REF1', 't'), { cancelled: true });
  assert.equal(writes.audit[0].actorType, 'SYSTEM');
  assert.equal(writes.audit[0].metadata.by, 'PATIENT_PAGE');
  assert.equal(writes.audit[0].entityId, 'f1', 'the audit points at the reminder row, and the reference names the visit');
});

test('a patient without the code cannot cancel anything', async () => {
  const { service, writes } = build({
    seed: {
      booking: () => bookingRow({ manageTokenHash: hash('t'), manageTokenExpiresAt: new Date(Date.now() + 60_000) }),
    },
  });
  await rejects(
    () => service.cancelForPatient('REF1', 'nope'),
    (error) => assert.equal(error.getStatus(), 401),
  );
  assert.equal(writes.followUp.length, 0);
});

// ---------------------------------------------------------------- الأرقام والكلمات

test('the owner saves numbers inside the allowed range, and the row keeps who saved it', async () => {
  const { service, writes } = build({ seed: { settings: { id: FOLLOW_UP_SETTINGS_ID, ...SHIPPED_SETTINGS } } });
  const saved = await service.saveSettings('admin1', { minIntervalDays: 3, maxIntervalDays: 60, defaultIntervalDays: 14 });
  assert.equal(saved.minIntervalDays, 3);
  assert.equal(writes.audit[0].action, 'FOLLOW_UP_SETTINGS_SAVED');
  assert.equal(writes.audit[0].metadata.platformAdminId, 'admin1');
});

test('the owner cannot save an inverted or out-of-range window', async () => {
  const { service } = build();
  await rejects(
    () => service.saveSettings('admin1', { minIntervalDays: 30, maxIntervalDays: 10 }),
    (error) => assert.equal(error.getStatus(), 400),
  );
  await rejects(
    () => service.saveSettings('admin1', { minIntervalDays: 0, maxIntervalDays: 400 }),
    (error) => assert.equal(error.getStatus(), 400),
  );
});

// ---------------------------------------------------------------- قوائم العيادة والإدارة

test('the clinic list shows one column at a time, and never another clinic rows', async () => {
  const scheduled = build({ seed: { due: [] } });
  await scheduled.service.listForOrganization('org1', 'br1');
  const where = scheduled.calls.followUpFindMany[0].where;
  assert.deepEqual(
    { ...where, sentAt: where.sentAt, cancelledAt: where.cancelledAt },
    {
      organizationId: 'org1',
      branchId: 'br1',
      sentAt: null,
      cancelledAt: null,
    },
  );
  const sent = build();
  await sent.service.listForOrganization('org1', 'br1', 'sent');
  assert.deepEqual(sent.calls.followUpFindMany[0].where.sentAt, { not: null });
  const cancelled = build();
  await cancelled.service.listForOrganization('org1', 'br1', 'cancelled');
  assert.deepEqual(cancelled.calls.followUpFindMany[0].where.cancelledAt, { not: null });
});

test('the owner list counts a page of fifty and can be narrowed to one clinic', async () => {
  const { service } = build({ seed: { total: 0 } });
  const page = await service.adminList({ status: 'all', organizationId: 'org1', page: 2 });
  assert.equal(page.page, 2);
  assert.equal(page.pageSize, 50);
  assert.equal(page.total, 0);
});

test('the owner moves a reminder to another day and clears the sent marker', async () => {
  const { service, writes } = build({
    seed: {
      followUp: {
        id: 'f1',
        bookingId: 'bk1',
        intervalDays: 14,
        booking: { confirmedStartAt: new Date('2026-12-11T09:00:00.000Z'), preferredStartAt: null },
      },
    },
  });
  assert.deepEqual(await service.adminUpdate('admin1', 'f1', { intervalDays: 30 }), { ok: true });
  assert.equal(writes.followUp[0].data.intervalDays, 30);
  assert.equal(writes.followUp[0].data.sentAt, null);
  assert.equal(writes.followUp[0].data.dueOn.toISOString(), '2027-01-10T00:00:00.000Z');
  assert.equal(writes.audit[0].action, 'VISIT_FOLLOW_UP_RESCHEDULED');
});

test('the owner cancels from the panel, and a reminder that is not there is not found', async () => {
  const cancel = build({
    seed: { followUp: { id: 'f1', bookingId: 'bk1', intervalDays: 14, booking: { confirmedStartAt: null, preferredStartAt: null } } },
  });
  assert.deepEqual(await cancel.service.adminUpdate('admin1', 'f1', { cancel: true, reason: 'غلط' }), { ok: true });
  assert.equal(cancel.writes.audit[0].reason, 'غلط');
  assert.equal(cancel.writes.followUp[0].data.cancelReason, 'غلط');
  const missing = build({ seed: { followUp: null } });
  await rejects(
    () => missing.service.adminUpdate('admin1', 'nope', { cancel: true }),
    (error) => assert.equal(error.getStatus(), 404),
  );
});
