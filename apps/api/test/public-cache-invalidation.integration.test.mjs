// A change the owner makes in the panel has to reach the public site at once, not a TTL later.
//
// The process keeps the public reads in a cache; every settings write drops it. This proves the drop happens by watching
// something the answer carries only while a switch is on: with FEATURED_PLACEMENT off the places come back without the
// isFeatured field at all. The cache here is deliberately long (60s) so an answer that survived the write is impossible
// to miss - without the invalidation the second read would still be the first one.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `pc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
let H;

const call = (method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
const switchTo = (enabled) => call('PATCH', '/platform-admin/manage/features/FEATURED_PLACEMENT', { enabled });
const listingFlags = async () => {
  const payload = await (await fetch(`${API}/directory/listings`)).json();
  return Object.values(payload.bySpecialty ?? {})
    .flat()
    .map((row) => Object.prototype.hasOwnProperty.call(row, 'isFeatured'));
};

before(async () => {
  ({ api: API } = await startApi({
    env: {
      DISABLE_AUTOMATION_JOBS: 'true',
      WEB_ORIGIN: 'http://localhost:3000',
      PUBLIC_DIRECTORY_ENABLED: 'true',
      PUBLIC_CACHE: 'on',
      PUBLIC_CACHE_TTL_MS: '60000',
    },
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
  H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await login.json()).accessToken };
  // One place, so there is a row to look at: the flags travel with the rows, not with the empty answer.
  await prisma.directoryListing.create({
    data: {
      key: `cache-${tag}`,
      kind: 'CLINIC',
      nameAr: `Place ${tag}`,
      specialtyAr: 'أطفال',
      villageNameAr: `V-${tag}`,
      sources: [],
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
      verifiedBy: 'admin:test',
    },
  });
});

after(async () => {
  await prisma.$disconnect();
});

test('a switch write drops the cached public answer in the same moment', async () => {
  // Warm the cache with the switch off: no row carries the flag. Other files in the shard share this database, so the
  // test reads whatever places are there and checks the field on every one of them rather than a fixed count.
  const cold = await listingFlags();
  assert.ok(cold.length >= 1, 'the answer has at least the place this test made');
  assert.ok(
    cold.every((carries) => carries === false),
    'with the switch off the answer carries no isFeatured field',
  );

  const on = await switchTo(true);
  assert.ok(on.ok, 'switch on ' + on.status);
  // The very next read must be the new one. A cached answer would still be the one without the field.
  const warm = await listingFlags();
  assert.ok(
    warm.length >= 1 && warm.every((carries) => carries === true),
    'the answer after the write carries the flag, so the cache was dropped',
  );

  const off = await switchTo(false);
  assert.ok(off.ok, 'switch off ' + off.status);
  const back = await listingFlags();
  assert.ok(back.length >= 1 && back.every((carries) => carries === false), 'turning it back off drops the cache again');
});
