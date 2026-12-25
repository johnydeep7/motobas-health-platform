// «النصوص»: the sentences the owner changes. What a visitor reads, what the panel reads, who may write, and that every
// line that moves is in the change log with its words before and after.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { SITE_TEXTS, SITE_TEXT_DEFAULTS } from '@motobas/contracts';

let live = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `st${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const auditRows = () => prisma.auditLog.findMany({ where: { entityType: 'SiteText' }, orderBy: { createdAt: 'desc' } });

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
});

after(async () => {
  await prisma.siteText.deleteMany({ where: { key: { startsWith: 'about.' } } });
  await prisma.$disconnect();
});

test('a site that never changed a word reads every sentence the code ships', async () => {
  const res = await call(live, J, 'GET', '/public/texts');
  assert.equal(res.status, 200);
  const body = await res.json();
  for (const entry of SITE_TEXTS) {
    assert.equal(body.texts[entry.key], entry.defaultAr, `${entry.key} reads its shipped sentence`);
  }
  assert.ok(Object.keys(body.texts).length >= SITE_TEXTS.length);
});

test('the panel copy is grouped by page, and says which lines he changed', async () => {
  const res = await adminCall('GET', '/platform-admin/manage/texts');
  assert.equal(res.status, 200);
  const body = await res.json();
  const about = body.groups.find((row) => row.group === 'about');
  assert.ok(about, 'the about page is a group');
  assert.equal(about.labelAr, 'عن ميعاد');
  assert.ok(
    about.items.every((item) => item.isOverridden === false),
    'nothing is overridden on a fresh row',
  );
  assert.ok(
    about.items.every((item) => item.textAr === item.defaultAr),
    'the field starts on the shipped words',
  );
  assert.equal(body.totals.keys, SITE_TEXTS.length);
});

test('a sentence he writes reaches the site, and the log keeps both versions', async () => {
  const key = 'about.title';
  const res = await adminCall('PATCH', '/platform-admin/manage/texts', {
    texts: [{ key, textAr: 'مطوبس في مكان واحد' }],
    reason: 'أقصر',
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).changed, 1);

  const pub = await (await call(live, J, 'GET', '/public/texts')).json();
  assert.equal(pub.texts[key], 'مطوبس في مكان واحد');
  assert.equal(pub.texts['about.sub'], SITE_TEXT_DEFAULTS['about.sub'], 'the lines he did not touch are untouched');

  const row = (await auditRows()).find((entry) => entry.entityId === key);
  assert.ok(row, 'the change is in the log');
  assert.equal(row.action, 'SITE_TEXT_UPDATED');
  assert.deepEqual([row.metadata.from, row.metadata.to], [SITE_TEXT_DEFAULTS[key], 'مطوبس في مكان واحد']);
  assert.equal(row.reason, 'أقصر');
});

test('an empty field puts the shipped sentence back, and the row is gone', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/texts', { texts: [{ key: 'about.title', textAr: '' }] });
  assert.equal(res.status, 200);
  const pub = await (await call(live, J, 'GET', '/public/texts')).json();
  assert.equal(pub.texts['about.title'], SITE_TEXT_DEFAULTS['about.title']);
  assert.equal(await prisma.siteText.count({ where: { key: 'about.title' } }), 0, 'nothing is kept for a line back on its default');
});

test('only an administrator can read the panel copy or save a sentence', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/texts')).status, 401);
  assert.equal(
    (await call(live, J, 'PATCH', '/platform-admin/manage/texts', { texts: [{ key: 'about.title', textAr: 'x' }] })).status,
    401,
  );
});

test('a key the platform does not carry is refused, and a save that moves nothing writes no row', async () => {
  const before = (await auditRows()).length;
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/texts', { texts: [{ key: 'nope.nothing', textAr: 'x' }] })).status, 400);
  const same = await adminCall('PATCH', '/platform-admin/manage/texts', {
    texts: [{ key: 'about.title', textAr: SITE_TEXT_DEFAULTS['about.title'] }],
  });
  assert.equal(same.status, 200);
  assert.equal((await same.json()).changed, 0);
  assert.equal((await auditRows()).length, before);
});
