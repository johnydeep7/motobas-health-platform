// The automation endpoints: what the platform's own background work is doing (channels, the notification queue,
// job heartbeats) and the daily digest of a Cairo day. Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4147; const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `au${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
let child; const ctx = {};
const ADMIN_PW = 'Admin-Correct-Horse-16';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: {
      ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true',
      DISABLE_AUTOMATION_JOBS: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: 'http://localhost:3000',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

test('automation endpoints require an admin session', async () => {
  for (const p of ['/automation/status', '/automation/digest', '/automation/digests']) {
    assert.equal((await fetch(API + '/platform-admin' + p)).status, 401, p);
  }
});

test('status reports the delivery channels, the queue and the jobs', async () => {
  const r = await call(ctx.H, 'GET', '/platform-admin/automation/status');
  assert.equal(r.status, 200);
  const s = await r.json();
  assert.equal(typeof s.channels.messaging.provider, 'string');
  assert.equal(typeof s.channels.messaging.canDeliver, 'boolean');
  assert.equal(typeof s.channels.push.provider, 'string');
  for (const key of ['queued', 'dead', 'retrying', 'sent24h', 'failed24h', 'noChannel24h']) assert.equal(typeof s.outbox[key], 'number', key);
  assert.ok(Array.isArray(s.outbox.lastErrors));
  assert.equal(typeof s.reminders.due24h, 'number');
  assert.equal(typeof s.push.devices, 'number');
  assert.ok(Array.isArray(s.jobs));
  assert.ok(Array.isArray(s.alerts));
  assert.equal(typeof s.database.ok, 'boolean');
});

test('digest answers for a chosen day with numbers, and defaults to yesterday', async () => {
  const day = '2026-01-05';
  const r = await call(ctx.H, 'GET', `/platform-admin/automation/digest?date=${day}`);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.date, day);
  for (const key of ['created', 'confirmed', 'cancelled', 'expired', 'pending']) assert.equal(typeof d.bookings[key], 'number', key);
  for (const key of ['scheduled', 'completed', 'noShow', 'cancelled']) assert.equal(typeof d.visits[key], 'number', key);
  for (const key of ['newPlaces', 'newOrganizations', 'newPatients']) assert.equal(typeof d[key], 'number', key);
  for (const key of ['remindersSent', 'failed', 'noChannel', 'queued']) assert.equal(typeof d.notifications[key], 'number', key);
  assert.ok(Array.isArray(d.topClinics));
  assert.equal(typeof d.today.upcoming, 'number');

  const def = await (await call(ctx.H, 'GET', '/platform-admin/automation/digest')).json();
  assert.match(def.date, /^\d{4}-\d{2}-\d{2}$/);
  const cairoToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  assert.notEqual(def.date, cairoToday, 'the digest is about the day that ended, not today');
});

test('a nonsense date is refused', async () => {
  assert.equal((await call(ctx.H, 'GET', '/platform-admin/automation/digest?date=yesterday')).status, 400);
  assert.equal((await call(ctx.H, 'GET', '/platform-admin/automation/digest?date=2026-13-45')).status, 400);
});

test('saved digests come back as a list', async () => {
  const r = await call(ctx.H, 'GET', '/platform-admin/automation/digests?limit=5');
  assert.equal(r.status, 200);
  const list = await r.json();
  assert.ok(Array.isArray(list));
  for (const item of list) { assert.match(item.date, /^\d{4}-\d{2}-\d{2}$/); assert.ok(item.digest && typeof item.digest === 'object'); }
});
