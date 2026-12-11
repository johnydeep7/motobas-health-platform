// A laboratory on the public pages: a request-based test needs no schedule, a direct one is bookable only while it
// has an open slot, and a contact-only one is never given a booking form. Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4152; const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = randomUUID().slice(0, 8);
let child; const ctx = {};

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const lab = await prisma.organization.create({ data: { name: `Lab ${tag}`, type: 'LABORATORY', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: lab.id, villageId: village.id, name: 'Main', addressLine: 'x', phone: '+201000000000' } });
  const tests = await Promise.all(['CBC', 'Liver', 'Home visit'].map((name) => prisma.medicalService.create({ data: { nameAr: `${name}-${tag}`, category: 'LAB_TEST' } })));
  const svc = (bookingMode, i, durationMinutes = 15) => prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: tests[i].id, bookingMode, durationMinutes } });
  ctx.bookable = await svc('DIRECT', 0);
  ctx.noSlots = await svc('DIRECT', 1);
  ctx.request = await svc('REQUEST', 2);
  ctx.contact = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: tests[2].id, bookingMode: 'CONTACT_ONLY' } });
  ctx.branch = branch; ctx.lab = lab;
  // One open slot for the bookable service, tomorrow morning Cairo time.
  const start = new Date(Date.now() + 20 * 3600_000);
  await prisma.availabilitySlot.create({ data: {
    branchServiceId: ctx.bookable.id, slotKey: `slot-${tag}`, startsAt: start, endsAt: new Date(start.getTime() + 15 * 60_000),
    capacity: 1, bookedCount: 0, status: 'OPEN',
  } });
  ctx.listing = await prisma.directoryListing.create({ data: {
    key: `listing-${tag}`, kind: 'LAB', nameAr: `معمل ${tag}`, specialtyAr: 'تحاليل طبية', villageNameAr: `V-${tag}`,
    phone: '+201000000000', sources: [{ url: 'https://example.test/source' }], organizationId: lab.id, verificationStatus: 'VERIFIED',
  } });
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

const getJson = async (p) => { const r = await fetch(API + p); return { status: r.status, body: await r.json() }; };
const byId = (services, id) => services.find((s) => s.id === id);

test('a laboratory page says what each test can actually do', async () => {
  const { status, body } = await getJson(`/directory/clinics/${ctx.branch.id}`);
  assert.equal(status, 200);
  assert.equal(byId(body.services, ctx.bookable.id).bookingState, 'BOOKABLE');
  assert.equal(byId(body.services, ctx.noSlots.id).bookingState, 'NO_SLOTS');
  assert.equal(byId(body.services, ctx.request.id).bookingState, 'REQUEST');
  assert.equal(byId(body.services, ctx.contact.id).bookingState, 'CONTACT_ONLY');
});

test('the place page linked to the laboratory carries the same state', async () => {
  const { status, body } = await getJson(`/directory/listings/${ctx.listing.id}/booking`);
  assert.equal(status, 200);
  assert.equal(body.linked, true);
  assert.equal(byId(body.services, ctx.bookable.id).bookingState, 'BOOKABLE');
  assert.equal(byId(body.services, ctx.noSlots.id).bookingState, 'NO_SLOTS');
  assert.equal(byId(body.services, ctx.request.id).bookingState, 'REQUEST');
  assert.equal(byId(body.services, ctx.contact.id).bookingState, 'CONTACT_ONLY');
});

test('search and the service page report it too, so no screen offers a dead form', async () => {
  const search = await getJson(`/directory/services?q=${encodeURIComponent(`Liver-${tag}`)}`);
  assert.equal(search.status, 200);
  assert.equal(byId(search.body.items, ctx.noSlots.id).bookingState, 'NO_SLOTS');
  const one = await getJson(`/directory/services/${ctx.noSlots.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.bookingState, 'NO_SLOTS');
});

test('the API still refuses a booking the page would never have offered', async () => {
  const r = await fetch(API + '/bookings', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() }, body: JSON.stringify({
    branchServiceId: ctx.contact.id, mode: 'DIRECT', patientName: 'Test Patient', patientPhone: '+201000000001', verificationToken: 'x',
    ...(await consentFor(API)),
  }) });
  assert.ok(r.status === 400 || r.status === 404, `contact-only booking is refused, got ${r.status}`);
});
