// «حدود الباقة المجانية»: the two caps the panel writes, the rule they feed, and the refusal a clinic reads.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { checkBranchLimit, checkStaffLimit, FREE_STAGE } from '../dist/common/clinic-limits.js';

let live = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `lim${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-32';
const ctx = {};
const adminCall = (method, p, body) =>
  fetch(live + p, {
    method,
    headers: ctx.H,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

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
  // The plans row is shared with the other files in this shard, so it is put back rather than deleted: a test that drops
  // it changes what every later test reads.
  try {
    await adminCall('PATCH', '/platform-admin/manage/plan-settings', { freeBranchCap: null, freeStaffCap: null });
  } catch {
    // the server is already down; the row is left as it was found
  }
});

test('the panel writes the two caps and reads them back, with the change logged', async () => {
  const saved = await adminCall('PATCH', '/platform-admin/manage/plan-settings', { freeBranchCap: 2, freeStaffCap: 4 });
  assert.equal(saved.status, 200, 'save ' + saved.status);
  const body = await saved.json();
  assert.equal(body.freeBranchCap, 2);
  assert.equal(body.freeStaffCap, 4);

  const read = await adminCall('GET', '/platform-admin/manage/plan-settings');
  assert.equal(read.status, 200);
  const panel = await read.json();
  assert.equal(panel.freeBranchCap, 2);
  assert.equal(panel.freeStaffCap, 4);
  assert.equal(panel.freeBranchCapDefault, 1, 'the shipped default is still reported beside the value');
  assert.equal(panel.freeStaffCapDefault, 3);
  assert.equal(panel.limits.freeBranchCapMax > 0, true);

  const logged = await prisma.auditLog.findMany({ where: { entityType: 'PlanSettings' }, orderBy: { createdAt: 'desc' } });
  const text = JSON.stringify(logged.map((row) => row.metadata));
  assert.match(text, /freeBranchCap/, 'the branch cap is in the change log');
  assert.match(text, /freeStaffCap/, 'the staff cap is in the change log');
});

test('a value equal to the shipped default is not written as a change', async () => {
  const before = await prisma.auditLog.count({ where: { entityType: 'PlanSettings' } });
  const same = await adminCall('PATCH', '/platform-admin/manage/plan-settings', { freeBranchCap: 2 });
  assert.equal(same.status, 200);
  const after = await prisma.auditLog.count({ where: { entityType: 'PlanSettings' } });
  assert.equal(after, before, 'saving the value it already holds writes no row');
});

test('the rule: free stage is capped, a paid stage is not, an unreadable stage is allowed', () => {
  const caps = { freeBranchCap: 1, freeStaffCap: 3 };
  assert.equal(checkBranchLimit({ stage: FREE_STAGE, branches: 0, members: 1 }, caps).allowed, true);
  assert.equal(checkBranchLimit({ stage: FREE_STAGE, branches: 1, members: 1 }, caps).allowed, false);
  assert.equal(checkBranchLimit({ stage: 'SUBSCRIBER', branches: 9, members: 20 }, caps).allowed, true);
  assert.equal(checkBranchLimit({ stage: null, branches: 9, members: 20 }, caps).allowed, true);
  assert.equal(checkStaffLimit({ stage: FREE_STAGE, branches: 1, members: 2 }, caps).allowed, true);
  assert.equal(checkStaffLimit({ stage: FREE_STAGE, branches: 1, members: 3 }, caps).allowed, false);
});

test('the rule: a clinic already over the cap keeps what it has and cannot grow', () => {
  const caps = { freeBranchCap: 1, freeStaffCap: 3 };
  const over = checkStaffLimit({ stage: FREE_STAGE, branches: 1, members: 5 }, caps);
  assert.equal(over.allowed, false);
  assert.equal(over.grandfathered, true);
  assert.equal(over.count, 5);
  assert.match(over.messageAr, /للمستوى|المستوى الأول/);
  assert.equal(over.messageAr.includes('3'), true, 'the message states the cap');
});
