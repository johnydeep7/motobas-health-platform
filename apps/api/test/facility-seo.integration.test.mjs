// What Google reads needs a public list of every facility page, and the facility's own address and phone
// must be editable from its page screen. This covers both, against a real database and the built API.
// Run: DATABASE_URL=... node --test apps/api/test/facility-seo.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

const PORT = 4129; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};

async function login(email, password = 'Correct-Horse-9') {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  const gov = await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'SEO Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية' } });
  // A branch the admin has not verified yet: it must never reach the sitemap list.
  const draftOrg = await prisma.organization.create({ data: { name: 'Draft Clinic', type: 'CLINIC' } });
  const draftBranch = await prisma.branch.create({ data: { organizationId: draftOrg.id, villageId: village.id, name: 'فرع غير موثق', addressLine: 'شارع 2' } });
  const hash = await argon2.hash('Correct-Horse-9');
  const user = await prisma.user.create({ data: { email: `seo-${randomUUID().slice(0, 6)}@t.test`, displayName: 'owner', passwordHash: hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER', status: 'ACTIVE' } });
  Object.assign(ctx, { org, branch, draftBranch, user });
  for (let i = 0; i < 40; i++) { try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('the public place list holds every verified, active facility and nothing else', async () => {
  const r = await fetch(API + '/directory/places');
  assert.equal(r.status, 200);
  const body = await r.json();
  const ids = body.items.map((i) => i.id);
  assert.ok(ids.includes(ctx.branch.id), 'the verified branch is listed');
  assert.ok(!ids.includes(ctx.draftBranch.id), 'an unverified branch is never listed');
  const row = body.items.find((i) => i.id === ctx.branch.id);
  assert.equal(row.organizationName, 'SEO Clinic');
  assert.equal(row.villageNameAr, 'مطوبس');
  assert.ok(row.updatedAt, 'the sitemap gets a last-modified date');
});

test('the facility fills its address and phone from its own page screen', async () => {
  const s = await login(ctx.user.email);
  const r = await staff(s, 'PATCH', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/profile`, {
    addressLine: 'شارع الجمهورية، أمام مسجد النور', phone: '01004419520',
  });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.branch.addressLine, 'شارع الجمهورية، أمام مسجد النور');
  assert.equal(saved.branch.phone, '01004419520');

  const page = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(page.addressLine, 'شارع الجمهورية، أمام مسجد النور');
  assert.equal(page.phone, '01004419520');
});

test('a phone that is not a phone number is refused, and the stored one stays', async () => {
  const s = await login(ctx.user.email);
  const bad = await staff(s, 'PATCH', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/profile`, { phone: 'call me maybe' });
  assert.equal(bad.status, 400);
  const empty = await staff(s, 'PATCH', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/profile`, { addressLine: '' });
  assert.equal(empty.status, 400);
  const page = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(page.phone, '01004419520');
});

test('clearing the phone takes it off the public page instead of leaving a blank one', async () => {
  const s = await login(ctx.user.email);
  const r = await staff(s, 'PATCH', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/profile`, { phone: null });
  assert.equal(r.status, 200);
  const page = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(page.phone, null);
});

test('the page screen reports which Google fields are still empty', async () => {
  const s = await login(ctx.user.email);
  const r = await staff(s, 'GET', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/page`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(body.seo, 'the page carries the Google checklist');
  assert.equal(body.seo.total, 6);
  const byKey = Object.fromEntries(body.seo.fields.map((f) => [f.key, f]));
  assert.equal(byKey.address.done, true, 'the address is filled');
  assert.equal(byKey.phone.done, false, 'the phone was just cleared');
  assert.equal(byKey.location.done, false, 'no map point yet');
  assert.equal(body.seo.values.address, 'شارع الجمهورية، أمام مسجد النور');
  assert.ok(body.seo.fields.every((f) => f.label && f.hint), 'every field explains what Google needs');
});
