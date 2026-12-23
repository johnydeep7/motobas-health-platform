// The panel's opening state: one answer carrying the session, the two banner counts, and the rows of the page that
// opened. It has to be the same data the separate endpoints give, because the panel renders from it unchanged and
// every one of those endpoints still answers on its own. Needs PostgreSQL + `npm run build:api`.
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
const tag = `op${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};
const ADMIN_PW = 'Admin-Correct-Horse-16';

let API = '';
const get = (path) => fetch(API + path, { headers: ctx.H });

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
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.$disconnect();
});

test('the opening answer is administrator-only', async () => {
  assert.equal((await fetch(API + '/platform-admin/opening')).status, 401);
  assert.equal((await fetch(API + '/platform-admin/opening?view=review')).status, 401);
});

test('the control panel opens on one answer carrying the same rows its sections read', async () => {
  const r = await get('/platform-admin/opening?view=manage');
  assert.equal(r.status, 200);
  const body = await r.json();

  assert.equal(body.health.authenticated, true);
  assert.equal(body.health.admin.email, `${tag}@s.test`);
  assert.ok(body.alerts && 'security' in body.alerts && 'inbox' in body.alerts, 'both banners are in the answer');
  assert.equal(body.review, undefined, "the other page's rows are not paid for here");

  const [organizations, places, medicalServices, doctors] = await Promise.all([
    get('/platform-admin/manage/organizations').then((x) => x.json()),
    get('/platform-admin/manage/places').then((x) => x.json()),
    get('/platform-admin/manage/medical-services').then((x) => x.json()),
    get('/platform-admin/manage/doctors').then((x) => x.json()),
  ]);
  assert.deepEqual(body.manage.organizations, organizations, 'the same organizations the section reads');
  assert.deepEqual(body.manage.places, places);
  assert.deepEqual(body.manage.medicalServices, medicalServices);
  assert.deepEqual(body.manage.doctors, doctors);
});

test('the verification page opens on one answer carrying its three queues', async () => {
  const r = await get('/platform-admin/opening?view=review');
  assert.equal(r.status, 200);
  const body = await r.json();

  assert.equal(body.health.authenticated, true);
  assert.equal(body.manage, undefined, 'the control panel rows are not paid for here');

  const [dashboard, queues, branches] = await Promise.all([
    get('/platform-admin/dashboard').then((x) => x.json()),
    get('/platform-admin/review-queues').then((x) => x.json()),
    get('/platform-admin/branches').then((x) => x.json()),
  ]);
  assert.deepEqual(body.review.dashboard, dashboard);
  assert.deepEqual(body.review.queues, queues);
  assert.deepEqual(body.review.branches, branches);
});

test('every endpoint the answer is composed of still answers on its own', async () => {
  for (const path of [
    '/platform-admin/health',
    '/platform-admin/dashboard',
    '/platform-admin/review-queues',
    '/platform-admin/branches',
    '/platform-admin/manage/organizations',
    '/platform-admin/manage/places',
    '/platform-admin/manage/medical-services',
    '/platform-admin/manage/doctors',
    '/platform-admin/security/status',
    '/platform-admin/manage/inbox/unread',
  ]) {
    const r = await get(path);
    assert.equal(r.status, 200, path + ' still answers ' + r.status);
  }
});
