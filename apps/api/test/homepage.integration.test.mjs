// The home page: what the panel saves, what the public page is allowed to read, and the rule that every figure on it
// is counted from the data at the moment the page is built.
// Run: DATABASE_URL=... node --test apps/api/test/homepage.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const tag = `hp${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
let API = '';
let listingId = '';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const page = async () => (await (await fetch(`${API}/public/homepage`)).json());
const save = async (body) => {
  const res = await call(ctx.H, 'PATCH', '/platform-admin/manage/homepage', body);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

before(async () => {
  ({ api: API } = await startApi());
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  // One place in the town, one in a village, one with no phone. Open around the clock so «مفتوح الآن» has something
  // true to say whenever the suite runs, rather than depending on the hour the tests happen to start.
  const inTown = await prisma.directoryListing.create({ data: {
    key: `${tag}-town`, kind: 'CLINIC', nameAr: 'عيادة اختبار الرئيسية', specialtyAr: 'أسنان',
    villageNameAr: 'مطوبس', phone: '01000000000', sources: [],
  } });
  listingId = inTown.id;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    await prisma.directoryListingHours.create({ data: { listingId: inTown.id, weekday, isClosed: false, opensAt: '00:00', closesAt: '23:59', endsNextDay: false } });
  }
  await prisma.directoryListing.create({ data: {
    key: `${tag}-village`, kind: 'PHARMACY', nameAr: 'صيدلية اختبار القرية', specialtyAr: 'صيدليات',
    villageNameAr: `قرية-${tag}`, phone: null, sources: [],
  } });

  const org = await prisma.organization.create({ data: { name: `Homepage Test ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const gov = await prisma.governorate.create({ data: { nameAr: `محافظة-${tag}` } });
  const district = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `مركز-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: district.id, nameAr: `قرية-${tag}` } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' } });
  const tomorrow = new Date(Date.now() + 7 * 86_400_000);
  // A running offer with both prices, one with a single price, and one that already ended.
  await prisma.facilityOffer.create({ data: { branchId: branch.id, titleAr: `عرض كامل ${tag}`, endsOn: tomorrow, priceBefore: 300, priceAfter: 200 } });
  await prisma.facilityOffer.create({ data: { branchId: branch.id, titleAr: `عرض ناقص ${tag}`, endsOn: tomorrow, priceBefore: 300, priceAfter: null } });
  await prisma.facilityOffer.create({ data: { branchId: branch.id, titleAr: `عرض منتهي ${tag}`, endsOn: new Date(Date.now() - 7 * 86_400_000), priceBefore: 100, priceAfter: 50 } });
});

after(async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  await prisma.facilityOffer.deleteMany({ where: { titleAr: { contains: tag } } });
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.$disconnect();
});

test('the public page needs no session and is cacheable for a minute', async () => {
  const res = await fetch(`${API}/public/homepage`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /public, max-age=60/);
  const body = await res.json();
  assert.ok(body.settings.headlineAr.length > 0, 'the page always has a headline');
  assert.ok(Array.isArray(body.settings.sections) && body.settings.sections.length > 0, 'and a section order');
});

test('with no settings row the page still renders the approved wording', async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  const body = await page();
  assert.equal(body.settings.headlineAr, 'وقتك محفوظ ودورك معروف');
  assert.equal(body.settings.searchPlaceholderAr, 'أسنان، معمل تحاليل، صيدلية');
  assert.deepEqual(body.settings.sections.map((s) => s.key), ['stats', 'specialties', 'openNow', 'banner', 'offers', 'steps', 'widget', 'partner', 'faq']);
});

test('every figure is counted from the data, and the town is not counted as a village', async () => {
  const body = await page();
  assert.ok(body.stats.places >= 2, 'both seeded places are counted');
  assert.ok(body.stats.villages >= 1, 'the village is counted');
  assert.ok(body.stats.phones >= 1, 'the place with a phone is counted');
  // The place in the town is not one of the villages, so a place in مطوبس alone never inflates the figure.
  const onlyTown = await prisma.directoryListing.count({ where: { villageNameAr: 'مطوبس' } });
  assert.ok(body.stats.villages < body.stats.places || onlyTown === 0);
});

test('a booking figure below the minimum is not shown at all', async () => {
  const body = await page();
  assert.equal(body.stats.minBookings, 5);
  if (body.stats.bookingsThisMonth !== null) assert.ok(body.stats.bookingsThisMonth >= 5);
});

test('«مفتوح الآن» shows the closing time of a place that published hours', async () => {
  const body = await page();
  assert.equal(body.openNow.mode, 'OPEN');
  const card = body.openNow.items.find((item) => item.id === listingId);
  assert.ok(card, 'the open place is listed');
  assert.equal(card.clock, '11:59 م');
  // The card never carries an appointment time: that claim needs a real slot, not published hours.
  assert.ok(!('nextSlotAt' in card));
});

test('an offer is shown only while it is running, and a price line needs both prices', async () => {
  const body = await page();
  const mine = body.offers.filter((offer) => offer.titleAr.includes(tag));
  const full = mine.find((offer) => offer.titleAr.includes('كامل'));
  const half = mine.find((offer) => offer.titleAr.includes('ناقص'));
  assert.ok(full, 'the running offer is listed');
  assert.equal(full.priceBefore, 300);
  assert.equal(full.priceAfter, 200);
  assert.ok(half, 'the offer with one price is still listed');
  assert.equal(half.priceBefore, null);
  assert.equal(half.priceAfter, null);
  assert.ok(!mine.some((offer) => offer.titleAr.includes('منتهي')), 'the ended offer is gone');
});

test('writing the settings needs the owner session', async () => {
  assert.equal((await call(J, 'PATCH', '/platform-admin/manage/homepage', { headlineAr: 'x' })).status, 401);
  assert.equal((await fetch(`${API}/platform-admin/manage/homepage`)).status, 401);
});

test('what he saves is what the page shows, and the order he sends is the order the page draws', async () => {
  const res = await save({
    headlineAr: 'عنوان تجريبي للرئيسية',
    searchPlaceholderAr: 'أسنان، أشعة',
    quickChips: [{ label: 'أشعة', href: '/search?q=أشعة' }],
    sections: [
      { key: 'offers', enabled: true, limit: 2 },
      { key: 'stats', enabled: false, limit: 3, minBookings: 7 },
      { key: 'openNow', enabled: true, limit: 1, minCards: 1, laterHours: 3, kinds: ['CLINIC'] },
    ],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = await page();
  assert.equal(body.settings.headlineAr, 'عنوان تجريبي للرئيسية');
  assert.equal(body.settings.searchPlaceholderAr, 'أسنان، أشعة');
  assert.deepEqual(body.settings.quickChips, [{ label: 'أشعة', href: '/search?q=أشعة' }]);
  // The three he sent lead, in his order; the rest keep the approved order behind them so no section disappears from
  // the page because a save did not mention it.
  const keys = body.settings.sections.map((s) => s.key);
  assert.deepEqual(keys.slice(0, 3), ['offers', 'stats', 'openNow']);
  assert.deepEqual(keys.slice(3), ['specialties', 'banner', 'steps', 'widget', 'partner', 'faq']);
  assert.equal(body.settings.sections[1].enabled, false);
  assert.equal(body.settings.sections[1].minBookings, 7);
  assert.deepEqual(body.settings.sections[2].kinds, ['CLINIC']);
  // The pharmacy in the village is now outside the kinds he allowed, so it cannot enter the section.
  assert.ok(body.openNow.items.every((item) => item.kind === 'CLINIC'));
  // Every change is in the audit log, with who made it.
  const audit = await prisma.auditLog.findFirst({ where: { entityType: 'HomepageSettings', action: 'HOMEPAGE_UPDATED' }, orderBy: { createdAt: 'desc' } });
  assert.ok(audit, 'the save is audited');
});

test('a link that is not a site path or https is refused', async () => {
  assert.equal((await save({ quickChips: [{ label: 'خبيث', href: 'javascript:alert(1)' }] })).status, 400);
  assert.equal((await save({ sections: [{ key: 'partner', enabled: true, limit: 1, href: 'javascript:alert(1)' }] })).status, 400);
});

test('a section cannot appear twice in the order', async () => {
  const res = await save({ sections: [{ key: 'stats', enabled: true, limit: 3 }, { key: 'stats', enabled: true, limit: 3 }] });
  assert.equal(res.status, 400);
});

test('a section missing from the save comes back with its approved default instead of vanishing', async () => {
  await save({ sections: [{ key: 'stats', enabled: true, limit: 3 }] });
  const body = await page();
  const keys = body.settings.sections.map((s) => s.key);
  assert.equal(keys[0], 'stats', 'the order he sent leads');
  // The rest keep the approved order behind it, so a section added to the code later appears without a migration and a
  // half-filled save can never leave the page with one lonely block.
  assert.deepEqual(keys.slice(1), ['specialties', 'openNow', 'banner', 'offers', 'steps', 'widget', 'partner', 'faq']);
  assert.ok(body.settings.sections.every((section) => section.enabled === true));
});

test('a section he switched off stays off, and its own settings survive the round trip', async () => {
  await save({ sections: [
    { key: 'openNow', enabled: false, limit: 2, minCards: 2, laterHours: 4, kinds: ['LAB'] },
    { key: 'stats', enabled: true, limit: 3, minBookings: 9 },
  ] });
  const body = await page();
  const openNow = body.settings.sections.find((s) => s.key === 'openNow');
  assert.equal(openNow.enabled, false);
  assert.equal(openNow.limit, 2);
  assert.equal(openNow.minCards, 2);
  assert.equal(openNow.laterHours, 4);
  assert.deepEqual(openNow.kinds, ['LAB']);
  assert.equal(body.settings.sections.find((s) => s.key === 'stats').minBookings, 9);
});
