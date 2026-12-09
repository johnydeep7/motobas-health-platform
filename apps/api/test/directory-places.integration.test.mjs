// The public place filters must never return a generated code. Seeds one junk governorate/district/village plus a
// readable one, then checks /directory/areas and /directory/villages against both.
// Run: DATABASE_URL=... node --test apps/api/test/directory-places.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = 4123;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child;
let junkVillage; let realVillage;

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', RATE_LIMIT_MULTIPLIER: '1000' }, stdio: 'inherit' });
  const junkGov = await prisma.governorate.create({ data: { nameAr: 'G-amtest0001' } });
  const junkDistrict = await prisma.district.create({ data: { governorateId: junkGov.id, nameAr: 'مtest01' } });
  junkVillage = await prisma.village.create({ data: { districtId: junkDistrict.id, nameAr: 'ق03e6ce' } });
  const realGov = await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } });
  const realDistrict = await prisma.district.create({ data: { governorateId: realGov.id, nameAr: 'مطوبس' } });
  realVillage = await prisma.village.create({ data: { districtId: realDistrict.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'Places Test Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  for (const villageId of [junkVillage.id, realVillage.id]) {
    const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId, name: 'Main', addressLine: 'x' } });
    await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
  }
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
});

after(async () => {
  child?.kill();
  await prisma.$disconnect();
});

test('public area filter hides a generated code and keeps the readable village', async () => {
  const res = await fetch(API + '/directory/areas');
  assert.equal(res.status, 200);
  const { items } = await res.json();
  assert.ok(items.some((i) => i.id === realVillage.id), 'readable village is listed');
  assert.ok(!items.some((i) => i.id === junkVillage.id), 'code-named village is hidden');
  for (const item of items) {
    assert.match(item.nameAr, /[\u0621-\u064A]/, `area name is readable: ${item.nameAr}`);
    assert.ok(item.nameAr.trim().length >= 3, `area name is not a single letter: ${item.nameAr}`);
    assert.doesNotMatch(item.nameAr, /[0-9a-f]{5,}/i, `area name carries no generated id: ${item.nameAr}`);
    if (item.districtNameAr) assert.doesNotMatch(item.districtNameAr, /[0-9a-f]{5,}/i);
    if (item.governorateNameAr) assert.doesNotMatch(item.governorateNameAr, /[0-9a-f]{5,}/i);
  }
});

test('public booking-village filter hides a generated code and keeps the readable village', async () => {
  const res = await fetch(API + '/directory/villages');
  assert.equal(res.status, 200);
  const { items } = await res.json();
  assert.ok(items.some((i) => i.id === realVillage.id), 'readable village is listed');
  assert.ok(!items.some((i) => i.id === junkVillage.id), 'code-named village is hidden');
  for (const item of items) {
    assert.ok(item.nameAr.trim().length >= 3, `village name is not a single letter: ${item.nameAr}`);
    assert.doesNotMatch(item.nameAr, /[0-9a-f]{5,}/i, `village name carries no generated id: ${item.nameAr}`);
  }
});
