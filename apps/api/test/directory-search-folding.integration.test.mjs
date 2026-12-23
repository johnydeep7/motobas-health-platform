// «اسنان» has to find «أسنان».
//
// A patient writes the alef without a hamza, the directory stores it with one, and the two are different bytes: the
// search answered nothing at all. This is the spelling the site's own visitors use, so the test starts there and then
// checks the other direction, the ta marbuta, and the rules that must not loosen: a place the admin has not confirmed
// stays out, and a filter the visitor chose still applies.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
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
const tag = `fold${randomUUID().slice(0, 8)}`;
const ctx = {};

const search = async (query, extra = '') => {
  const r = await fetch(`${API}/directory/services?q=${encodeURIComponent(query)}${extra}`);
  return { status: r.status, body: await r.json() };
};

/** One clinic offering one service, so a search has exactly one possible answer to find or to miss. */
async function makeService({ serviceName, verified = true, villageName, suffix }) {
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}${suffix}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}${suffix}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: villageName ?? `V-${tag}${suffix}` } });
  const org = await prisma.organization.create({
    data: {
      name: `عيادة ${tag}${suffix}`,
      type: 'CLINIC',
      verificationStatus: verified ? 'VERIFIED' : 'UNVERIFIED',
    },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: serviceName, category: 'CONSULTATION' } });
  const branchService = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: service.id,
      bookingMode: 'REQUEST',
      price: 100,
      currency: 'EGP',
    },
  });
  return { gov, dist, village, org, branch, service, branchService };
}

before(async () => {
  ({ api: API } = await startApi({}));
  ctx.teeth = await makeService({ serviceName: 'كشف أسنان', suffix: 'a' });
  ctx.pharmacy = await makeService({ serviceName: 'صيدلية', suffix: 'b' });
  ctx.hidden = await makeService({ serviceName: 'كشف أسنان', verified: false, suffix: 'c' });
  ctx.otherVillage = await makeService({ serviceName: 'كشف أسنان', villageName: `قرية-${tag}`, suffix: 'd' });
});

after(async () => {
  const all = [ctx.teeth, ctx.pharmacy, ctx.hidden, ctx.otherVillage].filter((row) => row && row.org);
  const orgIds = all.map((row) => row.org.id);
  await prisma.branchService.deleteMany({ where: { branchId: { in: all.map((row) => row.branch.id) } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.medicalService.deleteMany({ where: { id: { in: all.map((row) => row.service.id) } } });
  await prisma.village.deleteMany({ where: { id: { in: all.map((row) => row.village.id) } } });
  await prisma.district.deleteMany({ where: { id: { in: all.map((row) => row.dist.id) } } });
  await prisma.governorate.deleteMany({ where: { id: { in: all.map((row) => row.gov.id) } } });
  await prisma.$disconnect();
});

const names = (body) => body.items.map((item) => item.medicalService.nameAr);

test('«اسنان» without the hamza finds «أسنان» with it', async () => {
  const { status, body } = await search('اسنان');
  assert.equal(status, 200);
  assert.ok(names(body).includes('كشف أسنان'), `expected «كشف أسنان» in ${JSON.stringify(names(body))}`);
});

test('and the hamza the other way round still finds it', async () => {
  const { body } = await search('أسنان');
  assert.ok(names(body).includes('كشف أسنان'));
});

test('a ta marbuta typed as a ha finds the same place', async () => {
  const { body } = await search('صيدليه');
  assert.ok(names(body).includes('صيدلية'));
});

test('a place the admin has not confirmed stays out of the answer', async () => {
  const { body } = await search('اسنان');
  const found = body.items.filter((item) => item.branch.organization.name === `عيادة ${tag}c`);
  assert.equal(found.length, 0, 'an unverified clinic must not answer');
});

test('the village filter still applies to a folded search', async () => {
  const { body } = await search('اسنان', `&villageId=${ctx.otherVillage.village.id}`);
  assert.equal(body.count, 1, 'only the clinic in the chosen village');
  assert.equal(body.items[0].branch.id, ctx.otherVillage.branch.id);
});

test('words that match nothing still answer nothing', async () => {
  const { body } = await search('كلمه-لا-توجد-اطلاقا');
  assert.equal(body.count, 0);
});
