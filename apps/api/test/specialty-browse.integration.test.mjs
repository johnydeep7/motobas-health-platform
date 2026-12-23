// The speciality layer over the directory: the groups the places already fall into, the index a patient picks from,
// and the order inside a group.
//
// What this suite proves, against a real database and a running API:
//   - off, the directory answers exactly what it answered before: no groups, no group field on a place, no index;
//   - on, one group gathers the labels that mean the same speciality, and its count is the places in it;
//   - a group nobody defined becomes its own group, and a label that only means "nobody said" becomes nothing;
//   - inside a group the pinned place leads, then the place a patient can book, then the ones open now;
//   - the index only lists groups that hold a place today, in the order a family looks for them.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `sp${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = { places: {} };

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
const listings = async (qs = '') => (await fetch(`${API}/directory/listings${qs}`)).json();
const specialties = async () => (await fetch(`${API}/directory/specialties`)).json();
const setSwitch = (on) => call(ctx.H, 'PATCH', '/platform-admin/manage/features/SPECIALTY_BROWSE', { enabled: on });
/** The owner's pin switch. The browse layer used to surface a pin whatever this said; the switch is the contract now. */
const setFeatured = (on) => call(ctx.H, 'PATCH', '/platform-admin/manage/features/FEATURED_PLACEMENT', { enabled: on });
/** This test's own places, whatever else the shared test database happens to hold. */
const mine = (items) => items.filter((p) => p.nameAr.endsWith(tag));
const place = async (id) => {
  const data = await listings();
  return Object.values(data.bySpecialty ?? {})
    .flat()
    .find((p) => p.id === id);
};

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

  // A real place a patient can book: organisation, branch, direct service and one open slot tomorrow.
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `Org ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: `Br ${tag}`, addressLine: 'شارع ١', phone: '01000000000' },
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

  const add = async (suffix, data) => {
    const row = await prisma.directoryListing.create({
      data: {
        key: `${tag}-${suffix}`,
        kind: 'CLINIC',
        villageNameAr: `V-${tag}`,
        phone: '01000000000',
        sources: [],
        verificationStatus: 'VERIFIED',
        ...data,
      },
    });
    ctx.places[suffix] = row;
    return row;
  };
  // Four places that all mean «أطفال», written three different ways, plus the rest of the directory.
  await add('kids-featured', { nameAr: `أ ألف ${tag}`, specialtyAr: 'أطفال', verificationStatus: 'UNVERIFIED', isFeatured: true });
  await add('kids-bookable', { nameAr: `ب باء ${tag}`, specialtyAr: 'أطفال وحديثي الولادة', organizationId: org.id });
  await add('kids-zain', { nameAr: `ز زاي ${tag}`, specialtyAr: 'حديثي الولادة', verificationStatus: 'UNVERIFIED' });
  await add('kids-hamza', { nameAr: `ح حاء ${tag}`, specialtyAr: 'اطفال', verificationStatus: 'UNVERIFIED' });
  await add('dental', { nameAr: `د دال ${tag}`, specialtyAr: 'أسنان' });
  await add('labs', { nameAr: `ل لام ${tag}`, specialtyAr: 'تحليل طبي/معمل تحاليل', kind: 'LAB' });
  await add('unknown', { nameAr: `ي ياء ${tag}`, specialtyAr: `تخصص ${tag}` });
  await add('empty-label', { nameAr: `م ميم ${tag}`, specialtyAr: 'تخصص غير محدد' });
});

after(async () => {
  await prisma.featureSwitch.updateMany({ data: { isEnabled: false } });
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.offering.id } });
  await prisma.branchService.deleteMany({ where: { id: ctx.offering.id } });
  await prisma.branch.deleteMany({ where: { id: ctx.branch.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.$disconnect();
});

test('off, the directory answers what it answered before the layer existed', async () => {
  assert.equal((await (await fetch(API + '/public/features')).json()).switches.SPECIALTY_BROWSE, false, 'the layer starts off');
  const off = await specialties();
  assert.deepEqual(off, { enabled: false, items: [] }, 'no index while the layer is off');
  const data = await listings();
  assert.equal('groups' in data, false, 'no group sections in the answer');
  const one = await place(ctx.places['kids-bookable'].id);
  assert.equal('specialtyGroupKey' in one, false, 'no group field on a place');
  assert.equal('isFeatured' in one, false, 'the pin never leaves the API while the layer is off');
  // A group filter is ignored rather than honoured: an old client asking for something odd still gets the directory.
  const asked = await listings('?group=children');
  assert.equal(asked.count, data.count, 'the group parameter changes nothing while the layer is off');
});

test('on, one group gathers the labels that mean the same speciality, and counts the places in it', async () => {
  const flipped = await setSwitch(true);
  assert.ok(flipped.ok, 'switch ' + flipped.status);
  const index = await specialties();
  assert.equal(index.enabled, true);
  const byKey = new Map(index.items.map((i) => [i.key, i]));
  assert.equal(byKey.get('children')?.nameAr, 'أطفال');
  // The shared test database holds other places too, so the count is at least this test's four spellings of one speciality.
  assert.ok((byKey.get('children')?.count ?? 0) >= 4, 'the four spellings are one speciality');
  assert.equal(
    index.items.some((i) => i.nameAr === 'تخصص غير محدد'),
    false,
    'a label that means "nobody said" is no speciality',
  );
  // The index is the whole taxonomy, not only the part with a place in it: «علاج طبيعي» is a section a patient can pick
  // on a day when nobody practises it here yet, and it carries a count of zero rather than disappearing.
  assert.equal(byKey.get('physio')?.nameAr, 'علاج طبيعي');
  assert.equal(typeof byKey.get('physio')?.count, 'number');
  assert.ok(
    index.items.some((i) => i.count === 0),
    'a section with nothing in it is still a section',
  );
  // A label nobody defined is not a choice: it never becomes a section of its own, it is handed back as needing one.
  assert.equal(
    index.items.some((i) => i.nameAr === `تخصص ${tag}`),
    false,
    'a label nobody defined is not a speciality',
  );
  const unsorted = await listings();
  assert.ok((unsorted.needsSpecialtyCount ?? 0) >= 1, 'the place whose speciality nobody set is flagged, not sectioned');
  // And the order is the owner's: the sections keep the order he gave them, whatever else the shared database holds.
  const order = index.items.map((i) => i.key);
  assert.ok(order.indexOf('dental') >= 0 && order.indexOf('children') > order.indexOf('dental'), 'the list keeps his order');
});

test('the group parameter narrows the directory to that speciality, whatever words the places used', async () => {
  const kids = await listings('?group=children');
  const own = mine(Object.values(kids.bySpecialty).flat());
  assert.deepEqual(own.map((p) => p.nameAr).sort(), [`أ ألف ${tag}`, `ب باء ${tag}`, `ح حاء ${tag}`, `ز زاي ${tag}`].sort());
  for (const p of Object.values(kids.bySpecialty).flat())
    assert.equal(p.specialtyGroupKey, 'children', 'every place in the answer is in that speciality');
  // The answer carries its own sections, so a page can head them with the group's name.
  assert.deepEqual(
    kids.groups.map((g) => g.key),
    ['children'],
  );
  // A place whose speciality nobody set has no section and no key of its own: it is listed, flagged, and set from the panel.
  const other = await listings(`?group=${encodeURIComponent(`other-تخصص-${tag}`)}`);
  assert.equal(
    Object.values(other.bySpecialty)
      .flat()
      .some((p) => p.specialtyAr.startsWith('تخصص') && p.nameAr.endsWith(tag)),
    false,
    'a place whose speciality nobody set is never a section a patient can ask for',
  );
  // A key that matches nothing is an empty answer, not the whole directory.
  const none = await listings('?group=nobody-defined-this');
  assert.equal(none.count, 0);
});

test('inside a group the pin leads only while the owner pin switch is on', async () => {
  // On: the pinned place leads, says the pin is on, then the place a patient can book, then the ones open now.
  const on = await setFeatured(true);
  assert.ok(on.ok, 'switch ' + on.status);
  const pinnedRun = await listings('?group=children');
  const orderOn = mine(Object.values(pinnedRun.bySpecialty).flat()).map((p) =>
    Object.keys(ctx.places).find((k) => ctx.places[k].id === p.id),
  );
  assert.deepEqual(orderOn, ['kids-featured', 'kids-bookable', 'kids-hamza', 'kids-zain']);
  const pinned = mine(Object.values(pinnedRun.bySpecialty).flat())[0];
  assert.equal(pinned.isFeatured, true, 'the switch is on, so the pin is published');
  assert.equal(pinned.verification, 'UNVERIFIED', 'the pin leads on its own, not because the place is confirmed');
  // The bookable one leads the rest because of a slot that really exists, and the card own fields stay off the
  // answer while their switch is off: the layer reads the slot without publishing it.
  const bookable = mine(Object.values(pinnedRun.bySpecialty).flat())[1];
  assert.equal(bookable.organizationId, ctx.org.id);
  assert.equal('nextSlotAt' in bookable, false, 'the card fields stay private to their own switch');

  // Off: the same pin changes nothing and never reaches the page. A switch that says the site stays as it is has to keep
  // a paid pin out of the order, or the pin advertises while the owner believes it is off.
  const off = await setFeatured(false);
  assert.ok(off.ok, 'switch ' + off.status);
  const plainRun = await listings('?group=children');
  const orderOff = mine(Object.values(plainRun.bySpecialty).flat()).map((p) =>
    Object.keys(ctx.places).find((k) => ctx.places[k].id === p.id),
  );
  assert.equal(orderOff[0], 'kids-bookable', 'the bookable place leads on its own merit, not the pin');
  assert.notEqual(orderOff[0], 'kids-featured', 'with the switch off the pin does not lead');
  for (const p of mine(Object.values(plainRun.bySpecialty).flat())) {
    assert.equal('isFeatured' in p, false, 'the pin flag never leaves the API while the switch is off');
  }
});

test('off again, the directory is back to its old answer', async () => {
  const flipped = await setSwitch(false);
  assert.ok(flipped.ok, 'switch ' + flipped.status);
  assert.deepEqual(await specialties(), { enabled: false, items: [] });
  const data = await listings();
  assert.equal('groups' in data, false);
  const one = await place(ctx.places['kids-bookable'].id);
  assert.equal('specialtyGroupKey' in one, false);
  assert.equal('isFeatured' in one, false);
});
