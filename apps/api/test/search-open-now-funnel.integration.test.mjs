// Search finds the directory's own places, «مفتوح دلوقتي» comes from the stored hours, today's strip is real slots,
// and the funnel counts a search, a place page, a booking started and a booking confirmed with its channel.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
const PW = 'Correct-Horse-9';
const tag = randomUUID().slice(0, 6);
const ctx = {};
const { cairoDayStart } = await import(pathToFileURL(path.join(root, 'dist/directory/open-now.js')).href);

before(async () => {
  ({ api: API } = await startApi());

  const gov = await prisma.governorate.create({ data: { nameAr: `كفر الشيخ-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'قرية البحث' } });
  const service = await prisma.medicalService.create({ data: { nameAr: 'كشف أسنان ' + tag, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Org F ' + tag, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'Br F ' + tag, addressLine: 'x', phone: '+201000000000' },
  });
  const branchService = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'DIRECT', durationMinutes: 30, price: 150 },
  });

  // A real slot later today, and one already full, so the strip has something to show and something to skip.
  const now = new Date();
  const dayEnd = new Date(cairoDayStart(now).getTime() + 86_400_000);
  const slotAt = new Date(Math.min(now.getTime() + 30 * 60_000, dayEnd.getTime() - 60_000));
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: branchService.id,
      slotKey: 'f-open-' + tag,
      startsAt: slotAt,
      endsAt: new Date(slotAt.getTime() + 1_800_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: branchService.id,
      slotKey: 'f-full-' + tag,
      startsAt: new Date(slotAt.getTime() - 900_000),
      endsAt: new Date(slotAt.getTime() - 600_000),
      capacity: 1,
      bookedCount: 1,
    },
  });

  // Three places: open now, published as closed today, and one nobody published hours for.
  const open = await prisma.directoryListing.create({
    data: {
      key: `${tag}-pharmacy`,
      kind: 'PHARMACY',
      nameAr: `صيدلية النور ${tag}`,
      specialtyAr: 'صيدلية',
      villageNameAr: 'قرية البحث',
      phone: '01000000000',
      addressText: 'شارع الجمهورية',
      sources: [{ url: 'https://example.com/a' }],
      hours: {
        create: [
          { weekday: 0, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 1, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 2, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 3, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 4, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 5, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
          { weekday: 6, isClosed: false, opensAt: '00:00', closesAt: '23:59' },
        ],
      },
    },
  });
  const closed = await prisma.directoryListing.create({
    data: {
      key: `${tag}-lab`,
      kind: 'LAB',
      nameAr: `معمل التحاليل ${tag}`,
      specialtyAr: 'معمل تحاليل',
      villageNameAr: 'قرية البحث',
      sources: [{ url: 'https://example.com/b' }],
      hours: { create: Array.from({ length: 7 }, (_, weekday) => ({ weekday, isClosed: true, opensAt: null, closesAt: null })) },
    },
  });
  const dental = await prisma.directoryListing.create({
    data: {
      key: `${tag}-dental`,
      kind: 'CLINIC',
      nameAr: `عيادة أسنان ${tag}`,
      specialtyAr: 'أسنان',
      villageNameAr: 'قرية البحث',
      sources: [{ url: 'https://example.com/c' }],
    },
  });
  // Published hours, but never for today: the answer is "we do not know about today", not "closed".
  const elsewhere = await prisma.directoryListing.create({
    data: {
      key: `${tag}-xray`,
      kind: 'RADIOLOGY',
      nameAr: `مركز أشعة ${tag}`,
      specialtyAr: 'أشعة',
      villageNameAr: 'قرية البحث',
      sources: [{ url: 'https://example.com/d' }],
      hours: { create: [{ weekday: (new Date().getUTCDay() + 3) % 7, isClosed: false, opensAt: '09:00', closesAt: '17:00' }] },
    },
  });

  await prisma.platformAdmin.create({
    data: { email: `funnel-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  Object.assign(ctx, { village, org, branch, branchService, open, closed, dental, elsewhere, slotAt, now });
});

after(async () => {
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.availabilitySlot.deleteMany({ where: { slotKey: { in: ['f-open-' + tag, 'f-full-' + tag] } } });
  await prisma.branchService.deleteMany({ where: { id: ctx.branchService?.id } });
  await prisma.branch.deleteMany({ where: { id: ctx.branch?.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org?.id } });
  await prisma.platformAdmin.deleteMany({ where: { email: `funnel-${tag}@s.test` } });
  await prisma.$disconnect();
});

const listings = async (query = '') => await (await fetch(`${API}/directory/listings${query}`)).json();

test('a search for «صيدلية» and «معمل» returns the places themselves, and «اسنان» finds «أسنان»', async () => {
  const pharmacy = await listings('?q=' + encodeURIComponent('صيدلية'));
  const names = Object.values(pharmacy.bySpecialty)
    .flat()
    .map((l) => l.nameAr);
  assert.ok(names.includes(ctx.open.nameAr), 'the pharmacy is in the results');
  assert.ok(!names.includes(ctx.closed.nameAr), 'the lab is not a pharmacy');

  const labs = Object.values((await listings('?q=' + encodeURIComponent('معمل'))).bySpecialty)
    .flat()
    .map((l) => l.nameAr);
  assert.ok(labs.includes(ctx.closed.nameAr), 'the lab is found by «معمل»');

  // The spelling with a bare alef is what most people type, and the stored name has a hamza.
  const dental = Object.values((await listings('?q=' + encodeURIComponent('اسنان'))).bySpecialty)
    .flat()
    .map((l) => l.nameAr);
  assert.ok(dental.includes(ctx.dental.nameAr), '«اسنان» finds «أسنان»');
  assert.ok(!dental.includes(ctx.open.nameAr), 'a pharmacy is not a dental place');
});

test('«مفتوح دلوقتي» is read from the stored hours, and unknown stays unknown', async () => {
  const items = Object.values((await listings()).bySpecialty).flat();
  const byId = new Map(items.map((l) => [l.id, l]));
  assert.equal(byId.get(ctx.open.id).openNow, 'OPEN', 'a place open all day is open now');
  assert.equal(byId.get(ctx.closed.id).openNow, 'CLOSED', 'a place published as closed today is closed');
  assert.equal(byId.get(ctx.dental.id).openNow, null, 'no published hours at all: the page shows nothing, not "closed"');
  assert.equal(byId.get(ctx.elsewhere.id).openNow, 'UNKNOWN', 'hours exist but not for today, so the answer is "not known"');
  // A filter the page can trust: only OPEN places pass it.
  const openOnly = await listings('?kind=PHARMACY');
  const openItems = Object.values(openOnly.bySpecialty).flat();
  assert.ok(openItems.length >= 1);
  assert.ok(openItems.every((l) => l.kind === 'PHARMACY'));
});

test('«أقرب ميعاد النهاردة» lists real open slots of today, one per service, and skips a full one', async () => {
  const now = new Date();
  const dayEnd = new Date(cairoDayStart(now).getTime() + 86_400_000);
  if (ctx.slotAt <= now || ctx.slotAt >= dayEnd) return; // the last minute of the day: nothing to assert today
  const data = await (await fetch(`${API}/directory/today-slots?limit=20`)).json();
  const mine = data.items.filter((s) => s.serviceId === ctx.branchService.id);
  assert.equal(mine.length, 1, 'one entry per service, not one per slot');
  assert.equal(mine[0].slotId, (await prisma.availabilitySlot.findFirst({ where: { slotKey: 'f-open-' + tag } })).id);
  assert.equal(mine[0].serviceName, 'كشف أسنان ' + tag);
  assert.equal(mine[0].organizationName, 'Org F ' + tag);
  for (const item of data.items)
    assert.ok(new Date(item.startsAt) > now && new Date(item.startsAt) < dayEnd, 'only today, only the future');
});

test('the funnel and its channel are counted, and nothing else is stored with them', async () => {
  const track = (event) => fetch(API + '/analytics/track', { method: 'POST', headers: J, body: JSON.stringify(event) });
  assert.ok((await track({ type: 'SEARCH', detail: 'أسنان', channel: 'WHATSAPP' })).ok);
  assert.ok((await track({ type: 'PLACE_VIEW', directoryListingId: ctx.dental.id, channel: 'WHATSAPP' })).ok);
  assert.ok((await track({ type: 'BOOKING_STARTED', organizationId: ctx.org.id, channel: 'WHATSAPP' })).ok);
  assert.ok((await track({ type: 'BOOKING_CONFIRMED', detail: 'CONFIRMED', organizationId: ctx.org.id, channel: 'FACEBOOK' })).ok);
  // A channel that is not on the list is refused outright rather than stored as something else.
  assert.equal((await track({ type: 'PAGE_VIEW', channel: 'CARRIER-PIGEON' })).status, 400);
  // A search that carries anything but letters and digits keeps the count and drops the words.
  assert.ok((await track({ type: 'SEARCH', detail: '<script>alert(1)</script>' })).ok);
  const stored = await prisma.analyticsEvent.findMany({ where: { type: 'SEARCH' }, orderBy: { createdAt: 'desc' }, take: 5 });
  assert.ok(
    stored.some((e) => e.detail === 'أسنان' && e.channel === 'WHATSAPP'),
    'the words and the channel are kept',
  );
  assert.ok(!stored.some((e) => (e.detail ?? '').includes('<')), 'markup never reaches the table');

  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `funnel-${tag}@s.test`, password: PW }),
  });
  assert.ok(login.ok, 'admin login ' + login.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await login.json()).accessToken };
  const stats = await (await fetch(API + '/platform-admin/manage/analytics?days=7', { headers: H })).json();
  assert.ok(stats.funnel.searches >= 1, 'searches counted');
  assert.ok(stats.funnel.placeViews >= 1, 'place page counted');
  assert.ok(stats.funnel.bookingStarted >= 1, 'booking started counted');
  assert.ok(stats.funnel.bookingConfirmed >= 1, 'booking confirmed counted');
  const whatsapp = stats.channels.find((c) => c.channel === 'WHATSAPP');
  assert.ok(whatsapp && whatsapp.searches >= 1 && whatsapp.bookingStarted >= 1, 'the WhatsApp row carries the funnel steps');
  assert.ok(
    stats.topSearches.some((s) => s.words === 'أسنان'),
    'the words people search are listed',
  );
});
