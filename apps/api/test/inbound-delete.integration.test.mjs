// Deleting and archiving a message in the owner's inbox, against a real database and a running API.
//
// What this suite proves:
//   - a message is deleted only when its tracking number is typed, and a wrong one deletes nothing;
//   - the deletion is audited, and the audit row carries no name, phone or words, so recording the deletion does not
//     keep what the person asked to have removed;
//   - archiving keeps the message and moves it out of the way;
//   - an anonymous caller cannot delete anything.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `ib${randomUUID().slice(0, 8)}`;
const ctx = {};
const J = { 'content-type': 'application/json' };

const call = (method, path, body, token = ctx.token) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

const reference = (id) => `TB-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

const mkMessage = (over = {}) =>
  prisma.inboundMessage.create({
    data: {
      kind: 'CONTACT',
      name: `صاحب رسالة ${tag}`,
      phone: '+201000000009',
      message: 'عايز أحذف بياناتي من الموقع',
      topic: 'OTHER',
      status: 'NEW',
      ...over,
    },
  });

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  const admin = await prisma.platformAdmin.create({
    data: {
      email: `adm-${tag}@s.test`,
      displayName: 'المالك',
      passwordHash: await argon2.hash(TEST_PASSWORD),
      status: 'ACTIVE',
    },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
  });
  const body = await login.json();
  assert.ok(body.accessToken, `admin login: ${login.status} ${JSON.stringify(body)}`);
  Object.assign(ctx, { admin, token: body.accessToken });
});

after(async () => {
  await prisma.inboundMessage.deleteMany({ where: { name: { contains: tag } } });
  await prisma.auditLog.deleteMany({
    where: { action: 'INBOUND_MESSAGE_DELETED', metadata: { path: ['platformAdminId'], equals: ctx.admin.id } },
  });
  await prisma.platformAdmin.delete({ where: { id: ctx.admin.id } });
  await prisma.$disconnect();
});

test('a wrong tracking number deletes nothing and says so', async () => {
  const message = await mkMessage();
  const r = await call('DELETE', `/platform-admin/manage/inbox/${message.id}`, {
    confirmReference: 'TB-00000000',
    reason: 'طلب صاحب الرسالة',
  });
  assert.equal(r.status, 400);
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: message.id } }), 'the message is still there');
  await prisma.inboundMessage.delete({ where: { id: message.id } });
});

test('the right tracking number deletes the message, and the audit row keeps the fact without the content', async () => {
  const message = await mkMessage({ name: `مريم ${tag}`, phone: '+201000000010', message: 'حذفوا بياناتي من عندكم' });
  const ref = reference(message.id);
  const r = await call('DELETE', `/platform-admin/manage/inbox/${message.id}`, {
    confirmReference: ref.toLowerCase(),
    reason: 'صاحب الرسالة طلب حذف بياناته',
  });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.deepEqual(body, { deleted: true, reference: ref });
  assert.equal(await prisma.inboundMessage.findUnique({ where: { id: message.id } }), null, 'the message is gone');

  const audit = await prisma.auditLog.findFirst({ where: { action: 'INBOUND_MESSAGE_DELETED', entityId: message.id } });
  assert.ok(audit, 'the deletion is audited');
  assert.equal(audit.reason, 'صاحب الرسالة طلب حذف بياناته');
  const metadata = JSON.stringify(audit.metadata ?? {});
  assert.ok(!metadata.includes('مريم'), 'no name in the audit row');
  assert.ok(!metadata.includes('0100000001'), 'no phone in the audit row');
  assert.ok(!metadata.includes('حذفوا بياناتي'), 'no message text in the audit row');
  assert.ok(metadata.includes(ref), 'the reference, so the deletion can be accounted for');
});

test('archiving keeps the message and takes it out of the way', async () => {
  const message = await mkMessage();
  const r = await call('POST', `/platform-admin/manage/inbox/${message.id}/status`, { status: 'ARCHIVED' });
  assert.equal(r.status, 200);
  const stored = await prisma.inboundMessage.findUnique({ where: { id: message.id }, select: { status: true } });
  assert.equal(stored.status, 'ARCHIVED');
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'INBOUND_MESSAGE_STATUS', entityId: message.id },
    orderBy: { createdAt: 'desc' },
  });
  assert.equal((audit.metadata ?? {}).to, 'ARCHIVED');
  await prisma.inboundMessage.delete({ where: { id: message.id } });
});

test('an anonymous caller cannot delete a message', async () => {
  const message = await mkMessage();
  const r = await fetch(API + `/platform-admin/manage/inbox/${message.id}`, {
    method: 'DELETE',
    headers: J,
    body: JSON.stringify({ confirmReference: reference(message.id), reason: 'محاولة' }),
  });
  assert.equal(r.status, 401);
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: message.id } }));
  await prisma.inboundMessage.delete({ where: { id: message.id } });
});

test('deleting a message that is not there is a clean 404', async () => {
  const r = await call('DELETE', `/platform-admin/manage/inbox/${randomUUID()}`, { confirmReference: 'TB-00000000', reason: 'لا يوجد' });
  assert.equal(r.status, 404);
});
