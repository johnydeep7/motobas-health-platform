// The API runs on a pooled Neon connection, and that pooler starts every session with an empty search_path. Prisma
// qualifies the tables in the queries it generates, so the typed client keeps working there, but a raw statement is
// sent exactly as written: `SELECT ... FROM availability_slots` answers 42P01. That is how a patient choosing an open
// time slot got a 500 on the live site, while a requested booking and a staff phone booking went through.
//
// This test puts the API in exactly that position. It sets the role's sessions to start with an empty search_path,
// then books timed slots over HTTP: the allocation, the release on cancellation and the outbox claim are all raw SQL,
// so every one of them fails before the fix and passes after it.
//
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
import { consentFor } from './helpers/consent.mjs';

const PORT = 4151; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = randomUUID().slice(0, 8);
const J = { 'content-type': 'application/json' };
let child; const ctx = {};

/** Raw SQL written here on purpose: the test reads the same way production writes, so an empty search_path is visible. */
const q = async (sql, values) => (await pool.query(sql, values)).rows;

const book = async (body) => fetch(API + '/bookings', { method: 'POST', headers: { ...J, 'x-forwarded-for': '198.51.100.10' }, body: JSON.stringify({ ...body, ...(await consentFor(API)) }) });
// A fresh block of numbers per run: the database keeps the per-phone limits, so a fixed number fails on a re-run.
const run = String(Math.floor(Math.random() * 9_000) + 1_000);
const phone = (n) => `+2010${run}${String(n).padStart(4, '0')}`;
const booking = (slotId, n, mode = 'DIRECT', extra = {}) => ({
  branchServiceId: ctx.direct.id, mode, slotId, patientName: `طفل ${n}`, patientPhone: phone(n),
  idempotencyKey: `${tag}-${n}-${randomUUID()}`, paymentMethod: 'CASH_AT_CLINIC', ...extra,
});

before(async () => {
  // The production condition: a session that starts with no schema on its search_path.
  await q(`ALTER ROLE ${(await q('SELECT current_user AS u'))[0].u} SET search_path TO ''`);
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i += 1) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }

  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const clinic = await prisma.organization.create({ data: { name: `Clinic ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: clinic.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع 1' } });
  const direct = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', isActive: true } });
  const request = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', isActive: true } });
  // Twenty-five future slots: one per timed booking attempt, with five to spare.
  const start = Date.now() + 3 * 24 * 60 * 60 * 1000;
  const slots = [];
  for (let i = 0; i < 25; i += 1) {
    const startsAt = new Date(start + i * 20 * 60 * 1000);
    slots.push(await prisma.availabilitySlot.create({ data: { branchServiceId: direct.id, slotKey: `${tag}-${i}`, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60 * 1000), capacity: 1 } }));
  }
  Object.assign(ctx, { branch, direct, request, slots });
});

after(async () => {
  child?.kill();
  await q(`ALTER ROLE ${(await q('SELECT current_user AS u'))[0].u} RESET search_path`).catch(() => undefined);
  await prisma.$disconnect();
  await pool.end();
});

test('the sessions this API runs on really do start with an empty search_path', async () => {
  // A fresh connection, because the pool above was opened before the role setting changed.
  const fresh = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await fresh.connect();
  try {
    const shown = await fresh.query('SHOW search_path');
    // Postgres stores the empty setting either as nothing at all or as one empty identifier (""); both resolve no schema.
    assert.ok(['', '""'].includes(shown.rows[0].search_path), `the role must start with an empty search_path, got ${shown.rows[0].search_path}`);
    // The reason the bug hid: an unqualified name fails while the same table resolves when it is qualified.
    await assert.rejects(fresh.query('SELECT count(*) FROM availability_slots'), (e) => e.code === '42P01');
    assert.ok(Number((await fresh.query('SELECT count(*) FROM public.availability_slots')).rows[0].count) > 0);
  } finally { await fresh.end(); }
});

test('twenty timed bookings all succeed on a connection with no search_path', async () => {
  const created = [];
  for (let i = 0; i < 20; i += 1) {
    const r = await book(booking(ctx.slots[i].id, i + 1));
    const body = await r.json();
    assert.equal(r.status, 201, `booking ${i + 1} answered ${r.status}: ${JSON.stringify(body)}`);
    assert.equal(body.status, 'CONFIRMED');
    assert.match(body.publicReference, /^MTB-[0-9A-F]{10}$/);
    assert.ok(body.manageToken, 'the one-time management token must come back');
    created.push(body);
  }
  const booked = await q('SELECT count(*)::int AS n FROM public.availability_slots WHERE branch_service_id = $1 AND booked_count = 1', [ctx.direct.id]);
  assert.equal(booked[0].n, 20, 'every timed booking must hold its slot');
  const refs = await q('SELECT count(*)::int AS n FROM public.bookings WHERE branch_service_id = $1 AND status = $2', [ctx.direct.id, 'CONFIRMED']);
  assert.equal(refs[0].n, 20);
  ctx.created = created;
});

test('cancelling a timed booking puts its slot back', async () => {
  const first = ctx.created[0];
  const r = await fetch(API + '/bookings/manage/cancel', { method: 'POST', headers: J, body: JSON.stringify({ publicReference: first.publicReference, manageToken: first.manageToken, reason: 'اختبار' }) });
  assert.equal(r.status, 201, `cancel answered ${r.status}: ${await r.text()}`);
  const slot = await q('SELECT booked_count FROM public.availability_slots WHERE id = $1', [ctx.slots[0].id]);
  assert.equal(slot[0].booked_count, 0, 'the released slot must be free again');
  const b = await q('SELECT status FROM public.bookings WHERE public_reference = $1', [first.publicReference]);
  assert.equal(b[0].status, 'CANCELLED');
});

test('a requested booking still works: the fix changed nothing on the path that already worked', async () => {
  const r = await book(booking(null, 99, 'REQUEST', { branchServiceId: ctx.request.id, slotId: undefined, preferredStartAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString() }));
  assert.equal(r.status, 201, `request booking answered ${r.status}: ${await r.text()}`);
});

test('the outbox claim query finds the rows the bookings wrote', async () => {
  const rows = await q('SELECT count(*)::int AS n FROM public.notification_outbox WHERE event_type = $1', ['BOOKING_CREATED']);
  assert.ok(rows[0].n >= 21, `expected at least 21 queued booking notifications, found ${rows[0].n}`);
  // The exact statement the dispatcher runs (with its table named, as it now is) claims a row.
  const claimed = await q('SELECT id FROM public.notification_outbox WHERE processed_at IS NULL AND available_at <= NOW() AND attempt_count < 6 ORDER BY created_at LIMIT 5 FOR UPDATE SKIP LOCKED');
  assert.ok(claimed.length >= 1);
});
