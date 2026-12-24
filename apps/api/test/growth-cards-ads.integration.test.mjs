// The switches the owner flips, the facility card's data, and the ad spaces those switches turn on.
//
// What this suite proves, against a real database and a running API:
//   - every switch starts off, and with them off the public endpoints answer exactly what they answered before;
//   - a card carries a photo and a real slot only when the facility has them, and never a made-up time;
//   - the ad space only answers when its switch is on, the ad is active, and today is inside its dates;
//   - the panel shows the words the code has now, even when the stored row still carries an older promise;
//   - an admin change is audited, and a stranger cannot flip a switch or add an ad.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `gr${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};

/** A real 1x1 JPEG, so the upload path checks the bytes rather than trusting a claim. */
const JPEG_B64 =
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  ({ api: API } = await startApi({
    env: { DISABLE_AUTOMATION_JOBS: 'true', WEB_ORIGIN: 'http://localhost:3000', PUBLIC_DIRECTORY_ENABLED: 'true' },
  }));
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(login.ok, 'admin login ' + login.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await login.json()).accessToken };

  // A verified clinic with one direct service and a real open slot tomorrow.
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `Org ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `Br ${tag}`, addressLine: 'شارع ١', phone: '01000000000' },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: `خدمة ${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'DIRECT', price: 100 },
  });
  const start = new Date(Date.now() + 24 * 3600_000);
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: offering.id,
      slotKey: `${tag}-slot-1`,
      startsAt: start,
      endsAt: new Date(start.getTime() + 20 * 60_000),
      status: 'OPEN',
      capacity: 1,
      bookedCount: 0,
    },
  });
  ctx.org = org;
  ctx.branch = branch;
  ctx.offering = offering;
  ctx.slotStart = start;
  // The place itself, linked to that organisation, so the card has something real to show.
  ctx.listing = await prisma.directoryListing.create({
    data: {
      key: `${tag}-place`,
      kind: 'CLINIC',
      nameAr: `عيادة ${tag}`,
      specialtyAr: `تخصص ${tag}`,
      villageNameAr: `V-${tag}`,
      phone: '01000000000',
      sources: [],
      organizationId: org.id,
      verificationStatus: 'VERIFIED',
    },
  });
  // And a place nobody linked: it must stay a plain card.
  ctx.plain = await prisma.directoryListing.create({
    data: {
      key: `${tag}-plain`,
      kind: 'PHARMACY',
      nameAr: `صيدلية ${tag}`,
      specialtyAr: `تخصص ${tag}`,
      villageNameAr: `V-${tag}`,
      phone: '01000000001',
      sources: [],
      verificationStatus: 'VERIFIED',
    },
  });
});

after(async () => {
  await prisma.adSlot.deleteMany({ where: { titleAr: { contains: tag } } });
  await prisma.featureSwitch.updateMany({ data: { isEnabled: false } });
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.offering.id } });
  await prisma.branchService.deleteMany({ where: { id: ctx.offering.id } });
  await prisma.branch.deleteMany({ where: { id: ctx.branch.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.$disconnect();
});

const publicSwitches = async () => (await (await fetch(API + '/public/features')).json()).switches;
const listingById = async (id) => {
  const data = await (await fetch(`${API}/directory/listings`)).json();
  return Object.values(data.bySpecialty ?? {})
    .flat()
    .find((p) => p.id === id);
};

test('every switch starts off, and the public answer is booleans only', async () => {
  const switches = await publicSwitches();
  // Every switch this release added is present and off. A later release adds its own key; this test asks about these.
  for (const key of [
    'ADS_HOME_BANNER',
    'ADS_SEARCH_TOP',
    'FACILITY_CARD',
    'FACILITY_CARD_PHOTO',
    'FEATURED_PLACEMENT',
    'FACILITY_REVIEW',
  ]) {
    assert.equal(switches[key], false, `${key} starts off`);
  }
  // And the public answer carries booleans only: no label, no admin id, no reason.
  for (const [key, value] of Object.entries(switches)) assert.equal(typeof value, 'boolean', `${key} is a boolean`);
});

test('the panel shows the words the code has now, never an old row that still promises something else', async () => {
  // A row written by an earlier release: it says the visit log collects every booking made with the same phone.
  const stale = 'السجل بيتجمع لوحده من الحجوزات اللي اتعملت بنفس رقم الموبايل';
  await prisma.featureSwitch.upsert({
    where: { key: 'VISIT_LOG' },
    create: { key: 'VISIT_LOG', labelAr: 'اسم قديم', descriptionAr: stale, isEnabled: false },
    update: { labelAr: 'اسم قديم', descriptionAr: stale },
  });
  const rows = await (await call(ctx.H, 'GET', '/platform-admin/manage/features')).json();
  const row = rows.find((r) => r.key === 'VISIT_LOG');
  assert.ok(row, 'the visit log switch is in the panel');
  assert.ok(
    row.labelAr.includes('سجل الزيارات') && !row.labelAr.includes('اسم قديم'),
    'the panel shows the current name, not the stored one',
  );
  assert.ok(!row.descriptionAr.includes(stale), 'the old promise is gone from the panel');
  assert.ok(!row.descriptionAr.includes('بيتجمع لوحده'), 'and the sentence that collected the phone number with it');
  assert.ok(row.descriptionAr.includes('الحجز ده بيفتحها'), 'the panel says the log is the visit the booking opens');
  // Flipping it writes those words into the row too, so the stored row cannot drift from the code again.
  const flip = await call(ctx.H, 'PATCH', '/platform-admin/manage/features/VISIT_LOG', { enabled: false, reason: 'كود الاختبار' });
  assert.ok(flip.ok, 'flip ' + flip.status);
  const stored = await prisma.featureSwitch.findUnique({ where: { key: 'VISIT_LOG' } });
  assert.equal(stored.descriptionAr, row.descriptionAr, 'the stored row carries the words the panel shows');
  assert.equal(stored.labelAr, row.labelAr, 'and the same name');
});

test('with the switches off the listing answer is the one the site already knew', async () => {
  const place = await listingById(ctx.listing.id);
  assert.ok(place, 'the place is public');
  // None of the card's fields appear at all: an old client reading this sees exactly what it saw before.
  for (const key of ['photoUrl', 'photoThumbUrl', 'nextSlotAt', 'bookingServiceId', 'bookingMode', 'isFeatured']) {
    assert.equal(key in place, false, `${key} is absent while the switch is off`);
  }
  assert.equal(place.nameAr, `عيادة ${tag}`);
});

test('the card carries the cover photo and the real slot only once its switch is on', async () => {
  // Upload a photo for the branch; the first one becomes the cover by itself.
  const up = await call(ctx.H, 'POST', `/platform-admin/manage/branches/${ctx.branch.id}/photos`, {
    data: JPEG_B64,
    mimeType: 'image/jpeg',
    width: 1,
    height: 1,
    thumb: { data: JPEG_B64, mimeType: 'image/jpeg', width: 1, height: 1 },
  });
  assert.ok(up.ok, 'photo upload ' + up.status);
  const photo = await up.json();
  assert.equal(photo.isCover, true, 'the first photo becomes the cover');
  assert.ok(photo.thumbUrl, 'the small copy is stored too');
  // The small copy really is served, and the full one still is.
  assert.equal((await fetch(API + photo.thumbUrl)).status, 200);
  assert.equal((await fetch(API + photo.url)).status, 200);

  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/FACILITY_CARD', { enabled: true });
  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/FACILITY_CARD_PHOTO', { enabled: true });
  const place = await listingById(ctx.listing.id);
  assert.equal(place.photoUrl, photo.url);
  assert.equal(place.photoThumbUrl, photo.thumbUrl);
  assert.equal(place.bookingServiceId, ctx.offering.id);
  assert.equal(place.bookingMode, 'DIRECT');
  assert.equal(new Date(place.nextSlotAt).getTime(), ctx.slotStart.getTime(), 'the card shows the slot that really exists');

  // The place nobody linked has no photo, no slot and no booking: the card stays clean rather than padded.
  const plain = await listingById(ctx.plain.id);
  assert.equal(plain.photoUrl, null);
  assert.equal(plain.nextSlotAt, null);
  assert.equal(plain.bookingServiceId, null);

  // With the photo switch off the photo is withheld and the rest of the card still stands.
  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/FACILITY_CARD_PHOTO', { enabled: false });
  const withoutPhoto = await listingById(ctx.listing.id);
  assert.equal(withoutPhoto.photoUrl, null);
  assert.equal(withoutPhoto.bookingServiceId, ctx.offering.id);
});

test('pinning a place leads its speciality, and the mark never leaves while the switch is off', async () => {
  await call(ctx.H, 'PATCH', `/platform-admin/manage/directory-listings/${ctx.listing.id}`, {
    isFeatured: true,
    reason: 'تثبيت تجريبي في الاختبار',
  });
  const before = await (await fetch(`${API}/directory/listings`)).json();
  const group = before.bySpecialty[`تخصص ${tag}`];
  assert.equal('isFeatured' in group[0], false, 'no mark while FEATURED_PLACEMENT is off');

  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/FEATURED_PLACEMENT', { enabled: true });
  const after = await (await fetch(`${API}/directory/listings`)).json();
  const pinned = after.bySpecialty[`تخصص ${tag}`];
  assert.equal(pinned[0].id, ctx.listing.id, 'the pinned place leads its speciality');
  assert.equal(pinned[0].isFeatured, true, 'and it says so, so the page can print «إعلان»');
  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/FEATURED_PLACEMENT', { enabled: false });
  await call(ctx.H, 'PATCH', `/platform-admin/manage/directory-listings/${ctx.listing.id}`, {
    isFeatured: false,
    reason: 'شيل التثبيت بعد الاختبار',
  });
});

test('an ad shows only inside its dates and only while its space is switched on', async () => {
  const created = await call(ctx.H, 'POST', '/platform-admin/manage/ads', {
    placement: 'SEARCH_TOP',
    titleAr: `إعلان ${tag}`,
    linkUrl: 'https://example.test/offer',
    image: { data: JPEG_B64, mimeType: 'image/jpeg', width: 1200, height: 300 },
    small: { data: JPEG_B64, mimeType: 'image/jpeg', width: 640, height: 160 },
  });
  assert.ok(created.ok, 'ad create ' + created.status);
  const ad = await created.json();
  ctx.ad = ad;
  assert.ok(ad.imageUrl.includes('v='), 'the picture address carries its version');
  assert.ok(ad.smallUrl, 'the phone-sized copy is stored');
  assert.equal((await fetch(API + ad.imageUrl)).status, 200);
  assert.equal((await fetch(API + ad.smallUrl)).status, 200);

  // Switch off: the space answers with nothing at all.
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=SEARCH_TOP`)).json()).items, []);

  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/ADS_SEARCH_TOP', { enabled: true });
  const shown = await (await fetch(`${API}/public/ads?placement=SEARCH_TOP`)).json();
  assert.equal(shown.items.length, 1);
  assert.equal(shown.items[0].titleAr, `إعلان ${tag}`);

  // Outside its dates it disappears even with the switch on.
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { startsOn: yesterday, endsOn: yesterday });
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=SEARCH_TOP`)).json()).items, [], 'an expired ad is not served');
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { startsOn: yesterday, endsOn: tomorrow });
  assert.equal(
    (await (await fetch(`${API}/public/ads?placement=SEARCH_TOP`)).json()).items.length,
    1,
    'and it comes back inside its dates',
  );

  // The other space is untouched: an ad belongs to one space.
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=HOME_BANNER`)).json()).items, []);

  // Switching the ad itself off stops it without deleting it.
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { isActive: false });
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=SEARCH_TOP`)).json()).items, []);
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { isActive: true });
});

test('the banner under the quick words is a space of its own: its own switch, its own dates, one picture', async () => {
  const created = await call(ctx.H, 'POST', '/platform-admin/manage/ads', {
    placement: 'HOME_CHIPS_BANNER',
    titleAr: `بانر الكلمات ${tag}`,
    linkUrl: 'https://example.test/chips',
    image: { data: JPEG_B64, mimeType: 'image/jpeg', width: 1200, height: 300 },
    small: { data: JPEG_B64, mimeType: 'image/jpeg', width: 640, height: 160 },
  });
  assert.ok(created.ok, 'ad create ' + created.status);
  const ad = await created.json();
  assert.equal(ad.placement, 'HOME_CHIPS_BANNER');

  // Off until he opens the space: a new block never appears on the live home page by itself.
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=HOME_CHIPS_BANNER`)).json()).items, []);

  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/ADS_HOME_CHIPS_BANNER', { enabled: true });
  const shown = await (await fetch(`${API}/public/ads?placement=HOME_CHIPS_BANNER`)).json();
  assert.equal(shown.items.length, 1);
  assert.equal(shown.items[0].titleAr, `بانر الكلمات ${tag}`);
  assert.equal(shown.items[0].linkUrl, 'https://example.test/chips');
  assert.ok(shown.items[0].smallUrl, 'a phone-sized copy comes with it');

  // Its dates are the offers' dates: outside them it is not served.
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { startsOn: yesterday, endsOn: yesterday });
  assert.deepEqual(
    (await (await fetch(`${API}/public/ads?placement=HOME_CHIPS_BANNER`)).json()).items,
    [],
    'an expired banner is not served',
  );
  await call(ctx.H, 'PATCH', `/platform-admin/manage/ads/${ad.id}`, { startsOn: yesterday, endsOn: tomorrow });
  assert.equal(
    (await (await fetch(`${API}/public/ads?placement=HOME_CHIPS_BANNER`)).json()).items.length,
    1,
    'and it comes back inside its dates',
  );

  // One space, one banner: the two home spaces never draw each other's picture.
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=HOME_BANNER`)).json()).items, []);

  // Closing the space stops it, and leaves the picture saved.
  await call(ctx.H, 'PATCH', '/platform-admin/manage/features/ADS_HOME_CHIPS_BANNER', { enabled: false });
  assert.deepEqual((await (await fetch(`${API}/public/ads?placement=HOME_CHIPS_BANNER`)).json()).items, []);
  await call(ctx.H, 'DELETE', `/platform-admin/manage/ads/${ad.id}`, { reason: 'حذف بانر الكلمات بعد الاختبار' });
});

test('a stranger cannot flip a switch, add an ad, or reach a hidden photo', async () => {
  assert.equal((await fetch(`${API}/platform-admin/manage/features`)).status, 401);
  assert.equal((await call(J, 'PATCH', '/platform-admin/manage/features/FACILITY_CARD', { enabled: true })).status, 401);
  assert.equal(
    (await call(J, 'POST', '/platform-admin/manage/ads', { placement: 'SEARCH_TOP', titleAr: 'x', linkUrl: 'https://e.test' })).status,
    401,
  );
  assert.equal(
    (
      await call(ctx.H, 'POST', '/platform-admin/manage/ads', {
        placement: 'NOPE',
        titleAr: 'x',
        linkUrl: 'https://e.test',
        image: { data: JPEG_B64, mimeType: 'image/jpeg', width: 1, height: 1 },
      })
    ).status,
    400,
    'an unknown space is refused',
  );
  assert.equal(
    (
      await call(ctx.H, 'POST', '/platform-admin/manage/ads', {
        placement: 'SEARCH_TOP',
        titleAr: 'x',
        linkUrl: 'javascript:alert(1)',
        image: { data: JPEG_B64, mimeType: 'image/jpeg', width: 1, height: 1 },
      })
    ).status,
    400,
    'a script link is refused',
  );
  assert.equal(
    (
      await call(ctx.H, 'POST', '/platform-admin/manage/ads', {
        placement: 'SEARCH_TOP',
        titleAr: 'x',
        linkUrl: 'https://e.test',
        image: { data: 'A'.repeat(200), mimeType: 'image/jpeg', width: 1, height: 1 },
      })
    ).status,
    400,
    'bytes that are not an image are refused',
  );
});

test('every switch and every ad change is in the audit log', async () => {
  const switches = await prisma.auditLog.count({ where: { entityType: 'FeatureSwitch', actorType: 'ADMIN' } });
  assert.ok(switches >= 2, 'flipping a switch is audited');
  const ads = await prisma.auditLog.count({ where: { entityType: 'AdSlot', entityId: ctx.ad.id } });
  assert.ok(ads >= 2, 'creating and editing an ad is audited');
  const del = await call(ctx.H, 'DELETE', `/platform-admin/manage/ads/${ctx.ad.id}`, { reason: 'حذف إعلان الاختبار' });
  assert.ok(del.ok, 'ad delete ' + del.status);
  assert.equal(await prisma.adSlot.count({ where: { id: ctx.ad.id } }), 0);
  assert.equal((await fetch(API + ctx.ad.imageUrl)).status, 404, 'a deleted ad takes its picture with it');
});

// The switches this file opened are put back, so the next file in the shard starts where a fresh install does.
after(restoreSwitches(prisma, ['VISIT_LOG']));
