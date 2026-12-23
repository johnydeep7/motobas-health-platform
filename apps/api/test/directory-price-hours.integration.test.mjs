// One price and one set of hours, said the same way on the place page and on the clinic page.
//
// The price a patient reads comes from the clinic's own price for its service, and only once the clinic confirmed it;
// until then no page hands out a number. The hours come from the schedule the clinic publishes for booking, then from
// the hours it typed in, and only then from the public source the directory gathered — the same order the clinic's own
// page uses, so the two pages cannot name a different closing time for the same place.
//
// Run: DATABASE_URL=... node --test apps/api/test/directory-price-hours.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = randomUUID().slice(0, 8);
const ctx = {};

const getJson = async (p) => {
  const r = await fetch(API + p);
  return { status: r.status, body: await r.json() };
};
const byId = (services, id) => services.find((s) => s.id === id);
const dayOf = (hours, weekday) => (hours?.days ?? []).find((d) => d.weekday === weekday);
const windowOf = (hours, weekday) => dayOf(hours, weekday)?.windows?.[0] ?? null;

/** A verified place with one branch, its own typed hours, and whatever the clinic published for booking. */
async function makePlace({ withScheduleRule }) {
  const suffix = randomUUID().slice(0, 8);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${suffix}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${suffix}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${suffix}` } });
  const org = await prisma.organization.create({ data: { name: `Clinic ${suffix}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: {
      organizationId: org.id,
      villageId: village.id,
      name: 'Main',
      addressLine: 'x',
      phone: '+201000000000',
      // What the clinic typed in: Sunday 09:00-13:00.
      hours: { create: [{ weekday: 0, opensAt: '09:00', closesAt: '13:00' }] },
    },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${suffix}`, category: 'CONSULTATION' } });
  const unconfirmed = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: svc.id, bookingMode: 'REQUEST', price: 100, currency: 'EGP' },
  });
  const confirmed = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: svc.id,
      bookingMode: 'REQUEST',
      price: 250,
      currency: 'EGP',
      priceVerifiedAt: new Date(),
    },
  });
  if (withScheduleRule) {
    // What the clinic published for booking: 10:00-14:00 every day. This is the source both pages must show.
    for (const weekday of [0, 1, 2, 3, 4, 5, 6]) {
      await prisma.scheduleRule.create({
        data: { branchServiceId: confirmed.id, weekday, startTime: '10:00', endTime: '14:00', effectiveFrom: new Date('2026-01-01') },
      });
    }
  }
  const listing = await prisma.directoryListing.create({
    data: {
      key: `listing-${suffix}`,
      kind: 'CLINIC',
      nameAr: `عيادة ${suffix}`,
      specialtyAr: 'باطنة',
      villageNameAr: `V-${suffix}`,
      sources: [{ url: 'https://example.test/source' }],
      organizationId: org.id,
      verificationStatus: 'VERIFIED',
      hoursCheckedAt: new Date('2026-12-06'),
      // What a public source said: Sunday 10:00-19:30. Never shown once the place has hours of its own.
      hours: { create: [{ weekday: 0, opensAt: '10:00', closesAt: '19:30' }] },
    },
  });
  return { org, branch, listing, unconfirmed, confirmed };
}

before(async () => {
  ({ api: API } = await startApi());
  ctx.published = await makePlace({ withScheduleRule: true });
  ctx.typed = await makePlace({ withScheduleRule: false });
});

after(async () => {
  await prisma.$disconnect();
});

test('a price the clinic has not confirmed is no number on the place page, and the same is true on the clinic page', async () => {
  const place = await getJson(`/directory/listings/${ctx.published.listing.id}/booking`);
  assert.equal(place.status, 200);
  assert.equal(byId(place.body.services, ctx.published.unconfirmed.id).price, null, 'the place page hands out no unconfirmed number');
  assert.equal(byId(place.body.services, ctx.published.unconfirmed.id).priceVerified, false);
  assert.equal(byId(place.body.services, ctx.published.confirmed.id).price, 250, 'a confirmed price is the clinic’s own number');
  assert.equal(byId(place.body.services, ctx.published.confirmed.id).priceVerified, true);

  const clinic = await getJson(`/directory/clinics/${ctx.published.branch.id}`);
  assert.equal(clinic.status, 200);
  const same = clinic.body.services.find((s) => s.id === ctx.published.unconfirmed.id);
  assert.equal(same.price, null, 'the clinic page says the same nothing');
  assert.equal(same.priceVerifiedAt, null);
});

test('the place page shows the hours the clinic published, and the clinic page agrees to the minute', async () => {
  const place = await getJson(`/directory/listings/${ctx.published.listing.id}/booking`);
  assert.equal(place.body.hours.source, 'published');
  assert.deepEqual(windowOf(place.body.hours, 0), { opensAt: '10:00', closesAt: '14:00', endsNextDay: false });

  const clinic = await getJson(`/directory/clinics/${ctx.published.branch.id}`);
  const published = (clinic.body.facility?.publishedHours ?? []).find((h) => h.weekday === 0);
  assert.deepEqual(windowOf(place.body.hours, 0), { opensAt: published.opensAt, closesAt: published.closesAt, endsNextDay: false });
  // Neither page falls back to what the public source said, or to the hours the clinic typed.
  assert.notEqual(windowOf(place.body.hours, 0).closesAt, '19:30');
  assert.notEqual(windowOf(place.body.hours, 0).closesAt, '13:00');
});

test('with nothing published for booking, the hours the clinic typed are the ones both pages show', async () => {
  const place = await getJson(`/directory/listings/${ctx.typed.listing.id}/booking`);
  assert.equal(place.body.hours.source, 'profile');
  assert.deepEqual(windowOf(place.body.hours, 0), { opensAt: '09:00', closesAt: '13:00', endsNextDay: false });

  const clinic = await getJson(`/directory/clinics/${ctx.typed.branch.id}`);
  assert.equal((clinic.body.facility?.publishedHours ?? []).length, 0, 'nothing published for booking at this place');
  assert.deepEqual(
    clinic.body.hours.find((h) => h.weekday === 0),
    { weekday: 0, opensAt: '09:00', closesAt: '13:00' },
  );
});

test('«مفتوح دلوقتي» is read off the same rows as the table it sits above', async () => {
  const place = await getJson(`/directory/listings/${ctx.published.listing.id}/booking`);
  // The place opens 10:00-14:00 Cairo. The state is one of the three answers, never a guess from the public source.
  assert.ok(['OPEN', 'CLOSED', 'UNKNOWN'].includes(place.body.openNow));
  if (place.body.openNow !== 'UNKNOWN') {
    const today = dayOf(place.body.hours, new Date().getUTCDay());
    const windows = today?.windows ?? [];
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(new Date()));
    const open = windows.some((w) => hour >= Number(w.opensAt.slice(0, 2)) && hour < Number(w.closesAt.slice(0, 2)));
    assert.equal(place.body.openNow, open ? 'OPEN' : 'CLOSED');
  }
});

test('a place with several branches keeps the public source: one branch’s closing time cannot stand for the place', async () => {
  const suffix = randomUUID().slice(0, 8);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${suffix}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${suffix}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${suffix}` } });
  const org = await prisma.organization.create({ data: { name: `Multi ${suffix}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  await prisma.branch.create({
    data: {
      organizationId: org.id,
      villageId: village.id,
      name: 'A',
      addressLine: 'x',
      hours: { create: [{ weekday: 0, opensAt: '09:00', closesAt: '13:00' }] },
    },
  });
  await prisma.branch.create({
    data: {
      organizationId: org.id,
      villageId: village.id,
      name: 'B',
      addressLine: 'y',
      hours: { create: [{ weekday: 0, opensAt: '16:00', closesAt: '20:00' }] },
    },
  });
  const listing = await prisma.directoryListing.create({
    data: {
      key: `multi-${suffix}`,
      kind: 'CLINIC',
      nameAr: `متعدد ${suffix}`,
      specialtyAr: 'باطنة',
      villageNameAr: `V-${suffix}`,
      sources: [{ url: 'https://example.test/source' }],
      organizationId: org.id,
      verificationStatus: 'VERIFIED',
      hoursCheckedAt: new Date('2026-12-06'),
      hours: { create: [{ weekday: 0, opensAt: '10:00', closesAt: '19:30' }] },
    },
  });

  const place = await getJson(`/directory/listings/${listing.id}/booking`);
  assert.equal(place.body.hours.source, 'public');
  assert.deepEqual(windowOf(place.body.hours, 0), { opensAt: '10:00', closesAt: '19:30', endsNextDay: false });
});
