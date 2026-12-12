// The village pages behind the directory: every village that really holds a place, with how many, and the filter that
// makes one village's page. Built from the places themselves, so a village nobody is in is never offered.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = 4193; const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `vp${randomUUID().slice(0, 8)}`;
const villageA = `قرية ${tag} أ`;
const villageB = `قرية ${tag} ب`;
let child;

const villages = async () => (await fetch(`${API}/directory/village-pages`)).json();
const listings = async (qs = '') => (await fetch(`${API}/directory/listings${qs}`)).json();

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', DISABLE_AUTOMATION_JOBS: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', PUBLIC_DIRECTORY_ENABLED: 'true' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const add = (suffix, data) => prisma.directoryListing.create({ data: {
    key: `${tag}-${suffix}`, kind: 'CLINIC', nameAr: `مكان ${suffix} ${tag}`, specialtyAr: 'أسنان', phone: '01000000000', sources: [],
    verificationStatus: 'VERIFIED', ...data,
  } });
  await add('a1', { villageNameAr: villageA });
  await add('a2', { villageNameAr: villageA, verificationStatus: 'UNVERIFIED' });
  await add('a3', { villageNameAr: villageA, verificationStatus: 'REJECTED' });
  await add('b1', { villageNameAr: villageB, kind: 'LAB', specialtyAr: 'معمل تحاليل' });
  await add('blank', { villageNameAr: '  ' });
});

after(async () => {
  child?.kill();
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.$disconnect();
});

test('every village that holds a place is listed, with how many, and nothing invented', async () => {
  const data = await villages();
  const mine = data.items.filter((v) => v.nameAr.startsWith(`قرية ${tag}`));
  assert.deepEqual(mine.map((v) => [v.nameAr, v.count, v.verified]).sort(), [
    [villageA, 2, 1], // the rejected one is not public, so it is not counted
    [villageB, 1, 1],
  ].sort());
  assert.equal(mine.some((v) => v.nameAr.trim() === ''), false, 'a place with no village named is no village page');
  assert.equal(data.count, data.items.length);
  // Busiest first, so the page a visitor is most likely to want leads.
  for (let i = 1; i < data.items.length; i++) assert.ok(data.items[i - 1].count >= data.items[i].count);
});

test('one village is one page: the directory narrows to it, and to nothing else', async () => {
  const page = await listings(`?village=${encodeURIComponent(villageA)}`);
  const names = Object.values(page.bySpecialty).flat().map((p) => p.nameAr).sort();
  assert.deepEqual(names, [`مكان a1 ${tag}`, `مكان a2 ${tag}`].sort());
  assert.equal(page.count, 2);
  // And a village nobody is in answers nothing rather than the whole directory.
  const none = await listings(`?village=${encodeURIComponent(`قرية فاضية ${tag}`)}`);
  assert.equal(none.count, 0);
});
