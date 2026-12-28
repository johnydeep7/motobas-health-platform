// Directory seed: unverified entries never public, import is idempotent, admin verify flow, counts.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const { importDirectory, validateEntries, computeFieldStatus, canonicalLabels } = await import(
  pathToFileURL(path.join(repo, 'scripts/lib/directory-import.mjs')).href
);
const seed = JSON.parse(readFileSync(path.join(repo, 'prisma/seed/directory-metoubes.json'), 'utf8'));
const J = { 'content-type': 'application/json' };
const tag = randomUUID().slice(0, 6);
// Isolate this test's rows with a unique key prefix and specialty.
const data = {
  retrievedAt: '2026-11-26',
  entries: seed.entries.slice(0, 6).map((e) => ({ ...e, key: `${tag}-${e.key}`, specialtyAr: `ت${tag}-${e.specialtyAr}` })),
};

before(async () => {
  ({ api: API } = await startApi({ env: { RATE_LIMIT_MULTIPLIER: '100', DIRECTORY_SHOW_UNVERIFIED: 'false' } }));
  await prisma.platformAdmin.create({
    data: { email: `dir-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash('Correct-Horse-9'), status: 'ACTIVE' },
  });
});
after(async () => {
  await prisma.directoryListing.deleteMany({ where: { OR: [{ key: { startsWith: tag } }, { key: `variant-${tag}` }] } });
  await prisma.$disconnect();
});

test('seed file is valid, sourced, never pre-verified', () => {
  validateEntries(seed.entries);
  assert.ok(seed.entries.length >= 20);
  for (const e of seed.entries) assert.ok(e.sources.length >= 1);
  assert.throws(() => validateEntries([{ ...seed.entries[0], sources: [] }]));
  assert.throws(() => validateEntries([{ ...seed.entries[0], verificationStatus: 'VERIFIED' }]));
});

test('corroboration rules: two different publishers needed, conflicts never corroborate', () => {
  const base = {
    sources: [{ url: 'https://a.example/x' }, { url: 'https://b.example/y' }, { url: 'https://www.a.example/z' }],
    addressText: 'x',
    phone: '1',
    fieldEvidence: {
      addressText: ['https://a.example/x', 'https://www.a.example/z'],
      phone: ['https://a.example/x', 'https://b.example/y'],
    },
    conflicts: [],
  };
  const s = computeFieldStatus(base);
  assert.equal(s.addressText, 'SINGLE', 'same publisher twice is one source');
  assert.equal(s.phone, 'CORROBORATED');
  assert.equal(s.existence, 'CORROBORATED');
  assert.equal(computeFieldStatus({ ...base, conflicts: [{ field: 'phone', note: 'n' }] }).phone, 'CONFLICT');
  assert.equal(computeFieldStatus({ ...base, phone: null }).phone, 'MISSING');
  assert.equal(computeFieldStatus({ ...base, conflicts: [{ field: 'village', note: 'n' }] }).existence, 'CONFLICT');
  assert.throws(
    () => validateEntries([{ ...seed.entries[0], fieldEvidence: { addressText: ['https://z.example/'], phone: [] } }]),
    /not among its sources/,
  );
  // the real seed: the Reda Elqady conflict is resolved by the official site, and a phone conflict is never stored as a phone
  const reda = seed.entries.find((e) => e.key === 'doctor-reda-elqady');
  assert.equal(computeFieldStatus(reda).addressText, 'CORROBORATED');
  for (const e of seed.entries)
    for (const c of e.conflicts ?? []) if (c.field === 'phone') assert.equal(e.phone, null, `${e.key} stores a conflicted phone`);
});

test('import is idempotent and lands UNVERIFIED', async () => {
  const a = await importDirectory(prisma, data);
  assert.equal(a.created, 6);
  const b = await importDirectory(prisma, data);
  assert.deepEqual([b.created, b.updated], [0, 6]);
  const rows = await prisma.directoryListing.findMany({ where: { key: { startsWith: tag } } });
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.verificationStatus === 'UNVERIFIED'));
  assert.ok(rows.every((r) => r.fieldStatus && typeof r.fieldStatus.existence === 'string'));
});

test('label variants collapse to one canonical specialty and village, and only labels are touched', async () => {
  assert.deepEqual(canonicalLabels({ specialtyAr: 'أطفال وحديثي ولادة', villageNameAr: 'أبيانه' }), {
    specialtyAr: 'أطفال وحديثي الولادة',
    villageNameAr: 'إبيانة',
  });
  const plain = { specialtyAr: 'أسنان', villageNameAr: 'مطوبس' };
  assert.deepEqual(canonicalLabels(plain), plain);
  assert.deepEqual(
    canonicalLabels(canonicalLabels({ specialtyAr: 'أطفال وحديثي ولادة', villageNameAr: 'أبيانه' })),
    canonicalLabels({ specialtyAr: 'أطفال وحديثي ولادة', villageNameAr: 'أبيانه' }),
  );
  const variant = { ...seed.entries[0], key: `variant-${tag}`, specialtyAr: 'أطفال وحديثي ولادة', villageNameAr: 'أبيانه' };
  await importDirectory(prisma, { retrievedAt: '2026-11-29', entries: [variant] });
  const row = await prisma.directoryListing.findUnique({ where: { key: `variant-${tag}` } });
  assert.equal(row.specialtyAr, 'أطفال وحديثي الولادة');
  assert.equal(row.villageNameAr, 'إبيانة');
  assert.equal(row.nameAr, variant.nameAr, 'name is stored as the source gave it');
});

test('unverified entries are not public', async () => {
  const r = await (await fetch(API + '/directory/listings')).json();
  const all = Object.values(r.bySpecialty).flat();
  // This fixture's own rows carry a per-run specialty, so the check holds even when the live directory already
  // holds a verified place with the same name as a seed entry.
  assert.ok(!all.some((x) => (x.specialtyAr ?? '').startsWith(`ت${tag}`)));
  assert.ok(!JSON.stringify(r).includes('retrievedAt'));
});

test('with the default setting, unverified places are public but marked and still leak nothing', async () => {
  // The same server with the setting left at its default: an empty value, not the string "false".
  const second = await startApi({ env: { RATE_LIMIT_MULTIPLIER: '100', DIRECTORY_SHOW_UNVERIFIED: '' } });
  const api = second.api;
  try {
    const spec = data.entries[1].specialtyAr;
    const r = await (await fetch(api + '/directory/listings?specialty=' + encodeURIComponent(spec))).json();
    const rows = r.bySpecialty[spec] ?? [];
    assert.ok(rows.length >= 1, 'unverified row is listed by default');
    assert.equal(rows[0].verification, 'UNVERIFIED');
    assert.equal(rows[0].sources, undefined);
    assert.equal(rows[0].notes, undefined);
    assert.equal(r.unverified >= 1, true);
    const rejected = await prisma.directoryListing.findFirst({ where: { key: { startsWith: tag }, verificationStatus: 'REJECTED' } });
    assert.ok(!rejected, 'no rejected rows in this fixture');
  } finally {
    second.stop();
  }
});

test('admin only: list, counts, verify -> public, re-import keeps the decision', async () => {
  assert.equal((await fetch(API + '/platform-admin/directory-listings')).status, 401);
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `dir-${tag}@s.test`, password: 'Correct-Horse-9' }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const list = await (await fetch(API + '/platform-admin/directory-listings', { headers: H })).json();
  const mine = list.items.filter((i) => i.key.startsWith(tag));
  assert.equal(mine.length, 6);
  assert.ok(mine[0].sources[0].url.startsWith('http'));
  const spec = data.entries[0].specialtyAr;
  assert.ok(list.countsBySpecialty[spec].UNVERIFIED >= 1);
  const target = mine.find((i) => i.specialtyAr === spec);
  const rv = await fetch(API + `/platform-admin/directory-listings/${target.id}/review`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'VERIFIED', reason: 'confirmed by phone with the provider' }),
  });
  assert.ok(rv.ok, 'review ' + rv.status);
  const pub = await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(spec))).json();
  assert.equal(pub.count, 1);
  assert.equal(pub.bySpecialty[spec][0].nameAr, target.nameAr);
  assert.equal(pub.bySpecialty[spec][0].sources, undefined);
  assert.equal(pub.bySpecialty[spec][0].notes, undefined);
  const again = await importDirectory(prisma, data);
  assert.equal(again.skippedDecided, 1);
  assert.equal((await prisma.directoryListing.findUnique({ where: { id: target.id } })).verificationStatus, 'VERIFIED');
  const audit = await prisma.auditLog.count({
    where: { entityType: 'DirectoryListing', entityId: target.id, action: 'DIRECTORY_LISTING_VERIFIED' },
  });
  assert.equal(audit, 1);
  const rj = await fetch(API + `/platform-admin/directory-listings/${target.id}/review`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'REJECTED', reason: 'closed down' }),
  });
  assert.ok(rj.ok);
  assert.equal((await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(spec))).json()).count, 0);
});

test('the show/hide switch next to a name: hidden leaves the public directory, shown comes back', async () => {
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `dir-${tag}@s.test`, password: 'Correct-Horse-9' }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const listing = await prisma.directoryListing.findFirst({ where: { key: { startsWith: tag }, verificationStatus: 'UNVERIFIED' } });
  assert.ok(listing, 'an untouched fixture place exists');
  const publicCount = async () =>
    (await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(listing.specialtyAr))).json()).count;
  // This suite runs with DIRECTORY_SHOW_UNVERIFIED=false, so the place is made public the normal way first.
  const rv = await fetch(API + `/platform-admin/directory-listings/${listing.id}/review`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'VERIFIED', reason: 'confirmed by phone with the provider' }),
  });
  assert.ok(rv.ok, 'review ' + rv.status);
  const before = await publicCount();
  assert.ok(before >= 1, 'the place is public before it is hidden');
  const visibility = (active) =>
    fetch(API + `/platform-admin/manage/directory-listings/${listing.id}/visibility`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ active }),
    });

  const hide = await visibility(false);
  assert.ok(hide.ok, 'hide ' + hide.status);
  const closed = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(closed.isPublished, false, 'the switch writes the published field');
  // Closing a place says nothing about whether he checked it: the review state survives the switch.
  assert.equal(closed.verificationStatus, 'VERIFIED');
  assert.equal(await publicCount(), before - 1, 'a closed place is off the public page');
  assert.equal((await fetch(API + `/directory/listings/${listing.id}/booking`)).status, 404, 'and its own page has nothing to answer with');
  assert.equal(
    await prisma.auditLog.count({
      where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_DEACTIVATED' },
    }),
    1,
  );
  const auditRow = await prisma.auditLog.findFirst({
    where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_DEACTIVATED' },
  });
  assert.ok(auditRow.reason.length >= 3, 'the switch is audited with a reason even when nobody typed one');
  assert.equal(auditRow.metadata.previousPublished, true, 'the audit row carries the state it came from');
  assert.equal(auditRow.metadata.newPublished, false, 'and the state it went to');

  const show = await visibility(true);
  assert.ok(show.ok, 'show ' + show.status);
  const row = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(row.isPublished, true);
  assert.equal(row.verificationStatus, 'VERIFIED', 'opening it back does not touch the review state either');
  assert.equal(await publicCount(), before, 'the place is back on the public page');
  assert.equal(
    await prisma.auditLog.count({ where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_ACTIVATED' } }),
    1,
  );

  // Tapping the switch on the side it is already on is not a change: no second audit row.
  assert.equal((await visibility(true)).ok, true);
  assert.equal(
    await prisma.auditLog.count({ where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_ACTIVATED' } }),
    1,
  );

  // The switch is admin-only, and it answers 404 for a place that does not exist.
  assert.equal(
    (
      await fetch(API + `/platform-admin/manage/directory-listings/${listing.id}/visibility`, {
        method: 'POST',
        headers: J,
        body: JSON.stringify({ active: false }),
      })
    ).status,
    401,
  );
  assert.equal((await visibility(false)).ok, true);
  const missing = await fetch(API + '/platform-admin/manage/directory-listings/00000000-0000-4000-8000-000000000000/visibility', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ active: false }),
  });
  assert.equal(missing.status, 404);
  assert.equal((await visibility(true)).ok, true);
});

test('a place added today starts online, and rejecting it takes it off the site', async () => {
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `dir-${tag}@s.test`, password: 'Correct-Horse-9' }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const created = await fetch(API + '/platform-admin/manage/directory-listings', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      kind: 'CLINIC',
      nameAr: `عيادة النشر ${tag}`,
      specialtyAr: 'أطفال',
      villageNameAr: 'مطوبس',
      sources: [{ url: 'https://example.test/kids', label: 'دليل تجريبي' }],
    }),
  });
  assert.ok(created.ok, 'create ' + created.status);
  const listing = await created.json();
  // The places being added now must all start open, so nobody has to set the field when a row is created.
  const fresh = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(fresh.isPublished, true, 'a new place starts visible');
  assert.equal(fresh.verificationStatus, 'UNVERIFIED');

  const publicCount = async () => (await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent('أطفال'))).json()).count;
  const before = await publicCount();
  const review = (decision) =>
    fetch(API + `/platform-admin/directory-listings/${listing.id}/review`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ decision, reason: 'قرار من الاختبار' }),
    });
  assert.ok((await review('VERIFIED')).ok);
  assert.equal(await publicCount(), before + 1, 'a confirmed, visible place is on the public page');

  assert.ok((await review('REJECTED')).ok);
  const rejected = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(rejected.verificationStatus, 'REJECTED');
  assert.equal(rejected.isPublished, false, 'a rejected place leaves the site with the decision');
  assert.equal(await publicCount(), before, 'and it is gone from the public page');

  // The switch still owns publication: it can put the place back, and a rejection is cleared with it, because a
  // rejected place is held back by its review state rather than by the switch.
  const shown = await fetch(API + `/platform-admin/manage/directory-listings/${listing.id}/visibility`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ active: true, reason: 'رجعته بعد ما راجعته تاني' }),
  });
  assert.ok(shown.ok, 'show ' + shown.status);
  const after = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(after.isPublished, true);
  assert.equal(after.verificationStatus, 'UNVERIFIED', 'showing it back clears the rejection it was held by');
  const restore = await prisma.auditLog.findFirst({
    where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_ACTIVATED' },
  });
  assert.equal(restore.metadata.restoredFrom, 'REJECTED', 'and the audit row keeps the state it came from');
  // This suite runs with DIRECTORY_SHOW_UNVERIFIED=false, so the deployment rule still keeps a place that is not
  // confirmed off the page. Production runs with it on, where the switch alone decides.
  assert.equal(await publicCount(), before);
});

test('opening hours: an admin saves the week, the public listing carries it, impossible weeks are refused', async () => {
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `dir-${tag}@s.test`, password: 'Correct-Horse-9' }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const listing = await prisma.directoryListing.findFirst({
    where: { key: { startsWith: tag }, specialtyAr: data.entries[2].specialtyAr },
  });
  assert.ok(listing, 'fixture listing exists');
  const url = API + `/platform-admin/manage/directory-listings/${listing.id}/hours`;
  const save = (body) =>
    fetch(url, { method: 'PUT', headers: H, body: JSON.stringify({ reason: 'hours read from the published listing', ...body }) });

  // Nothing published yet: hours is null, so the page can say "unknown" instead of showing a blank or invented week.
  const listBefore = await (await fetch(API + '/platform-admin/manage/directory-listings', { headers: H })).json();
  assert.equal(listBefore.items.find((i) => i.id === listing.id).hours, null);

  const ok = await save({
    note: 'الفترة المسائية بالتليفون',
    days: [
      {
        weekday: 0,
        closed: false,
        windows: [
          { opensAt: '9:00', closesAt: '14:00' },
          { opensAt: '17:00', closesAt: '22:00' },
        ],
      },
      { weekday: 5, closed: true, windows: [] },
    ],
  });
  assert.ok(ok.ok, 'hours saved ' + ok.status);
  const saved = await ok.json();
  assert.equal(saved.hours.days.length, 7);
  assert.deepEqual(saved.hours.days[0].windows, [
    { opensAt: '09:00', closesAt: '14:00', endsNextDay: false },
    { opensAt: '17:00', closesAt: '22:00', endsNextDay: false },
  ]);
  assert.equal(saved.hours.days[5].closed, true);
  assert.deepEqual(
    saved.hours.days[1],
    { weekday: 1, closed: false, state: 'UNKNOWN', windows: [] },
    'a day nobody published stays unknown, not closed',
  );
  assert.equal(saved.hours.days[0].state, 'OPEN', 'a day with windows is open');
  assert.equal(saved.hours.days[5].state, 'CLOSED', 'a closed day says closed');
  assert.equal(saved.hours.note, 'الفترة المسائية بالتليفون');

  // A closed day carrying times, a closing time before its opening time, and a bad clock are all refused.
  assert.equal((await save({ days: [{ weekday: 1, closed: true, windows: [{ opensAt: '09:00', closesAt: '12:00' }] }] })).status, 400);
  assert.equal((await save({ days: [{ weekday: 1, closed: false, windows: [{ opensAt: '18:00', closesAt: '09:00' }] }] })).status, 400);
  assert.equal((await save({ days: [{ weekday: 1, closed: false, windows: [{ opensAt: '25:00', closesAt: '26:00' }] }] })).status, 400);
  assert.equal((await save({ days: [{ weekday: 9, closed: true, windows: [] }] })).status, 400);
  assert.equal(await prisma.directoryListingHours.count({ where: { listingId: listing.id } }), 3, 'a refused save changes nothing');

  // The public listing carries the week once the place is public, and the audit log keeps the change.
  const rv = await fetch(API + `/platform-admin/directory-listings/${listing.id}/review`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'VERIFIED', reason: 'confirmed by phone with the provider' }),
  });
  assert.ok(rv.ok, 'review ' + rv.status);
  const pub = await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(listing.specialtyAr))).json();
  const row = (pub.bySpecialty[listing.specialtyAr] ?? []).find((x) => x.id === listing.id);
  assert.ok(row, 'verified place is public');
  assert.equal(row.hours.days[0].windows.length, 2);
  assert.equal(row.hours.days[5].closed, true);
  assert.equal(row.hours.note, 'الفترة المسائية بالتليفون');
  assert.equal(row.sources, undefined);
  const audit = await prisma.auditLog.count({
    where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_HOURS_UPDATED' },
  });
  assert.equal(audit, 1);

  // A window that ends after midnight is accepted only when it says so, and comes back flagged.
  assert.ok(
    (await save({ days: [{ weekday: 2, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] }] })).ok,
  );
  const overnightRow = (
    await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(listing.specialtyAr))).json()
  ).bySpecialty[listing.specialtyAr].find((x) => x.id === listing.id);
  assert.deepEqual(overnightRow.hours.days[2].windows, [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }]);
  assert.equal(
    (await save({ days: [{ weekday: 2, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: false }] }] })).status,
    400,
    'a past-midnight window without the flag is refused',
  );

  // Clearing the week removes every row and puts the place back to "hours unknown".
  assert.ok((await save({ days: [] })).ok);
  assert.equal(await prisma.directoryListingHours.count({ where: { listingId: listing.id } }), 0);
  const cleared = await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent(listing.specialtyAr))).json();
  assert.equal((cleared.bySpecialty[listing.specialtyAr] ?? []).find((x) => x.id === listing.id).hours, null);
});

test('a place can be sent back to unverified, and the manage list carries its sources', async () => {
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `dir-${tag}@s.test`, password: 'Correct-Horse-9' }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const created = await fetch(API + '/platform-admin/manage/directory-listings', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      kind: 'PHARMACY',
      nameAr: `صيدلية مراجعة ${tag}`,
      specialtyAr: 'صيدلية',
      villageNameAr: 'مطوبس',
      sources: [{ url: 'https://example.test/pharmacy', label: 'دليل تجريبي' }],
    }),
  });
  assert.ok(created.ok, 'create ' + created.status);
  const listing = await created.json();
  const url = API + `/platform-admin/directory-listings/${listing.id}/review`;

  const verified = await fetch(url, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'VERIFIED', reason: 'تأكيد من صاحب المنصة' }),
  });
  assert.ok(verified.ok, 'verify ' + verified.status);
  let row = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(row.verificationStatus, 'VERIFIED');
  assert.ok(row.verifiedAt, 'a verification records when it happened');
  assert.ok(row.verifiedBy, 'a verification records who did it');

  const back = await fetch(url, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'UNVERIFIED', reason: 'المعلومة اتغيرت ومحتاجة مراجعة تانية' }),
  });
  assert.ok(back.ok, 'unverify ' + back.status);
  row = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(row.verificationStatus, 'UNVERIFIED');
  assert.equal(row.verifiedAt, null, 'sending it back clears when it was verified');
  assert.equal(row.verifiedBy, null, 'sending it back clears who verified it');
  assert.equal(
    await prisma.auditLog.count({
      where: { entityType: 'DirectoryListing', entityId: listing.id, action: 'DIRECTORY_LISTING_UNVERIFIED' },
    }),
    1,
  );
  const pub = await (await fetch(API + '/directory/listings?specialty=' + encodeURIComponent('صيدلية'))).json();
  assert.ok(!(pub.bySpecialty['صيدلية'] ?? []).some((x) => x.id === listing.id), 'an unverified place is not public');

  const shortReason = await fetch(url, { method: 'POST', headers: H, body: JSON.stringify({ decision: 'UNVERIFIED', reason: 'لا' }) });
  assert.equal(shortReason.status, 400, 'a decision without a real reason is refused');
  const badDecision = await fetch(url, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ decision: 'MAYBE', reason: 'تأكيد من صاحب المنصة' }),
  });
  assert.equal(badDecision.status, 400, 'only the three known decisions are accepted');

  const list = await (await fetch(API + '/platform-admin/manage/directory-listings', { headers: H })).json();
  const mine = list.items.find((i) => i.id === listing.id);
  assert.equal(mine.sources.length, 1, 'the panel gets the sources so the owner can check a row');
  assert.equal(mine.sources[0].url, 'https://example.test/pharmacy');
  // The number that says whether the expansion is moving: the panel's answer counts the whole directory by whether it
  // is linked to a facility, and the count adds up.
  assert.equal(typeof list.counts.total, 'number');
  assert.equal(list.counts.linked + list.counts.unlinked, list.counts.total, 'every place is linked or not');
});

test('the public answer carries no operational counts: the linked/unlinked number belongs to the panel', async () => {
  const pub = await (await fetch(API + '/directory/listings')).json();
  assert.equal(pub.linked, undefined);
  assert.equal(pub.unlinked, undefined);
  assert.ok(pub.count >= 1);
});
