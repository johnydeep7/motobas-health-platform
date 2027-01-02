// What a place's card says about its times: the nearest one of any kind, the three a patient can book on the spot,
// and the days it has times on. The statement that answers them is grouped by place (directory-listings.service.ts),
// so these cases fix the reading of its answer rather than the shape of the query.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectoryListingsService } from '../dist/directory/directory-listings.service.js';

const ORG = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';

/**
 * The service with only what this answer reads: the grouped statement, the branches that carry the photos, and the
 * statuses that decide whether a place still shows times. `suspended` names the places the platform has suspended.
 */
function serviceWith(rows, branches = [], suspended = []) {
  const prisma = {
    $queryRaw: async () => rows,
    branch: { findMany: async () => branches },
    organization: {
      findMany: async ({ where }) =>
        where.id.in.map((id) => ({ id, verificationStatus: suspended.includes(id) ? 'SUSPENDED' : 'VERIFIED' })),
    },
  };
  const facility = { photoPath: (branchId, photoId) => `/facilities/${branchId}/${photoId}` };
  return new DirectoryListingsService(prisma, facility, {}, {});
}

/** One line of the statement's answer, with only the fields this reading uses. */
function row(over = {}) {
  return {
    organizationId: ORG,
    slotId: 'slot-1',
    startsAt: new Date('2026-12-29T10:00:00.000Z'),
    serviceId: 'service-1',
    serviceNameAr: 'كشف',
    price: null,
    currency: 'EGP',
    bookingMode: 'DIRECT',
    rnAny: 1n,
    rnMode: 1n,
    days: ['2026-12-29'],
    ...over,
  };
}

test("the nearest time of any kind is the card's next time, even when it is a request rather than a booking", async () => {
  const extras = await serviceWith([
    row({
      slotId: 'request',
      serviceId: 'service-request',
      bookingMode: 'REQUEST',
      rnAny: 1n,
      rnMode: 3n,
      startsAt: new Date('2026-12-29T09:00:00.000Z'),
    }),
    row({ slotId: 'direct-1', rnAny: 2n, rnMode: 1n, startsAt: new Date('2026-12-29T12:00:00.000Z') }),
    row({ slotId: 'direct-2', rnAny: 3n, rnMode: 2n, startsAt: new Date('2026-12-29T13:00:00.000Z') }),
  ]).placeCardExtras([ORG], false, new Date('2026-12-29T08:00:00.000Z'));

  const card = extras.get(ORG);
  assert.equal(card.nextSlotAt, '2026-12-29T09:00:00.000Z');
  assert.equal(card.bookingServiceId, 'service-request');
  assert.equal(card.bookingMode, 'REQUEST');
  // Only the times a patient can book on the spot get a button, in the order they would be taken.
  assert.deepEqual(
    card.nextSlots.map((slot) => slot.id),
    ['direct-1', 'direct-2'],
  );
  assert.equal(card.nearestSlot.id, 'request');
});

test('a suspended place keeps its photo and loses its times: a card must not promise a booking that cannot be made', async () => {
  const extras = await serviceWith(
    [row({ rnAny: 1n, rnMode: 1n })],
    [{ id: 'branch-1', organizationId: ORG, photos: [{ id: 'photo-1', thumbByteSize: 900 }] }],
    [ORG],
  ).placeCardExtras([ORG], true, new Date('2026-12-29T08:00:00.000Z'));

  const card = extras.get(ORG);
  assert.equal(card.nextSlotAt, null);
  assert.deepEqual(card.nextSlots, []);
  assert.equal(card.openDays.length, 0);
  assert.equal(card.photoUrl, '/facilities/branch-1/photo-1', 'the place is still shown as the place it is');
});

test('three is the most times the card carries, whatever the statement answered', async () => {
  const rows = [1n, 2n, 3n, 4n].map((n) =>
    row({ slotId: `direct-${n}`, rnAny: n, rnMode: n, startsAt: new Date(`2026-12-29T1${n}:00:00.000Z`) }),
  );
  const card = (await serviceWith(rows).placeCardExtras([ORG], false, new Date())).get(ORG);
  assert.deepEqual(
    card.nextSlots.map((slot) => slot.id),
    ['direct-1', 'direct-2', 'direct-3'],
  );
});

test('a price reaches the card only when the clinic verified it', async () => {
  const card = (await serviceWith([row({ price: 150.5 })]).placeCardExtras([ORG], false, new Date())).get(ORG);
  assert.equal(card.nearestSlot.price, 150.5);
  const unverified = (await serviceWith([row({ price: null })]).placeCardExtras([ORG], false, new Date())).get(ORG);
  assert.equal(unverified.nearestSlot.price, null);
});

test('the days a place has times on are sorted as days, and a place with no times still answers', async () => {
  const extras = await serviceWith([row({ days: ['2026-12-30', '2026-12-29', '2027-01-02'] })]).placeCardExtras(
    [ORG, OTHER],
    false,
    new Date(),
  );
  assert.deepEqual(extras.get(ORG).openDays, ['2026-12-29', '2026-12-30', '2027-01-02']);
  // A place the statement answered nothing about is a card with nothing to add, not a missing card.
  assert.deepEqual(extras.get(OTHER), {
    photoUrl: null,
    photoThumbUrl: null,
    nextSlotAt: null,
    bookingServiceId: null,
    bookingMode: null,
    nextSlots: [],
    nearestSlot: null,
    openDays: [],
  });
});

test("the cover photo travels with the card only while the owner's photo switch is on", async () => {
  const branches = [{ id: 'branch-1', organizationId: ORG, photos: [{ id: 'photo-1', thumbByteSize: 1200 }] }];
  const withPhoto = (await serviceWith([row()], branches).placeCardExtras([ORG], true, new Date())).get(ORG);
  assert.equal(withPhoto.photoUrl, '/facilities/branch-1/photo-1');
  assert.equal(withPhoto.photoThumbUrl, '/facilities/branch-1/photo-1');
  const without = (await serviceWith([row()], branches).placeCardExtras([ORG], false, new Date())).get(ORG);
  assert.equal(without.photoUrl, null);
});
