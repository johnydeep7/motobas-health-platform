// The change log as the owner reads it: newest first, filtered by what it touched and by who did it, searchable by
// name, and one entry readable in full. Needs PostgreSQL + `npm run build:api`.
//
// The rows this test reads are written by the API itself: it creates a clinic through the manage endpoints, which
// writes the same audit row the screen is built on, so the assertions are about real rows rather than fixtures.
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
const tag = `al${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};
const ADMIN_PW = 'Admin-Correct-Horse-16';

let API = '';

const call = (method, p, body) => fetch(API + p, { method, headers: ctx.H, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: 'http://localhost:3000' } }));
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(API + '/health');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  ctx.admin = await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: `مدير ${tag}`, passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
});

after(async () => {
  await prisma.$disconnect();
});

test('the change log is administrator-only', async () => {
  assert.equal((await fetch(API + '/platform-admin/audit-log')).status, 401);
  assert.equal((await fetch(API + `/platform-admin/audit-log/${randomUUID()}`)).status, 401);
});

test('a change made through the panel appears in the log with who did it, when, and what it touched', async () => {
  const name = `عيادة ${tag}`;
  const created = await (
    await call('POST', '/platform-admin/manage/organizations', {
      name,
      type: 'CLINIC',
      status: 'VERIFIED',
      branch: { villageId: ctx.village.id, name: `فرع ${tag}`, addressLine: 'شارع ١' },
    })
  ).json();
  assert.ok(created.organization.id, 'organization created');
  ctx.org = created.organization;

  const r = await call('GET', '/platform-admin/audit-log?limit=10');
  assert.ok(r.ok, 'audit log ' + r.status);
  const body = await r.json();
  assert.ok(Array.isArray(body.entries), 'entries is a list');
  assert.ok(body.total >= 1, 'the log counts its rows');

  const row = body.entries.find((e) => e.action === 'ORGANIZATION_CREATED' && e.entityId === ctx.org.id);
  assert.ok(row, 'the row the create wrote is in the log');
  // What it touched, by name: the screen must not have to show a UUID to say which clinic changed.
  assert.equal(row.entityLabel, name);
  assert.equal(row.entityType, 'Organization');
  // Who did it: the administrator who pressed the button, by name rather than by id.
  assert.equal(row.actorName, `مدير ${tag}`);
  assert.equal(row.actorKey, `admin:${ctx.admin.id}`);
  assert.match(row.createdAt, /^\d{4}-\d{2}-\d{2}T/);
  // The list carries no metadata: a page of rows must not ship contact details with it.
  assert.equal(row.metadata, undefined);
});

test('the log filters by what changed, by who did it, and by the name of the thing', async () => {
  const byType = await (await call('GET', '/platform-admin/audit-log?type=Organization&limit=50')).json();
  assert.ok(byType.entries.length >= 1, 'the type filter finds the clinic rows');
  assert.ok(
    byType.entries.every((e) => e.entityType === 'Organization'),
    'nothing of another type leaks in',
  );

  const byActor = await (await call('GET', `/platform-admin/audit-log?actor=admin:${ctx.admin.id}&limit=50`)).json();
  assert.ok(byActor.entries.length >= 1, 'the person filter finds this administrator');
  assert.ok(
    byActor.entries.every((e) => e.actorKey === `admin:${ctx.admin.id}`),
    'only that administrator',
  );

  // A search for the clinic's name has to find rows that only hold its id.
  const byName = await (await call('GET', `/platform-admin/audit-log?q=${encodeURIComponent(tag)}&limit=50`)).json();
  assert.ok(
    byName.entries.some((e) => e.entityId === ctx.org.id),
    'searching the name finds the rows that touched it',
  );

  // An unknown filter narrows to nothing instead of quietly showing everything.
  const nonsense = await (await call('GET', '/platform-admin/audit-log?actor=admin:not-a-uuid&limit=50')).json();
  assert.equal(nonsense.total, 0);
});

test('one entry opens with the detail of what changed', async () => {
  const list = await (await call('GET', '/platform-admin/audit-log?type=Organization&limit=50')).json();
  const row = list.entries.find((e) => e.entityId === ctx.org.id);
  assert.ok(row, 'the row is there to open');
  const r = await call('GET', `/platform-admin/audit-log/${row.id}`);
  assert.ok(r.ok, 'entry ' + r.status);
  const entry = await r.json();
  assert.equal(entry.id, row.id);
  assert.equal(entry.entityLabel, `عيادة ${tag}`);
  assert.equal(entry.metadata.platformAdminId, ctx.admin.id);
  assert.equal((await call('GET', `/platform-admin/audit-log/${randomUUID()}`)).status, 404);
});

test('the log shows changes, not views, unless they are asked for', async () => {
  // The same table records "opened analytics". It is not a change, and it must not fill the top of the log.
  await prisma.auditLog.create({
    data: { actorType: 'SYSTEM', action: 'ANALYTICS_VIEWED', entityType: 'PLATFORM', entityId: 'all', metadata: { days: 30 } },
  });
  const plain = await (await call('GET', '/platform-admin/audit-log?limit=100')).json();
  assert.ok(plain.entries.length >= 1, 'the log still has rows without the views');
  assert.ok(
    plain.entries.every((e) => !e.action.endsWith('_VIEWED')),
    'no view row is in the default list',
  );
  const withViews = await (await call('GET', '/platform-admin/audit-log?limit=100&views=1')).json();
  assert.ok(
    withViews.entries.some((e) => e.action === 'ANALYTICS_VIEWED'),
    'the switch brings them back',
  );
});

test('the filters carry only what the log actually holds', async () => {
  const body = await (await call('GET', '/platform-admin/audit-log?limit=5')).json();
  assert.ok(
    body.filters.types.some((t) => t.type === 'Organization' && t.count >= 1),
    'the type list counts what is there',
  );
  assert.ok(
    body.filters.actors.some((a) => a.key === `admin:${ctx.admin.id}` && a.count >= 1),
    'the person list names the administrator',
  );
  assert.ok(
    body.filters.types.every((t) => t.count > 0),
    'a type with nothing in it is not offered',
  );
  assert.ok(
    body.filters.actors.every((a) => a.count > 0),
    'a person with nothing in the log is not offered',
  );
});
