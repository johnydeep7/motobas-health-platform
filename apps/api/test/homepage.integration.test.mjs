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

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `hp${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
let API = '';
let listingId = '';
let branchId = '';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const page = async () => await (await fetch(`${API}/public/homepage`)).json();
const save = async (body) => {
  const res = await call(ctx.H, 'PATCH', '/platform-admin/manage/homepage', body);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

before(async () => {
  ({ api: API } = await startApi());
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  // One place in the town, one in a village, one with no phone. Open around the clock so «مفتوح الآن» has something
  // true to say whenever the suite runs, rather than depending on the hour the tests happen to start.
  const inTown = await prisma.directoryListing.create({
    data: {
      key: `${tag}-town`,
      kind: 'CLINIC',
      nameAr: 'عيادة اختبار الرئيسية',
      specialtyAr: 'أسنان',
      villageNameAr: 'مطوبس',
      phone: '01000000000',
      sources: [],
    },
  });
  listingId = inTown.id;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    await prisma.directoryListingHours.create({
      data: { listingId: inTown.id, weekday, isClosed: false, opensAt: '00:00', closesAt: '23:59', endsNextDay: false },
    });
  }
  await prisma.directoryListing.create({
    data: {
      key: `${tag}-village`,
      kind: 'PHARMACY',
      nameAr: 'صيدلية اختبار القرية',
      specialtyAr: 'صيدليات',
      villageNameAr: `قرية-${tag}`,
      phone: null,
      sources: [],
    },
  });

  const org = await prisma.organization.create({ data: { name: `Homepage Test ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const gov = await prisma.governorate.create({ data: { nameAr: `محافظة-${tag}` } });
  const district = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `مركز-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: district.id, nameAr: `قرية-${tag}` } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  const tomorrow = new Date(Date.now() + 7 * 86_400_000);
  // A running offer with both prices, one with a single price, and one that already ended.
  await prisma.facilityOffer.create({
    data: { branchId: branch.id, titleAr: `عرض كامل ${tag}`, endsOn: tomorrow, priceBefore: 300, priceAfter: 200 },
  });
  await prisma.facilityOffer.create({
    data: { branchId: branch.id, titleAr: `عرض ناقص ${tag}`, endsOn: tomorrow, priceBefore: 300, priceAfter: null },
  });
  await prisma.facilityOffer.create({
    data: {
      branchId: branch.id,
      titleAr: `عرض منتهي ${tag}`,
      endsOn: new Date(Date.now() - 7 * 86_400_000),
      priceBefore: 100,
      priceAfter: 50,
    },
  });

  // One bookable service with a free appointment inside the horizon and one that is already taken, so the section can
  // be checked against the same table the booking page reads rather than against a fixture.
  const service = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  branchId = branch.id;
  const free = new Date(Date.now() + 26 * 3_600_000);
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: offering.id,
      slotKey: `${tag}-free`,
      startsAt: free,
      endsAt: new Date(free.getTime() + 1_200_000),
      capacity: 1,
      bookedCount: 0,
      status: 'OPEN',
    },
  });
  const taken = new Date(free.getTime() + 1_200_000);
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: offering.id,
      slotKey: `${tag}-taken`,
      startsAt: taken,
      endsAt: new Date(taken.getTime() + 1_200_000),
      capacity: 1,
      bookedCount: 1,
      status: 'OPEN',
    },
  });

  // Six confirmed bookings this month, so the booking figure is above its minimum and the only thing that can keep it
  // off the page is the switch itself.
  for (let i = 0; i < 6; i += 1) {
    await prisma.booking.create({
      data: {
        publicReference: `${tag}-${i}`,
        patientNameSnapshot: 'اختبار',
        patientPhoneSnapshot: '01000000000',
        // REQUEST and confirmed: the database refuses a DIRECT booking with no slot, and this one is only here to be
        // counted.
        branchId: branch.id,
        branchServiceId: offering.id,
        status: 'CONFIRMED',
        mode: 'REQUEST',
        idempotencyKey: `${tag}-key-${i}`,
        manageTokenHash: 'test-hash',
        manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      },
    });
  }
});

after(async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  await prisma.booking.deleteMany({ where: { idempotencyKey: { startsWith: tag } } });
  await prisma.facilityOffer.deleteMany({ where: { titleAr: { contains: tag } } });
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  // The service is referenced by the branch service seeded above, so the offering goes first and its slots cascade.
  await prisma.branchService.deleteMany({ where: { medicalService: { nameAr: `كشف ${tag}` } } });
  await prisma.medicalService.deleteMany({ where: { nameAr: `كشف ${tag}` } });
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

test('a greeting the owner cleared stays cleared on the public page', async () => {
  // The panel writes an empty string when he empties the field. Reading it back as the default put the deleted line
  // back on the page at the next load, which is the bug this pins down.
  const saved = await save({ greetingAr: '' });
  assert.equal(saved.status, 200);
  assert.equal((await page()).settings.greetingAr, '', 'an empty greeting is a cleared greeting, not a missing one');

  const restored = await save({ greetingAr: 'كن حامدا فقد سمع الله لمن حمده' });
  assert.equal(restored.status, 200);
  assert.equal((await page()).settings.greetingAr, 'كن حامدا فقد سمع الله لمن حمده');
});

test('every line he can clear stays cleared, and only a line never saved reads as the approved one', async () => {
  // The greeting's bug in the six lines around it: the panel wrote an empty string, the read answered with the approved
  // default, and the line he deleted came back on the next page load.
  const cleared = await save({
    headlineAr: '',
    sublineAr: '',
    kickerAr: '',
    searchPlaceholderAr: '',
    trustLineAr: '',
    rankingNoteAr: '',
  });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  // The panel's own answer carries the same values the page will read, so the field he just emptied cannot fill itself
  // back in under his cursor.
  for (const field of ['headlineAr', 'sublineAr', 'kickerAr', 'searchPlaceholderAr', 'trustLineAr', 'rankingNoteAr']) {
    assert.equal(cleared.body[field], '', `${field} reads back empty right after he cleared it`);
    assert.equal((await page()).settings[field], '', `${field} stays empty on the public page`);
  }

  // And the other half of the rule: a line that was never saved is a missing line, not a cleared one, so a row written
  // before a field existed still shows the approved wording instead of a blank page.
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  const unsaved = await page();
  assert.equal(unsaved.settings.headlineAr, 'من البيت للعيادة على ميعاد');
  assert.equal(unsaved.settings.sublineAr, 'وقتك محفوظ ودورك معروف');
  assert.equal(unsaved.settings.kickerAr, 'دليل مطوبس الطبي');
});

test('with no settings row the page still renders the approved wording', async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  const body = await page();
  assert.equal(body.settings.headlineAr, 'من البيت للعيادة على ميعاد');
  assert.equal(body.settings.sublineAr, 'وقتك محفوظ ودورك معروف');
  assert.equal(body.settings.greetingAr, 'كن حامدا فقد سمع الله لمن حمده');
  assert.equal(body.settings.kickerAr, 'دليل مطوبس الطبي');
  assert.equal(body.settings.searchPlaceholderAr, 'أسنان، معمل تحاليل، صيدلية');
  assert.deepEqual(
    body.settings.sections.map((s) => s.key),
    [
      'widget',
      'blocks',
      'featured',
      'specialties',
      'slots',
      'openNow',
      'banner',
      'offers',
      'stats',
      'challenge',
      'steps',
      'partner',
      'faq',
    ],
  );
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

test('the booking line is off by default, with bookings well above the minimum behind it', async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  const now = new Date();
  // A day of slack at the start of the month, so this window always contains the one the API counts with.
  const counted = await prisma.booking.count({
    where: {
      createdAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 86_400_000) },
      status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
    },
  });
  assert.ok(counted >= 6, 'the seeded bookings are above the minimum');
  const body = await page();
  assert.equal(body.stats.minBookings, 5);
  assert.equal(body.settings.sections.find((s) => s.key === 'stats').showBookings, false);
  assert.equal(body.stats.bookingsThisMonth, null, 'off is the shipped default, so no booking figure reaches a visitor');
  // The switch is the booking line's alone: the four directory figures are counted and drawn exactly as before.
  assert.ok(body.stats.places >= 2, 'the places are still counted');
  assert.ok(body.stats.villages >= 1, 'the villages are still counted');
  assert.ok(body.stats.publishedHours >= 1, 'the published hours are still counted');
  assert.ok(body.stats.bookableClinics >= 1, 'the bookable clinics are still counted');
  assert.ok(
    body.stats.tiles.some((tile) => tile.key === 'places'),
    'and the strip still carries them',
  );
});

test('the booking line comes back when he turns it on, and the minimum still applies on top', async () => {
  const on = await save({ sections: [{ key: 'stats', enabled: true, limit: 4, showBookings: true, minBookings: 5 }] });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  const body = await page();
  assert.equal(body.settings.sections.find((s) => s.key === 'stats').showBookings, true);
  assert.equal(typeof body.stats.bookingsThisMonth, 'number', 'the figure is back once he asks for it');
  assert.ok(body.stats.bookingsThisMonth >= 6, 'and it counts the bookings that are really there');

  // The minimum he set still sits on top of the switch: above it, the line stays absent rather than reading zero.
  await save({ sections: [{ key: 'stats', enabled: true, limit: 4, showBookings: true, minBookings: 1000 }] });
  assert.equal((await page()).stats.bookingsThisMonth, null);

  // And switching it back off hides it again whatever the count is.
  await save({ sections: [{ key: 'stats', enabled: true, limit: 4, showBookings: false, minBookings: 0 }] });
  assert.equal((await page()).stats.bookingsThisMonth, null);

  // A save that never mentions the switch leaves it off, which is the default a fresh database gets.
  await save({ sections: [{ key: 'stats', enabled: true, limit: 4, minBookings: 5 }] });
  assert.equal((await page()).stats.bookingsThisMonth, null);
});

test('«مفتوح الآن» shows the closing time of a place that published hours', async () => {
  const body = await page();
  assert.equal(body.openNow.mode, 'OPEN');
  const card = body.openNow.items.find((item) => item.id === listingId);
  assert.ok(card, 'the open place is listed');
  assert.equal(card.clock, '١١:٥٩ م');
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
    kickerAr: 'سطر الدليل التجريبي',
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
  assert.equal(body.settings.kickerAr, 'سطر الدليل التجريبي');
  assert.equal(body.settings.searchPlaceholderAr, 'أسنان، أشعة');
  // The word he saved the old way — a label and a ready-made address — comes back in the shape the page draws now: a
  // search, with the words it searches for and the same destination written safely.
  assert.deepEqual(body.settings.quickChips, [
    { label: 'أشعة', kind: 'search', target: 'أشعة', enabled: true, href: `/search?q=${encodeURIComponent('أشعة')}` },
  ]);
  // The three he sent lead, in his order; the rest keep the approved order behind them so no section disappears from
  // the page because a save did not mention it.
  const keys = body.settings.sections.map((s) => s.key);
  assert.deepEqual(keys.slice(0, 3), ['offers', 'stats', 'openNow']);
  assert.deepEqual(keys.slice(3), [
    'widget',
    'blocks',
    'featured',
    'specialties',
    'slots',
    'banner',
    'challenge',
    'steps',
    'partner',
    'faq',
  ]);
  assert.equal(body.settings.sections[1].enabled, false);
  assert.equal(body.settings.sections[1].minBookings, 7);
  assert.deepEqual(body.settings.sections[2].kinds, ['CLINIC']);
  // The pharmacy in the village is now outside the kinds he allowed, so it cannot enter the section.
  assert.ok(body.openNow.items.every((item) => item.kind === 'CLINIC'));
  // Every change is in the audit log, with who made it.
  const audit = await prisma.auditLog.findFirst({
    where: { entityType: 'HomepageSettings', action: 'HOMEPAGE_UPDATED' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the save is audited');
});

test('a link that is not a site path or https is refused', async () => {
  assert.equal((await save({ quickChips: [{ label: 'خبيث', href: 'javascript:alert(1)' }] })).status, 400);
  assert.equal((await save({ sections: [{ key: 'partner', enabled: true, limit: 1, href: 'javascript:alert(1)' }] })).status, 400);
});

test('a section cannot appear twice in the order', async () => {
  const res = await save({
    sections: [
      { key: 'stats', enabled: true, limit: 3 },
      { key: 'stats', enabled: true, limit: 3 },
    ],
  });
  assert.equal(res.status, 400);
});

test('a section missing from the save comes back with its approved default instead of vanishing', async () => {
  await save({ sections: [{ key: 'stats', enabled: true, limit: 3 }] });
  const body = await page();
  const keys = body.settings.sections.map((s) => s.key);
  assert.equal(keys[0], 'stats', 'the order he sent leads');
  // The rest keep the approved order behind it, so a section added to the code later appears without a migration and a
  // half-filled save can never leave the page with one lonely block.
  assert.deepEqual(keys.slice(1), [
    'widget',
    'blocks',
    'featured',
    'specialties',
    'slots',
    'openNow',
    'banner',
    'offers',
    'challenge',
    'steps',
    'partner',
    'faq',
  ]);
  assert.ok(body.settings.sections.every((section) => section.enabled === true));
});

test('a section he switched off stays off, and its own settings survive the round trip', async () => {
  await save({
    sections: [
      { key: 'openNow', enabled: false, limit: 2, minCards: 2, laterHours: 4, kinds: ['LAB'] },
      { key: 'stats', enabled: true, limit: 3, minBookings: 9 },
    ],
  });
  const body = await page();
  const openNow = body.settings.sections.find((s) => s.key === 'openNow');
  assert.equal(openNow.enabled, false);
  assert.equal(openNow.limit, 2);
  assert.equal(openNow.minCards, 2);
  assert.equal(openNow.laterHours, 4);
  assert.deepEqual(openNow.kinds, ['LAB']);
  assert.equal(body.settings.sections.find((s) => s.key === 'stats').minBookings, 9);
});

test('«مواعيد متاحة النهاردة» offers the clinic its real free appointment, and never a taken one', async () => {
  await save({ sections: [{ key: 'slots', enabled: true, limit: 3, horizonHours: 72 }] });
  const body = await page();
  assert.equal(body.slots.mode, 'OPEN');
  const card = body.slots.items.find((item) => item.branchId === branchId);
  assert.ok(card, 'the clinic with a free appointment is listed');
  assert.equal(card.bookingMode, 'DIRECT');
  assert.equal(card.serviceName, `كشف ${tag}`);
  assert.equal(card.times.length, 1, 'the slot that is already taken is not offered');
  assert.ok(Date.parse(card.times[0].startsAt) > Date.now(), 'the time offered is still ahead');
  assert.equal(card.href, `/clinic/${branchId}`);
  // The figure under the strip is the number of clinics a patient can book, counted from the same read of the slots.
  // Other suites share this database, so the figure is at least this clinic and the tile must agree with it exactly.
  assert.ok(body.stats.bookableClinics >= 1, 'this clinic can be booked today');
  assert.equal(body.stats.tiles.find((tile) => tile.key === 'bookable')?.value, body.stats.bookableClinics);
});

test('the strip carries no phone-count tile, and a tile he switched off is not drawn', async () => {
  await save({
    sections: [
      {
        key: 'stats',
        enabled: true,
        limit: 4,
        tiles: [
          { key: 'places', enabled: true, labelAr: 'مكان في الدليل' },
          { key: 'villages', enabled: false },
          { key: 'hours', enabled: true },
          { key: 'bookable', enabled: true },
        ],
      },
    ],
  });
  const body = await page();
  assert.deepEqual(
    body.stats.tiles.map((tile) => tile.key),
    ['places', 'hours', 'bookable'],
  );
  assert.equal(body.stats.tiles[0].labelAr, 'مكان في الدليل');
});

test('the questions he writes are the ones the page shows, and clearing them brings the approved set back', async () => {
  await save({ sections: [{ key: 'faq', enabled: true, limit: 6, faqs: [{ q: 'سؤال جديد؟', a: 'جواب جديد.' }] }] });
  assert.deepEqual((await page()).faqs, [{ q: 'سؤال جديد؟', a: 'جواب جديد.' }]);
  await save({ sections: [{ key: 'faq', enabled: true, limit: 6, faqs: [] }] });
  const back = await page();
  assert.ok(back.faqs.length >= 6, 'the approved questions return when he clears his own');
  assert.ok(back.faqs.some((faq) => faq.q.includes('محدَّثة')));
});

test('the line under the card is his to word, and clearing it brings the approved one back', async () => {
  const mine = 'من صفحة التأكيد بس: رقم الحجز ورمز الإدارة، والاتنين لازم يكونوا معاك.';
  await save({ sections: [{ key: 'widget', enabled: true, limit: 1, hintAr: mine }] });
  const withMine = (await page()).settings.sections.find((section) => section.key === 'widget');
  assert.equal(withMine.hintAr, mine);
  // An empty field is how he asks for the approved line back, not for a blank card.
  await save({ sections: [{ key: 'widget', enabled: true, limit: 1, hintAr: '   ' }] });
  const back = (await page()).settings.sections.find((section) => section.key === 'widget');
  assert.match(back.hintAr, /صفحة تأكيد الحجز/);
  assert.match(back.hintAr, /MTB-/);
});

test('with the appointments section off the page carries no time at all', async () => {
  await save({ sections: [{ key: 'slots', enabled: false, limit: 3 }] });
  const body = await page();
  assert.equal(body.slots.mode, 'NONE');
  assert.deepEqual(body.slots.items, []);
  await save({ sections: [{ key: 'slots', enabled: true, limit: 3, horizonHours: 72 }] });
});

test('a horizon that leaves the free appointment out hides the section instead of showing a stale time', async () => {
  await save({ sections: [{ key: 'slots', enabled: true, limit: 3, horizonHours: 1 }] });
  assert.equal((await page()).slots.mode, 'NONE');
  await save({ sections: [{ key: 'slots', enabled: true, limit: 3, horizonHours: 72 }] });
});

test('the quick words are his: what each says, what it does, its order, and whether it shows', async () => {
  await save({
    quickChips: [
      { label: 'عروض', kind: 'section', target: 'offers', enabled: true },
      { label: 'صيدلية', kind: 'search', target: 'صيدلية', enabled: true },
      { label: 'تواصل', kind: 'link', target: '/contact', enabled: true },
      { label: 'مخفي', kind: 'search', target: 'مخفي', enabled: false },
    ],
  });
  const chips = (await page()).settings.quickChips;
  assert.deepEqual(
    chips.map((chip) => [chip.label, chip.kind, chip.target, chip.enabled, chip.href]),
    [
      ['عروض', 'section', 'offers', true, '#offers'],
      ['صيدلية', 'search', 'صيدلية', true, `/search?q=${encodeURIComponent('صيدلية')}`],
      ['تواصل', 'link', '/contact', true, '/contact'],
      ['مخفي', 'search', 'مخفي', false, `/search?q=${encodeURIComponent('مخفي')}`],
    ],
  );
});

test('a word that points nowhere is refused, and the words he had stay as they were', async () => {
  const before = (await page()).settings.quickChips;
  const res = await save({ quickChips: [{ label: 'مجهول', kind: 'section', target: 'not-a-section' }] });
  assert.equal(res.status, 400);
  assert.match(JSON.stringify(res.body), /مش موجود في الرئيسية/);
  assert.deepEqual((await page()).settings.quickChips, before);
});

test('emptying the list means no words at all, not the approved four back again', async () => {
  await save({ quickChips: [] });
  assert.deepEqual((await page()).settings.quickChips, []);
});

test('the four words stored by the older panel read back as the same four links', async () => {
  // Exactly what the previous panel wrote: a label and a ready-made address, with no kind.
  await prisma.homepageSettings.upsert({
    where: { id: 'home' },
    create: {
      id: 'home',
      quickChips: [
        { label: 'مواعيد النهاردة', href: '#today-slots' },
        { label: 'مفتوح الآن', href: '#open-now' },
        { label: 'أسنان', href: `/search?q=${encodeURIComponent('أسنان')}` },
        { label: 'معامل التحاليل', href: `/search?q=${encodeURIComponent('معامل التحاليل')}` },
      ],
    },
    update: {
      quickChips: [
        { label: 'مواعيد النهاردة', href: '#today-slots' },
        { label: 'مفتوح الآن', href: '#open-now' },
        { label: 'أسنان', href: `/search?q=${encodeURIComponent('أسنان')}` },
        { label: 'معامل التحاليل', href: `/search?q=${encodeURIComponent('معامل التحاليل')}` },
      ],
    },
  });
  const chips = (await page()).settings.quickChips;
  assert.deepEqual(
    chips.map((chip) => [chip.label, chip.kind, chip.href]),
    [
      ['مواعيد النهاردة', 'section', '#today-slots'],
      ['مفتوح الآن', 'section', '#open-now'],
      ['أسنان', 'search', `/search?q=${encodeURIComponent('أسنان')}`],
      ['معامل التحاليل', 'search', `/search?q=${encodeURIComponent('معامل التحاليل')}`],
    ],
  );
});

test('the month challenge counts a real figure, and draws nothing under the floor or when switched off', async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });

  // A goal he set, with the floor at zero: the bar carries the directory count, counted at load and not stored.
  await save({ sections: [{ key: 'challenge', enabled: true, limit: 1, metric: 'PLACES', target: 50, minValue: 0 }] });
  const shown = (await page()).challenge;
  assert.ok(shown, 'the bar is drawn when there is a goal and a figure above the floor');
  assert.equal(shown.metric, 'PLACES');
  assert.equal(shown.target, 50);
  // The same count the numbers strip draws: one figure, one source, so the bar and the strip can never disagree.
  assert.equal(shown.value, (await page()).stats.places);
  assert.ok(shown.value >= 2, 'the seeded places are counted');
  assert.equal(shown.remaining, Math.max(0, 50 - shown.value));
  assert.equal(shown.unitAr, 'مكان في الدليل');

  // The same figure under a floor it does not reach: the section is absent, never a number too small to mean anything.
  const floored = await save({
    sections: [{ key: 'challenge', enabled: true, limit: 1, metric: 'PLACES', target: 50, minValue: 100_000 }],
  });
  assert.equal(floored.status, 200, JSON.stringify(floored.body));
  assert.equal((await page()).challenge, null);

  // The month's page views: counted, never typed.
  const visits = await save({
    sections: [{ key: 'challenge', enabled: true, limit: 1, metric: 'VISITS_MONTH', target: 100_000, minValue: 0 }],
  });
  assert.equal(visits.status, 200, JSON.stringify(visits.body));
  const visitsBar = (await page()).challenge;
  assert.ok(visitsBar, 'the visits bar draws when there is a goal');
  assert.equal(visitsBar.metric, 'VISITS_MONTH');
  assert.equal(visitsBar.unitAr, 'صفحة اتفتحت الشهر ده');
  assert.ok(Number.isInteger(visitsBar.value) && visitsBar.value >= 0, 'visits are a real count');

  // Switched off: no read of the bookings or the visits at all, and nothing on the page.
  const off = await save({ sections: [{ key: 'challenge', enabled: false, limit: 1, metric: 'PLACES', target: 50, minValue: 0 }] });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.equal((await page()).challenge, null);
});

test('the month goal counts real bookings only, never the ones made to test the system', async () => {
  await prisma.homepageSettings.deleteMany({ where: { id: 'home' } });
  const saved = await save({
    sections: [{ key: 'challenge', enabled: true, limit: 1, metric: 'BOOKINGS_MONTH', target: 100, minValue: 0 }],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  // Every booking this suite seeds is called «اختبار» — the name the test data used before there was a flag. None of
  // them may reach a visitor, so the bar is below the raw count by at least those six.
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 86_400_000);
  const rawBefore = await prisma.booking.count({ where: { createdAt: { gte: monthStart } } });
  const before = (await page()).challenge.value;
  assert.ok(before <= rawBefore - 6, 'the six seeded test bookings are not counted');

  const offering = await prisma.branchService.findFirst({ where: { medicalService: { nameAr: `كشف ${tag}` } } });
  assert.ok(offering, 'the seeded service is there to book against');
  // public_reference is VARCHAR(20): a short suffix, not the patient's name.
  const booking = (name, isTest, ref) => ({
    publicReference: `${tag}-${ref}`,
    patientNameSnapshot: name,
    patientPhoneSnapshot: '01000000000',
    branchId: offering.branchId,
    branchServiceId: offering.id,
    status: 'CONFIRMED',
    mode: 'REQUEST',
    isTest,
    idempotencyKey: `${tag}-key-${ref}`,
    manageTokenHash: 'test-hash',
    manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
  });

  // A booking that looks like a patient moves the figure by exactly one.
  await prisma.booking.create({ data: booking('مريم أحمد', false, 'r1') });
  assert.equal((await page()).challenge.value, before + 1, 'a real booking is counted');

  // And the flag works on its own: an ordinary name marked as a test booking is still not counted.
  await prisma.booking.create({ data: booking('سارة محمد', true, 't1') });
  assert.equal((await page()).challenge.value, before + 1, 'a booking flagged as a test is not counted');
});
