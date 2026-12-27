// «شيل نفسي»: a patient takes their own name off the waiting list with the link they kept.
//
// The one thing this must never do is keep a time for somebody who is no longer in the line. So the tests are about
// what happens to a live offer when its patient leaves: the offer closes, its hold is handed back, and the time goes on
// to the next person in the same breath. The rest is the quiet half — a patient with no offer, a link that is not
// theirs, a place that is already gone — where the answer must still be a plain one and nothing may change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { WaitlistService } from '../dist/waitlist/waitlist.service.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const DAY = '2026-12-28';
const SLOT = 'slot-1';
const SERVICE = 'service-1';
const ENTRY = 'entry-1';
const at = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 27, hour, minute, 0));

/**
 * The database as much of it as this path touches. `holds` behaves like the index that allows one live hold per slot,
 * `updateMany` answers with the number of rows it moved, and the transaction hands back the same object.
 */
function makeDb({ entries = [], offers = [], holds = [], slots = [] } = {}) {
  const state = { entries, offers, holds, slots, audits: [], pushes: [], slotReads: 0 };
  let seq = 0;
  const id = (prefix) => `${prefix}-${++seq}`;

  const statusMatches = (row, where) =>
    typeof where.status === 'string'
      ? row.status === where.status
      : Array.isArray(where.status?.in)
        ? where.status.in.includes(row.status)
        : true;

  const tx = {
    slotWaitlistEntry: {
      async findUnique({ where }) {
        const row = state.entries.find((entry) => entry.id === where.id);
        return row ? { tokenHash: row.tokenHash, tokenExpiresAt: row.tokenExpiresAt, status: row.status } : null;
      },
      async findMany({ where, take }) {
        const rows = state.entries
          .filter(
            (entry) =>
              entry.branchServiceId === where.branchServiceId &&
              entry.dayKey === where.dayKey &&
              entry.status === where.status &&
              (!where.OR ||
                where.OR.some((clause) => (clause.doctorId === null ? entry.doctorId === null : entry.doctorId === clause.doctorId))),
          )
          .sort((a, b) => a.createdAt - b.createdAt);
        return rows.slice(0, take ?? rows.length).map((entry) => ({ id: entry.id, patientPhone: entry.patientPhone }));
      },
      async updateMany({ where, data }) {
        const rows = state.entries.filter((entry) => entry.id === where.id && statusMatches(entry, where));
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      },
    },
    waitlistOffer: {
      async findMany({ where }) {
        return state.offers
          .filter((offer) => offer.entryId === where.entryId && offer.status === where.status)
          .map((o) => ({ id: o.id, slotId: o.slotId }));
      },
      async create({ data }) {
        const row = { id: id('offer'), status: 'SENT', respondedAt: null, ...data };
        state.offers.push(row);
        return { id: row.id };
      },
      async updateMany({ where, data }) {
        const rows = state.offers.filter(
          (offer) => (typeof where.id === 'string' ? offer.id === where.id : where.id.in.includes(offer.id)) && statusMatches(offer, where),
        );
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
        state.slotReads += 1;
        const row = state.slots.find((slot) => slot.id === where.id);
        if (!row) return null;
        const clock = select?.holds?.where?.expiresAt?.gt ?? new Date(0);
        const live = state.holds.filter(
          (hold) => hold.slotId === row.id && hold.releasedAt === null && hold.expiresAt.getTime() > clock.getTime(),
        );
        return { ...row, holds: live.map((hold) => ({ id: hold.id })) };
      },
    },
    async $queryRaw(query) {
      const [holdId, slotId, expiresAt] = query.values;
      if (state.holds.some((hold) => hold.slotId === slotId && hold.releasedAt === null)) return [];
      state.holds.push({ id: holdId, slotId, expiresAt, releasedAt: null, releaseReason: null });
      return [{ id: holdId }];
    },
  };

  const prisma = { ...tx, waitlistSettings: { findUnique: async () => null }, $transaction: async (run) => run(tx) };
  return { state, prisma };
}

const entry = (id, overrides = {}) => ({
  id,
  branchServiceId: SERVICE,
  dayKey: DAY,
  doctorId: null,
  patientPhone: '01000000001',
  status: 'WAITING',
  createdAt: at(9, 0),
  tokenHash: hash('tok'),
  tokenExpiresAt: new Date(Date.UTC(2027, 0, 10)),
  ...overrides,
});

const freedSlot = () => ({
  id: SLOT,
  branchServiceId: SERVICE,
  doctorId: null,
  startsAt: new Date(Date.UTC(2026, 11, 28, 9, 0, 0)),
  capacity: 2,
  bookedCount: 1,
  status: 'OPEN',
});

const serviceFor = (db) =>
  new WaitlistService(
    db.prisma,
    { get: async () => ({ waitlistHoldMinutes: 15 }) },
    { sendWaitlistOffer: async (offerId) => db.state.pushes.push(offerId) },
    {},
  );

const liveOffer = () => ({ id: 'offer-1', entryId: ENTRY, slotId: SLOT, status: 'SENT', expiresAt: at(10, 15), respondedAt: null });
const liveHold = () => ({ id: 'hold-1', slotId: SLOT, expiresAt: at(10, 15), releasedAt: null, releaseReason: null });

test('a patient holding a live time who leaves hands it to the next person at once', async () => {
  const db = makeDb({
    entries: [entry(ENTRY, { status: 'OFFERED' }), entry('entry-2', { patientPhone: '01000000002', createdAt: at(9, 10) })],
    offers: [liveOffer()],
    holds: [liveHold()],
    slots: [freedSlot()],
  });

  assert.deepEqual(await serviceFor(db).leave(ENTRY, 'tok'), { ok: true, removed: true });

  assert.equal(db.state.entries[0].status, 'CANCELLED', 'their name is off the list');
  assert.equal(db.state.offers[0].status, 'SUPERSEDED', 'the offer they will never answer is closed');
  assert.equal(db.state.holds[0].releaseReason, 'RELEASED', 'and the hold that kept the time is handed back');
  assert.ok(db.state.holds[0].releasedAt);
  assert.equal(db.state.entries[1].status, 'OFFERED', 'the next person in line hears about the same time');
  assert.equal(db.state.pushes.length, 1, 'and is told about it exactly once');
  assert.equal(db.state.slotReads, 1, 'the slot is read once, by the hand-over, not twice');
});

test('a patient with no offer simply leaves, and no time is touched', async () => {
  const db = makeDb({ entries: [entry(ENTRY)], slots: [freedSlot()] });

  assert.deepEqual(await serviceFor(db).leave(ENTRY, 'tok'), { ok: true, removed: true });
  assert.equal(db.state.entries[0].status, 'CANCELLED');
  assert.equal(db.state.slotReads, 0, 'nobody else is offered anything on the way out');
  assert.equal(db.state.holds.length, 0);
  assert.equal(db.state.pushes.length, 0);
});

test('a link that is not theirs changes nothing at all', async () => {
  const db = makeDb({ entries: [entry(ENTRY, { status: 'OFFERED' })], offers: [liveOffer()], holds: [liveHold()] });

  await assert.rejects(
    () => serviceFor(db).leave(ENTRY, 'not-the-token'),
    (error) => error.response?.code === 'WAITLIST_LINK_INVALID',
  );
  assert.equal(db.state.entries[0].status, 'OFFERED', 'the place is untouched');
  assert.equal(db.state.offers[0].status, 'SENT');
  assert.equal(db.state.holds[0].releasedAt, null);
});

test('an expired link is refused the same way as a wrong one', async () => {
  const db = makeDb({ entries: [entry(ENTRY, { tokenExpiresAt: at(8, 0) })] });
  await assert.rejects(
    () => serviceFor(db).leave(ENTRY, 'tok'),
    (error) => error.response?.code === 'WAITLIST_LINK_INVALID',
  );
  assert.equal(db.state.entries[0].status, 'WAITING');
});

test('a place that is already gone answers plainly instead of failing twice', async () => {
  const db = makeDb({ entries: [entry(ENTRY, { status: 'CANCELLED' })] });
  assert.deepEqual(await serviceFor(db).leave(ENTRY, 'tok'), { ok: true, removed: false });
  assert.equal(db.state.entries[0].status, 'CANCELLED');
});

test('an entry that is not there is refused, not a server error', async () => {
  const db = makeDb({ entries: [] });
  await assert.rejects(
    () => serviceFor(db).leave('missing-entry', 'tok'),
    (error) => error.response?.code === 'WAITLIST_LINK_INVALID',
  );
});
