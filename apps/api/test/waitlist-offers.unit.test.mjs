// «قايمة الانتظار»: who hears about a time that just came free, and what the minute's sweep does when a window runs out.
//
// The logic under test decides three things a patient can see: whose turn it is, whether a time is offered to the same
// person twice, and whether a time nobody answered goes on to the next person or quietly disappears. So it is tested
// here against an in-memory transaction that keeps the two rules the database keeps — one live hold per slot, and an
// entry that moves out of WAITING exactly once — with no database, no server, and no clock of its own: every call is
// given the time it should think it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOffersForFreedSlot, offerNextForSlot } from '../dist/waitlist/waitlist-offers.js';
import { WaitlistService } from '../dist/waitlist/waitlist.service.js';

const DAY = '2026-12-28';
const SLOT = 'slot-1';
const SERVICE = 'service-1';
/** A fixed clock: the tests say what time it is, so nothing waits and nothing depends on how fast the machine is. */
const at = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 27, hour, minute, 0));

/** A slot that came free: open, with one seat free unless a test says otherwise. */
function slot(overrides = {}) {
  return {
    id: SLOT,
    branchServiceId: SERVICE,
    doctorId: null,
    startsAt: new Date(Date.UTC(2026, 11, 28, 9, 0, 0)),
    capacity: 2,
    bookedCount: 1,
    status: 'OPEN',
    ...overrides,
  };
}

/**
 * The database, as much of it as these two functions touch. `holds` behaves like the unique index that allows one live
 * hold per slot, and `updateMany` returns the number of rows it actually moved, which is what the code decides on.
 */
function makeDb({ entries = [], holds = [], offers = [], slots = [slot()] } = {}) {
  const state = { entries, holds, offers, slots, audits: [], pushes: [] };
  let seq = 0;
  const id = (prefix) => `${prefix}-${++seq}`;

  const matchesId = (row, where) => (typeof where.id === 'string' ? row.id === where.id : where.id.in.includes(row.id));

  const tx = {
    slotWaitlistEntry: {
      async findMany({ where, take }) {
        const inScope = (entry) =>
          entry.branchServiceId === where.branchServiceId &&
          entry.dayKey === where.dayKey &&
          entry.status === where.status &&
          (!where.OR ||
            where.OR.some((clause) => (clause.doctorId === null ? entry.doctorId === null : entry.doctorId === clause.doctorId)));
        const rows = state.entries.filter(inScope).sort((a, b) => a.createdAt - b.createdAt);
        return rows.slice(0, take ?? rows.length).map((entry) => ({ id: entry.id, patientPhone: entry.patientPhone }));
      },
      async updateMany({ where, data }) {
        const rows = state.entries.filter((entry) => matchesId(entry, where) && entry.status === where.status);
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
    waitlistOffer: {
      async findMany({ where, take }) {
        const rows = state.offers.filter(
          (offer) => offer.status === where.status && offer.expiresAt.getTime() <= where.expiresAt.lte.getTime(),
        );
        return rows.slice(0, take ?? rows.length).map((offer) => ({ id: offer.id, entryId: offer.entryId, slotId: offer.slotId }));
      },
      async create({ data }) {
        const row = { id: id('offer'), status: 'SENT', respondedAt: null, ...data };
        state.offers.push(row);
        return { id: row.id };
      },
      async updateMany({ where, data }) {
        const rows = state.offers.filter((offer) => matchesId(offer, where) && offer.status === where.status);
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
    slotHold: {
      async updateMany({ where, data }) {
        const rows = state.holds.filter((hold) => {
          if (where.id && hold.id !== where.id) return false;
          if (where.slotId && hold.slotId !== where.slotId) return false;
          if (where.releasedAt === null && hold.releasedAt !== null) return false;
          if (where.expiresAt?.lte && hold.expiresAt.getTime() > where.expiresAt.lte.getTime()) return false;
          return true;
        });
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
    auditLog: {
      async create({ data }) {
        state.audits.push(data);
        return { id: id('audit') };
      },
    },
    availabilitySlot: {
      async findUnique({ where, select }) {
        const row = state.slots.find((s) => s.id === where.id);
        if (!row) return null;
        // The caller asks for the holds that still keep the slot, and states the clock it is asking at: the relation is
        // answered with that clock, never with the machine's.
        const clock = select?.holds?.where?.expiresAt?.gt ?? new Date(0);
        const live = state.holds.filter(
          (hold) => hold.slotId === row.id && hold.releasedAt === null && hold.expiresAt.getTime() > clock.getTime(),
        );
        return { ...row, holds: live.map((hold) => ({ id: hold.id })) };
      },
    },
    // The one statement written as SQL: the insert that either takes the slot's single live hold or writes nothing.
    async $queryRaw(query) {
      const [holdId, slotId, expiresAt] = query.values;
      if (state.holds.some((hold) => hold.slotId === slotId && hold.releasedAt === null)) return [];
      state.holds.push({ id: holdId, slotId, expiresAt, releasedAt: null, releaseReason: null });
      return [{ id: holdId }];
    },
  };

  const prisma = {
    ...tx,
    waitlistSettings: { findUnique: async () => null },
    $transaction: async (run) => run(tx),
  };
  return { state, tx, prisma };
}

const entry = (id, overrides = {}) => ({
  id,
  branchServiceId: SERVICE,
  dayKey: DAY,
  doctorId: null,
  patientPhone: '01000000001',
  status: 'WAITING',
  createdAt: at(9, 0),
  ...overrides,
});

const offer = (id, entryId, expiresAt) => ({ id, entryId, slotId: SLOT, status: 'SENT', expiresAt, respondedAt: null });

const freed = (db, now = at(10, 0), overrides = {}) =>
  createOffersForFreedSlot(db.tx, {
    slotId: SLOT,
    branchServiceId: SERVICE,
    doctorId: null,
    startsAt: new Date(Date.UTC(2026, 11, 28, 9, 0, 0)),
    notifyCount: 3,
    holdMinutes: 15,
    now,
    ...overrides,
  });

test('the freed time goes to the front of the line, in the order people joined, and no further than the count', async () => {
  const db = makeDb({
    entries: [
      entry('c', { createdAt: at(9, 20), patientPhone: '01000000003' }),
      entry('a', { createdAt: at(9, 5), patientPhone: '01000000001' }),
      entry('b', { createdAt: at(9, 10), patientPhone: '01000000002' }),
    ],
  });
  const result = await freed(db, at(10, 0), { notifyCount: 2 });
  assert.deepEqual(
    result.offers.map((o) => o.entryId),
    ['a', 'b'],
    'the two who waited longest hear about it, not the one who joined last',
  );
  assert.equal(db.state.entries.find((e) => e.id === 'c').status, 'WAITING', 'the third keeps their place for the next time');
  assert.equal(result.heldUntil.getTime(), at(10, 15).getTime(), 'the window is the hold: fifteen minutes from now');
});

test('someone who was already offered a time is not in the line, so the offer moves past them', async () => {
  const db = makeDb({
    entries: [entry('a', { status: 'OFFERED', createdAt: at(9, 5) }), entry('b', { createdAt: at(9, 10), patientPhone: '01000000002' })],
  });
  const result = await freed(db);
  assert.deepEqual(
    result.offers.map((o) => o.entryId),
    ['b'],
    'a patient still deciding on one time is not offered another',
  );
});

test('a patient who named a doctor hears only about that doctor’s time', async () => {
  const db = makeDb({
    entries: [
      entry('any', { createdAt: at(9, 5) }),
      entry('mine', { doctorId: 'doc-1', createdAt: at(9, 10), patientPhone: '01000000002' }),
      entry('other', { doctorId: 'doc-2', createdAt: at(9, 15), patientPhone: '01000000003' }),
    ],
  });
  const withDoctor = await freed(db, at(10, 0), { doctorId: 'doc-1' });
  assert.deepEqual(
    withDoctor.offers.map((o) => o.entryId),
    ['any', 'mine'],
    '«أي دكتور» and this doctor, nobody else',
  );

  const db2 = makeDb({
    entries: [entry('any', { createdAt: at(9, 5) }), entry('mine', { doctorId: 'doc-1', createdAt: at(9, 10) })],
  });
  const anyDoctor = await freed(db2, at(10, 0), { doctorId: null });
  assert.deepEqual(
    anyDoctor.offers.map((o) => o.entryId),
    ['any'],
    'a slot with no doctor named reaches only «أي دكتور»',
  );
});

test('the same patient standing in the line twice hears about one time once', async () => {
  const db = makeDb({
    entries: [
      entry('first', { createdAt: at(9, 5), patientPhone: '01000000001' }),
      entry('again', { createdAt: at(9, 6), patientPhone: '01000000001' }),
      entry('next', { createdAt: at(9, 7), patientPhone: '01000000002' }),
    ],
  });
  const result = await freed(db);
  assert.deepEqual(
    result.offers.map((o) => o.entryId),
    ['first', 'next'],
    'one link per patient, and the place the duplicate would have taken goes to the person behind them',
  );
});

test('nobody is waiting for that day: no offer, and no hold is written on the time', async () => {
  const db = makeDb({ entries: [] });
  assert.equal(await freed(db), null);
  assert.equal(db.state.holds.length, 0, 'an unclaimed time stays free for everyone instead of being kept for nobody');
  assert.equal(db.state.audits.length, 0, 'and nothing claims an offer was sent');
});

test('a time another request is already keeping produces no second offer, even for a different patient', async () => {
  const db = makeDb({
    entries: [entry('a')],
    holds: [{ id: 'hold-old', slotId: SLOT, expiresAt: at(10, 10), releasedAt: null, releaseReason: null }],
  });
  assert.equal(await freed(db), null, 'the slot has one live hold and the first request keeps it');
  assert.equal(db.state.entries[0].status, 'WAITING', 'nobody was moved out of the line for an offer that was not made');
});

test('a patient taken by another cancellation mid-write does not leave the time kept for nobody', async () => {
  const db = makeDb({ entries: [entry('a')] });
  // The row reads as WAITING to this call and is already OFFERED by the time its update runs — a second cancellation for
  // the same time, or the patient answering the other offer. The conditional update moves nothing, so the hold this call
  // wrote has to go back rather than keep the slot for an offer nobody received.
  db.tx.slotWaitlistEntry.updateMany = async () => ({ count: 0 });
  assert.equal(await freed(db), null);
  const hold = db.state.holds[0];
  assert.equal(hold.releaseReason, 'REPLACED', 'the hold is handed back with the reason it ended');
  assert.ok(hold.releasedAt, 'and it is released, so the slot is not kept for an offer nobody got');
});

test('the sweep gives an expired window to the next person in line before the time goes back to everyone', async () => {
  const db = makeDb({
    entries: [entry('a', { status: 'OFFERED', createdAt: at(9, 5) }), entry('b', { createdAt: at(9, 10), patientPhone: '01000000002' })],
    offers: [offer('o1', 'a', at(10, 0))],
    holds: [{ id: 'hold-1', slotId: SLOT, expiresAt: at(10, 0), releasedAt: null, releaseReason: null }],
  });
  const service = new WaitlistService(
    db.prisma,
    { get: async () => ({ waitlistHoldMinutes: 15 }) },
    {
      sendWaitlistOffer: async (offerId) => db.state.pushes.push(offerId),
    },
    {},
  );

  const result = await service.sweep(at(10, 1));
  assert.deepEqual(result, { expired: 1, offered: 1 }, 'one window closed, and the time went on to one more patient');

  assert.equal(db.state.offers.find((o) => o.id === 'o1').status, 'EXPIRED');
  assert.equal(db.state.entries.find((e) => e.id === 'a').status, 'EXPIRED', 'the patient who did not answer leaves the line');
  assert.equal(db.state.holds.find((h) => h.id === 'hold-1').releaseReason, 'EXPIRED', 'their hold ends with the window');
  assert.equal(db.state.entries.find((e) => e.id === 'b').status, 'OFFERED', 'and the next in line hears about the time');
  assert.equal(db.state.pushes.length, 1, 'exactly one patient is told');
  assert.equal(db.state.audits.filter((a) => a.action === 'WAITLIST_OFFER_EXPIRED').length, 1);
});

test('a sweep with nothing due writes nothing and tells nobody', async () => {
  const db = makeDb({ entries: [entry('a', { status: 'OFFERED' })], offers: [offer('o1', 'a', at(12, 0))] });
  const service = new WaitlistService(
    db.prisma,
    { get: async () => ({ waitlistHoldMinutes: 15 }) },
    {
      sendWaitlistOffer: async () => assert.fail('nobody should be told about a window that has not run out'),
    },
    {},
  );
  assert.deepEqual(await service.sweep(at(10, 1)), { expired: 0, offered: 0 });
  assert.equal(db.state.offers[0].status, 'SENT', 'a live offer is left alone');
});

test('a time that has been booked again is not offered to the next person, and no hold keeps it', async () => {
  const db = makeDb({
    entries: [entry('a', { status: 'OFFERED', createdAt: at(9, 5) }), entry('b', { createdAt: at(9, 10) })],
    offers: [offer('o1', 'a', at(10, 0))],
    holds: [{ id: 'hold-1', slotId: SLOT, expiresAt: at(10, 0), releasedAt: null, releaseReason: null }],
    slots: [slot({ bookedCount: 2 })],
  });
  const service = new WaitlistService(
    db.prisma,
    { get: async () => ({ waitlistHoldMinutes: 15 }) },
    {
      sendWaitlistOffer: async () => assert.fail('a full slot has no time to offer'),
    },
    {},
  );

  assert.deepEqual(await service.sweep(at(10, 1)), { expired: 1, offered: 0 });
  assert.equal(db.state.entries.find((e) => e.id === 'b').status, 'WAITING', 'the line keeps its place for the next free time');
  assert.equal(db.state.holds.filter((h) => h.releasedAt === null).length, 0, 'nothing keeps a slot that is already taken');
});

test('the sweep run twice in the same minute offers the time once', async () => {
  const db = makeDb({
    entries: [entry('a', { status: 'OFFERED', createdAt: at(9, 5) }), entry('b', { createdAt: at(9, 10) })],
    offers: [offer('o1', 'a', at(10, 0))],
    holds: [{ id: 'hold-1', slotId: SLOT, expiresAt: at(10, 0), releasedAt: null, releaseReason: null }],
  });
  const service = new WaitlistService(
    db.prisma,
    { get: async () => ({ waitlistHoldMinutes: 15 }) },
    {
      sendWaitlistOffer: async (offerId) => db.state.pushes.push(offerId),
    },
    {},
  );

  await service.sweep(at(10, 1));
  assert.deepEqual(await service.sweep(at(10, 1)), { expired: 0, offered: 0 }, 'the second run finds nothing due');
  assert.equal(db.state.offers.length, 2, 'one closed window and one new offer, never a second offer for the same time');
  assert.equal(db.state.pushes.length, 1);
});

test('the sweep re-offer reads the slot itself: a closed or full slot yields no offer', async () => {
  const closed = makeDb({ entries: [entry('a')], slots: [slot({ status: 'CLOSED' })] });
  assert.equal(await offerNextForSlot(closed.tx, { slotId: SLOT, notifyCount: 3, holdMinutes: 15, now: at(10, 1) }), null);

  const full = makeDb({ entries: [entry('a')], slots: [slot({ bookedCount: 2 })] });
  assert.equal(await offerNextForSlot(full.tx, { slotId: SLOT, notifyCount: 3, holdMinutes: 15, now: at(10, 1) }), null);

  const held = makeDb({
    entries: [entry('a')],
    holds: [{ id: 'hold-live', slotId: SLOT, expiresAt: at(10, 30), releasedAt: null, releaseReason: null }],
  });
  assert.equal(
    await offerNextForSlot(held.tx, { slotId: SLOT, notifyCount: 3, holdMinutes: 15, now: at(10, 1) }),
    null,
    'a time another request is keeping is not offered again',
  );

  const free = makeDb({ entries: [entry('a')] });
  const made = await offerNextForSlot(free.tx, { slotId: SLOT, notifyCount: 3, holdMinutes: 15, now: at(10, 1) });
  assert.deepEqual(
    made.offers.map((o) => o.entryId),
    ['a'],
  );
});
