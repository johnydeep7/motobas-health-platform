// «عند مين الدوا ده؟»: the search inside the pharmacies' and labs' own catalogs. What it finds, what it refuses to
// find, and the folding that makes a patient's spelling reach the item anyway.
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
const tag = `cat${randomUUID().slice(0, 8)}`;
const ctx = {};

const catalog = async (q) => {
  const r = await fetch(`${API}/directory/catalog?q=${encodeURIComponent(q)}`);
  return { status: r.status, body: await r.json() };
};

/** A pharmacy with a published page and its own catalog, and a second one the owner took off the site. */
async function makePharmacy({ published, suffix }) {
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}${suffix}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}${suffix}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}${suffix}` } });
  const org = await prisma.organization.create({
    data: { name: `صيدلية ${tag}${suffix}`, type: 'PHARMACY', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  const listing = await prisma.directoryListing.create({
    data: {
      key: `${tag}-${suffix}`,
      kind: 'PHARMACY',
      nameAr: `صيدلية ${tag}${suffix}`,
      specialtyAr: 'صيدلية',
      villageNameAr: `V-${tag}${suffix}`,
      sources: [{ url: 'https://example.test/source' }],
      organizationId: org.id,
      verificationStatus: 'VERIFIED',
      isPublished: published,
    },
  });
  const item = (data) => prisma.facilityItem.create({ data: { branchId: branch.id, ...data } });
  return { org, branch, listing, item };
}

before(async () => {
  ({ api: API } = await startApi({}));
  ctx.open = await makePharmacy({ published: true, suffix: 'a' });
  ctx.closed = await makePharmacy({ published: false, suffix: 'b' });

  // What the pharmacy filled in for itself: a medicine, one written with a hamza, one it hid, and a category.
  ctx.panadol = await ctx.open.item({ nameAr: 'بانادول ٥٠٠ مجم', categoryAr: 'مسكن', price: 25, currency: 'EGP', isAvailable: true });
  ctx.augmentin = await ctx.open.item({
    nameAr: 'أموكسيل ٢٥٠ مجم',
    categoryAr: 'مضاد حيوي',
    price: 40,
    currency: 'EGP',
    isAvailable: false,
  });
  ctx.hidden = await ctx.open.item({ nameAr: 'فولتارين جيل', categoryAr: 'مسكن', price: 60, currency: 'EGP', isVisible: false });
  // The same words in a place the owner took off the site: it must not answer for them.
  ctx.offsite = await ctx.closed.item({ nameAr: 'بانادول ٥٠٠ مجم', categoryAr: 'مسكن', price: 20, currency: 'EGP' });
});

after(async () => {
  const orgIds = [ctx.open.org.id, ctx.closed.org.id];
  await prisma.facilityItem.deleteMany({ where: { branchId: { in: [ctx.open.branch.id, ctx.closed.branch.id] } } });
  await prisma.directoryListing.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.$disconnect();
});

test('a medicine name finds the pharmacy that lists it, with its price and its page', async () => {
  const { status, body } = await catalog('بانادول');
  assert.equal(status, 200);
  assert.equal(body.count, 1, 'only the published pharmacy answers');
  const hit = body.items[0];
  assert.equal(hit.nameAr, 'بانادول ٥٠٠ مجم');
  assert.equal(hit.price, 25);
  assert.equal(hit.currency, 'EGP');
  assert.equal(hit.isAvailable, true);
  assert.equal(hit.place.listingId, ctx.open.listing.id);
  assert.equal(hit.place.href, `/directory/place/${ctx.open.listing.id}`);
  assert.equal(hit.place.nameAr, `صيدلية ${tag}a`);
});

test('the patient spelling does not have to match the stored one', async () => {
  const bare = await catalog('اموكسيل');
  assert.equal(bare.body.count, 1, 'a missing hamza still finds the stored «أموكسيل»');
  assert.equal(bare.body.items[0].nameAr, 'أموكسيل ٢٥٠ مجم');
  assert.equal(bare.body.items[0].isAvailable, false, 'the page says it is out of stock rather than hiding it');
});

test('an item the pharmacy hid, and a place the owner took off the site, answer nothing', async () => {
  assert.equal((await catalog('فولتارين')).body.count, 0, 'a hidden item stays hidden');
  const offsite = await catalog('بانادول');
  assert.equal(
    offsite.body.items.filter((i) => i.place.listingId === ctx.closed.listing.id).length,
    0,
    'a place that is off the site takes its catalog with it',
  );
});

test('a category finds what the pharmacy files under it, after the names', async () => {
  const { body } = await catalog('مضاد');
  assert.equal(body.count, 1);
  assert.equal(body.items[0].nameAr, 'أموكسيل ٢٥٠ مجم', 'a category hit still names the item, not the category');
});

test('one letter answers nothing instead of half the catalog', async () => {
  const { status, body } = await catalog('ب');
  assert.equal(status, 200);
  assert.deepEqual(body, { query: 'ب', count: 0, items: [] });
});

test('a query nothing matches comes back empty, not as an error', async () => {
  const { status, body } = await catalog('حاجة-مش-موجودة');
  assert.equal(status, 200);
  assert.deepEqual(body.items, []);
});
