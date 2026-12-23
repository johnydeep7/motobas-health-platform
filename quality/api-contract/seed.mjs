// Fixtures for the API contract run (Bruno) and the k6 smoke script.
//
// Everything here is written into a throwaway database: the same one `npm run test:db:up` starts, or the
// postgres service the CI job runs. Nothing connects to the live database, and no value that matters is
// stored in the repository: the two passwords arrive in the environment at run time.
//
//   DATABASE_URL=postgresql://... STAFF_PASSWORD=... ADMIN_PASSWORD=... node quality/api-contract/seed.mjs
//
// It prints one JSON object on stdout. The runner (quality/api-contract/run.mjs) reads it and hands the
// values to Bruno as environment variables, so the collection never hard-codes an id.

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

/** The built client, the same one the API itself runs. `npm run build:api` produces it. */
const clientPath = path.join(repoRoot, 'apps', 'api', 'dist', 'generated', 'prisma', 'client.js');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function assertThrowawayDatabase(url) {
  if (!url) throw new Error('DATABASE_URL is not set. Start a throwaway database with `npm run test:db:up`.');
  const host = new URL(url).hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host) || process.env.ALLOW_LIVE_TEST_DB === '1') return host;
  throw new Error(
    `Refusing to seed ${host}: these fixtures write real rows. Use a throwaway database, or set ALLOW_LIVE_TEST_DB=1 deliberately.`,
  );
}

/** Cairo wall-clock date, as the directory and the booking pages read it (YYYY-MM-DD). */
export function cairoDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function cairoOffsetMinutes(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return (asUtc - date.getTime()) / 60_000;
}

/** A Cairo wall-clock time on a Cairo calendar date, as the instant the database stores. */
export function cairoInstant(dateText, timeText) {
  const [y, m, d] = dateText.split('-').map(Number);
  const [hh, mm] = timeText.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let instant = wall;
  for (let i = 0; i < 2; i += 1) instant = wall - cairoOffsetMinutes(new Date(instant)) * 60_000;
  return new Date(instant);
}

export function addDays(dateText, days) {
  const [y, m, d] = dateText.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const LISTING_KEY = 'contract-fixture';

/**
 * Creates the fixtures the collection needs and returns their identifiers. Re-runnable: the rows it owns are
 * deleted first, so a second run starts from the same state.
 */
export async function seedFixtures({
  prisma,
  staffPassword,
  adminPassword,
  staffEmail = 'contract.staff@motobas.test',
  adminEmail = 'contract.admin@motobas.test',
}) {
  if (!staffPassword || !adminPassword) throw new Error('STAFF_PASSWORD and ADMIN_PASSWORD must be set for the run.');
  const argon2 = require('argon2');

  // --- clean the fixtures this script owns (bookings and slots cascade from the branch service) ---
  const previousListings = await prisma.directoryListing.findMany({ where: { key: { startsWith: LISTING_KEY } }, select: { id: true } });
  if (previousListings.length) await prisma.directoryListing.deleteMany({ where: { id: { in: previousListings.map((l) => l.id) } } });
  const previousOrgs = await prisma.organization.findMany({ where: { name: { startsWith: 'عيادة العقد' } }, select: { id: true } });
  if (previousOrgs.length) {
    const ids = previousOrgs.map((o) => o.id);
    const branchIds = (await prisma.branch.findMany({ where: { organizationId: { in: ids } }, select: { id: true } })).map((b) => b.id);
    await prisma.booking.deleteMany({ where: { branchId: { in: branchIds } } });
    await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.user.deleteMany({ where: { email: { in: [staffEmail.toLowerCase(), adminEmail.toLowerCase()] } } });
  await prisma.platformAdmin.deleteMany({ where: { email: adminEmail.toLowerCase() } });

  // --- place and clinic ---
  const governorate =
    (await prisma.governorate.findFirst({ where: { nameAr: 'كفر الشيخ' } })) ??
    (await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } }));
  const district = await prisma.district.upsert({
    where: { governorateId_nameAr: { governorateId: governorate.id, nameAr: 'مطوبس' } },
    update: {},
    create: { governorateId: governorate.id, nameAr: 'مطوبس' },
  });
  const village = await prisma.village.upsert({
    where: { districtId_nameAr: { districtId: district.id, nameAr: 'مطوبس' } },
    update: {},
    create: { districtId: district.id, nameAr: 'مطوبس' },
  });
  const otherVillage = await prisma.village.upsert({
    where: { districtId_nameAr: { districtId: district.id, nameAr: 'أبو غنيمة' } },
    update: {},
    create: { districtId: district.id, nameAr: 'أبو غنيمة' },
  });

  const organization = await prisma.organization.create({
    data: {
      name: 'عيادة العقد الآلي',
      type: 'CLINIC',
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
      description: 'عيادة تُستخدم لاختبار عقد الـ API فقط.',
    },
  });
  const branch = await prisma.branch.create({
    data: {
      organizationId: organization.id,
      villageId: village.id,
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية، مطوبس',
      phone: '+2047000000',
      isActive: true,
    },
  });
  await prisma.branchHours.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ branchId: branch.id, weekday, opensAt: '09:00', closesAt: '17:00' })),
  });

  const medicalService =
    (await prisma.medicalService.findFirst({ where: { nameAr: 'كشف باطنة' } })) ??
    (await prisma.medicalService.create({ data: { nameAr: 'كشف باطنة', category: 'CONSULTATION', isActive: true } }));
  const branchService = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: medicalService.id,
      bookingMode: 'DIRECT',
      durationMinutes: 20,
      capacity: 1,
      price: 100,
      currency: 'EGP',
      isActive: true,
    },
  });
  const requestService = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: medicalService.id,
      bookingMode: 'REQUEST',
      durationMinutes: 20,
      capacity: 1,
      price: 100,
      currency: 'EGP',
      isActive: true,
    },
  });
  await prisma.scheduleRule.create({
    data: {
      branchServiceId: branchService.id,
      weekday: new Date().getUTCDay(),
      startTime: '09:00',
      endTime: '13:00',
      effectiveFrom: new Date(cairoDate()),
    },
  });

  // --- bookable slots: tomorrow and the day after, in Cairo wall-clock time ---
  const today = cairoDate();
  const slotDate = addDays(today, 1);
  const nextDay = addDays(today, 2);
  const slotPlan = [
    { date: slotDate, time: '10:00' },
    { date: slotDate, time: '10:20' },
    { date: slotDate, time: '10:40' },
    { date: slotDate, time: '11:00' },
    { date: nextDay, time: '10:00' },
  ];
  const slots = [];
  for (const [index, plan] of slotPlan.entries()) {
    const startsAt = cairoInstant(plan.date, plan.time);
    const slot = await prisma.availabilitySlot.create({
      data: {
        branchServiceId: branchService.id,
        slotKey: `contract-${plan.date}-${plan.time}-${index}`,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 20 * 60_000),
        capacity: 1,
        bookedCount: 0,
        status: 'OPEN',
      },
    });
    slots.push({ id: slot.id, date: plan.date, time: plan.time });
  }

  // One slot on the request-mode service: reception can only confirm a request onto a slot of that same service.
  const requestStart = cairoInstant(nextDay, '12:00');
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: requestService.id,
      slotKey: `contract-request-${nextDay}`,
      startsAt: requestStart,
      endsAt: new Date(requestStart.getTime() + 20 * 60_000),
      capacity: 1,
      bookedCount: 0,
      status: 'OPEN',
    },
  });

  // --- the directory: one verified pharmacy, one place linked to the clinic, one unverified lab ---
  const listingBase = { sources: [], fieldStatus: {}, conflicts: [] };
  await prisma.directoryListing.createMany({
    data: [
      {
        ...listingBase,
        key: `${LISTING_KEY}:pharmacy`,
        kind: 'PHARMACY',
        nameAr: 'صيدلية النور',
        specialtyAr: 'صيدليات',
        villageNameAr: 'مطوبس',
        addressText: 'شارع المستشفى',
        phone: '+2047000011',
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
        verifiedBy: 'contract-seed',
      },
      {
        ...listingBase,
        key: `${LISTING_KEY}:clinic`,
        kind: 'CLINIC',
        nameAr: 'عيادة العقد الآلي',
        specialtyAr: 'باطنة',
        villageNameAr: 'مطوبس',
        addressText: 'شارع الجمهورية',
        phone: '+2047000012',
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
        verifiedBy: 'contract-seed',
        organizationId: organization.id,
      },
      {
        ...listingBase,
        key: `${LISTING_KEY}:lab`,
        kind: 'LAB',
        nameAr: 'معمل الحياة',
        specialtyAr: 'معامل تحاليل',
        villageNameAr: 'أبو غنيمة',
        addressText: 'شارع المدرسة',
        verificationStatus: 'UNVERIFIED',
      },
    ],
  });
  const pharmacy = await prisma.directoryListing.findUnique({ where: { key: `${LISTING_KEY}:pharmacy` }, select: { id: true } });
  const linkedClinic = await prisma.directoryListing.findUnique({ where: { key: `${LISTING_KEY}:clinic` }, select: { id: true } });

  // --- one receptionist with a password that arrived in the environment, one platform administrator ---
  const staff = await prisma.user.create({
    data: {
      email: staffEmail.toLowerCase(),
      displayName: 'موظف الاستقبال',
      status: 'ACTIVE',
      passwordHash: await argon2.hash(staffPassword, { type: argon2.argon2id }),
      memberships: { create: { organizationId: organization.id, role: 'RECEPTION', status: 'ACTIVE' } },
    },
  });
  await prisma.platformAdmin.create({
    data: {
      email: adminEmail.toLowerCase(),
      displayName: 'مدير المنصة',
      passwordHash: await argon2.hash(adminPassword, { type: argon2.argon2id }),
    },
  });

  return {
    slotDate,
    nextSlotDate: nextDay,
    serviceQuery: 'كشف باطنة',
    listingQuery: 'صيدلية النور',
    pharmacyListingId: pharmacy.id,
    linkedListingId: linkedClinic.id,
    organizationId: organization.id,
    branchId: branch.id,
    branchServiceId: branchService.id,
    requestServiceId: requestService.id,
    slotIds: slots.map((s) => s.id),
    slotTime: slots[0].time,
    staffEmail: staff.email,
    staffUserId: staff.id,
    adminEmail: adminEmail.toLowerCase(),
    otherVillageName: otherVillage.nameAr,
  };
}

async function main() {
  const { PrismaClient } = await import(clientPath);
  const { PrismaPg } = require('@prisma/adapter-pg');
  const pg = require('pg');
  assertThrowawayDatabase(process.env.DATABASE_URL);
  const prisma = new PrismaClient({
    adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
  });
  try {
    const fixtures = await seedFixtures({
      prisma,
      staffPassword: process.env.STAFF_PASSWORD,
      adminPassword: process.env.ADMIN_PASSWORD,
      staffEmail: process.env.STAFF_EMAIL,
      adminEmail: process.env.ADMIN_EMAIL,
    });
    process.stdout.write(`${JSON.stringify(fixtures)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
