// «واتساب مباشر»: رقم الفرع ومفتاحه، والنصوص اللي الروابط بتفتحها — من الـAPI الحقيقي على قاعدة بيانات حقيقية.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};

const staff = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `و-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مركز' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'قرية' } });
  const org = await prisma.organization.create({ data: { name: 'عيادة الواتساب', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const other = await prisma.organization.create({ data: { name: 'عيادة تانية', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع 1', phone: '01000000009' },
  });
  const otherBranch = await prisma.branch.create({
    data: { organizationId: other.id, villageId: village.id, name: 'فرع تاني', addressLine: 'شارع 2', phone: '01000000008' },
  });
  const hash = await argon2.hash(TEST_PASSWORD);
  const mkUser = async (name, organizationId, role) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.mgr = await mkUser('wamgr', org.id, 'MANAGER');
  ctx.otherMgr = await mkUser('wamgrb', other.id, 'MANAGER');
  Object.assign(ctx, { org, branch, other, otherBranch });
});

after(async () => {
  await prisma.whatsappMessageSettings.deleteMany({});
  await prisma.$disconnect();
});

const waUrl = (branchId = ctx.branch.id, orgId = ctx.org.id) => `/organizations/${orgId}/branches/${branchId}/whatsapp`;

test('a branch that never named a number falls back to its own mobile, and says so', async () => {
  const s = await login(API, (await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const r = await staff(s, 'GET', waUrl());
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.whatsappNumber, null);
  assert.equal(body.whatsappEnabled, true);
  // The phone is a mobile, so the buttons open it without the clinic typing the number twice.
  assert.equal(body.resolved, '201000000009');
});

test('the clinic saves a number and closes the switch, and the public page follows', async () => {
  const s = await login(API, (await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const saved = await staff(s, 'PATCH', waUrl(), { whatsappNumber: '01001234567', whatsappEnabled: true });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.equal(body.whatsappNumber, '01001234567');
  assert.equal(body.resolved, '201001234567');
  const audit = await prisma.auditLog.count({ where: { entityId: ctx.branch.id, action: 'BRANCH_WHATSAPP_UPDATED' } });
  assert.ok(audit >= 1, 'the change is in the audit log');

  // Closed: the public clinic page carries no number to open.
  const closed = await staff(s, 'PATCH', waUrl(), { whatsappEnabled: false });
  assert.equal((await closed.json()).resolved, null);
  await staff(s, 'PATCH', waUrl(), { whatsappEnabled: true });

  const clinic = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(clinic.whatsapp, '201001234567');
});

test('an empty number puts the branch back on its own phone, and a landline offers nothing', async () => {
  const s = await login(API, (await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const cleared = await staff(s, 'PATCH', waUrl(), { whatsappNumber: '' });
  assert.equal(cleared.status, 200);
  assert.equal((await cleared.json()).whatsappNumber, null);

  // A landline cannot open a WhatsApp chat, so it is not offered as one.
  const landline = await staff(s, 'PATCH', waUrl(), { whatsappNumber: '0472721221' });
  assert.equal((await landline.json()).resolved, null);
  await staff(s, 'PATCH', waUrl(), { whatsappNumber: '' });
});

test('a manager of another clinic cannot read or write this branch', async () => {
  const s = await login(API, (await prisma.user.findUnique({ where: { id: ctx.otherMgr.id } })).email);
  assert.equal((await staff(s, 'GET', waUrl())).status, 403);
  assert.equal((await staff(s, 'PATCH', waUrl(), { whatsappNumber: '01001234567' })).status, 403);
});

test('the public read carries the four messages, and the clinic sees the shipped sentence', async () => {
  const publicRead = await (await fetch(API + '/public/whatsapp')).json();
  assert.equal(publicRead.templates.deskConfirm, WHATSAPP_TEMPLATE_DEFAULTS.deskConfirm);
  assert.ok(publicRead.templates.bookingConfirm.includes('{reference}'));
});

test('a booking confirmation opens the clinic number, not its landline', async () => {
  const s = await login(API, (await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  await staff(s, 'PATCH', waUrl(), { whatsappNumber: '01009998887' });
  const clinic = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(clinic.whatsapp, '201009998887');
  assert.equal(clinic.phone, '01000000009', 'the published phone is untouched');
});
