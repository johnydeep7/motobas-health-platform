// «صفحات القانون»: the three switches that decide whether the site shows privacy, terms and account deletion.
// Who may flip them, that the site reads them, and that every page that moved is in the change log with its before and
// after. Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let live = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `ls${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const publicRead = async () => (await call(live, J, 'GET', '/public/legal-settings')).json();
const auditRows = () => prisma.auditLog.findMany({ where: { entityType: 'LegalSettings' }, orderBy: { createdAt: 'desc' } });

before(async () => {
  ({ api: live } = await startApi({}));
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(live + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  await prisma.legalSettings.deleteMany({});
});

after(async () => {
  await prisma.legalSettings.deleteMany({});
  await prisma.$disconnect();
});

test('a database that never saved a switch shows all three pages, and the panel says they are the default', async () => {
  assert.deepEqual(await publicRead(), { privacy: true, terms: true, deletion: true });
  const admin = await (await adminCall('GET', '/platform-admin/manage/legal-settings')).json();
  assert.deepEqual(
    admin.pages.map((page) => [page.doc, page.published, page.isDefault]),
    [
      ['privacy', true, true],
      ['terms', true, true],
      ['deletion', true, true],
    ],
  );
});

test('a save closes one page, the site reads it closed, and the other two stay up', async () => {
  const r = await adminCall('PATCH', '/platform-admin/manage/legal-settings', { terms: false, reason: 'مراجعة قانونية' });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.changed, 1);
  assert.deepEqual(await publicRead(), { privacy: true, terms: false, deletion: true });
});

test('every page that moved has its own audit row, with what it was and what it became', async () => {
  const rows = await auditRows();
  const terms = rows.find((row) => row.entityId === 'terms');
  assert.ok(terms, 'a row for the page that moved');
  assert.equal(terms.action, 'LEGAL_PAGE_PUBLISHED');
  assert.equal(terms.reason, 'مراجعة قانونية');
  assert.deepEqual(terms.metadata.field, 'terms');
  assert.deepEqual(terms.metadata.from, true);
  assert.deepEqual(terms.metadata.to, false);
});

test('a save that moves nothing writes nothing and changes nothing', async () => {
  const before = (await auditRows()).length;
  const r = await adminCall('PATCH', '/platform-admin/manage/legal-settings', { terms: false, privacy: true });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).changed, 0);
  assert.equal((await auditRows()).length, before, 'no audit row for a save that moved nothing');
});

test('opening the page again puts it back, and the site shows it', async () => {
  const r = await adminCall('PATCH', '/platform-admin/manage/legal-settings', { terms: true, reason: 'خلصنا المراجعة' });
  assert.equal(r.status, 200);
  assert.deepEqual(await publicRead(), { privacy: true, terms: true, deletion: true });
  const latest = (await auditRows())[0];
  assert.equal(latest.entityId, 'terms');
  assert.deepEqual(latest.metadata.from, false);
  assert.deepEqual(latest.metadata.to, true);
});

test('a body that is not a switch is refused rather than saved', async () => {
  const r = await adminCall('PATCH', '/platform-admin/manage/legal-settings', { privacy: 'نعم' });
  assert.equal(r.status, 400);
  assert.deepEqual(await publicRead(), { privacy: true, terms: true, deletion: true });
});

test('the switches are for the platform admin: a visitor cannot read the admin copy or write one', async () => {
  const read = await call(live, J, 'GET', '/platform-admin/manage/legal-settings');
  assert.equal(read.status, 401);
  const write = await call(live, J, 'PATCH', '/platform-admin/manage/legal-settings', { privacy: false });
  assert.equal(write.status, 401);
  assert.deepEqual(await publicRead(), { privacy: true, terms: true, deletion: true });
});
