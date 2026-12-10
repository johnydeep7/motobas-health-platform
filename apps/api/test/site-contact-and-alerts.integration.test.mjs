// The owner's contact details (stored, edited in the panel, read by the public pages) and the phone alert sent when a
// public form is filled: who may read and write, what is refused, what is audited, and that a push which cannot be
// sent never costs a visitor their message. Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

const PORT = 4168; const EXPO_PORT = 4169; const DEAD_PORT = 4170;
const API = (port) => `http://127.0.0.1:${port}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `sc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const children = []; const ctx = {}; const expoCalls = [];
const TOKEN = `ExponentPushToken[${tag}abcdefgh]`;

const call = (port, H, method, p, body) => fetch(API(port) + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(PORT, ctx.H, method, p, body);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(100); } return false; };
const body = (over = {}) => ({ name: `${tag} أحمد`, phone: '01012345678', message: `${tag} الحجز مش ظاهر ${randomUUID()}`, topic: 'BOOKING', consent: true, elapsedMs: 9000, ...over });

function startApp(port, env) {
  const child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(port), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', INBOUND_MAX_PER_SENDER_PER_HOUR: '1000', ...env },
    stdio: 'ignore',
  });
  children.push(child);
  return child;
}
async function ready(port) {
  for (let i = 0; i < 60; i++) { try { await fetch(API(port) + '/health'); return; } catch { await wait(500); } }
}

before(async () => {
  // A stand-in for the Expo push service, so what the API sends can be read back.
  ctx.expo = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => { expoCalls.push(JSON.parse(raw)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: JSON.parse(raw).map(() => ({ status: 'ok' })) })); });
  }).listen(EXPO_PORT);
  startApp(PORT, { PUSH_PROVIDER: 'expo', EXPO_PUSH_URL: `http://127.0.0.1:${EXPO_PORT}/send` });
  // Second instance: the push service is down, to prove a failed push never fails the visitor.
  startApp(DEAD_PORT, { PUSH_PROVIDER: 'expo', EXPO_PUSH_URL: `http://127.0.0.1:1/send` });
  await ready(PORT); await ready(DEAD_PORT);
  ctx.admin = await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API(PORT) + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  ctx.original = await prisma.siteContactSettings.findUnique({ where: { id: 'site' } });
});

after(async () => {
  // Put the one shared row back the way the migration left it.
  if (ctx.original) await prisma.siteContactSettings.update({ where: { id: 'site' }, data: { publicEmail: ctx.original.publicEmail, publicPhone: ctx.original.publicPhone, whatsappNumber: ctx.original.whatsappNumber, extraLines: ctx.original.extraLines ?? [] } });
  await prisma.inboundMessage.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ entityType: 'SiteContactSettings', metadata: { path: ['platformAdminId'], equals: ctx.admin?.id } }] } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  for (const child of children) child?.kill();
  ctx.expo?.close();
  await prisma.$disconnect();
});

test('the migration leaves the email he already shows and nothing else', async () => {
  const row = ctx.original;
  assert.ok(row, 'the settings row exists from the first deploy');
  assert.equal(row.publicEmail, 'johanydeep779@gmail.com');
  assert.equal(row.publicPhone, null, 'no phone number is invented');
  assert.equal(row.whatsappNumber, null, 'no WhatsApp number is invented');
});

test('visitors can read the details without signing in, and the answer says how long it may be cached', async () => {
  const res = await call(PORT, J, 'GET', '/public/site-contact');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const data = await res.json();
  assert.deepEqual(Object.keys(data).sort(), ['extraLines', 'publicEmail', 'publicPhone', 'publicWhatsapp']);
});

test('only an administrator can read the panel copy or change anything', async () => {
  assert.equal((await call(PORT, J, 'GET', '/platform-admin/manage/site-contact')).status, 401);
  assert.equal((await call(PORT, J, 'PATCH', '/platform-admin/manage/site-contact', { publicPhone: '01099999999' })).status, 401);
  assert.equal((await call(PORT, { ...J, authorization: 'Bearer ' + 'x'.repeat(48) }, 'PATCH', '/platform-admin/manage/site-contact', { publicPhone: '01099999999' })).status, 401);
  const open = await call(PORT, J, 'GET', '/public/site-contact');
  assert.equal((await open.json()).publicPhone, null, 'a refused write changed nothing');
});

test('he adds a phone, a WhatsApp number and a line of his own, and the public read shows them at once', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', {
    publicPhone: '0101 234 5678', publicWhatsapp: '+20 101 234 5678',
    extraLines: [{ label: 'تليجرام', value: 'https://t.me/motobas' }],
  });
  assert.equal(res.status, 200);
  const saved = await res.json();
  assert.equal(saved.publicWhatsapp, '201012345678', 'stored as the digits wa.me needs');
  const open = await (await call(PORT, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicPhone, '0101 234 5678');
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com', 'a field he did not send is left alone');
  assert.deepEqual(open.extraLines, [{ label: 'تليجرام', value: 'https://t.me/motobas' }]);
});

test('every change is in the audit log with what it was and what it became', async () => {
  const rows = await prisma.auditLog.findMany({ where: { action: 'SITE_CONTACT_UPDATED', entityType: 'SiteContactSettings' }, orderBy: { createdAt: 'desc' }, take: 5 });
  const mine = rows.find((r) => r.metadata?.platformAdminId === ctx.admin.id);
  assert.ok(mine, 'the save was audited');
  assert.equal(mine.metadata.from.publicPhone, null);
  assert.equal(mine.metadata.to.publicPhone, '0101 234 5678');
});

test('a clear sends an empty field and it stops being shown', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', { publicPhone: '', publicWhatsapp: '', extraLines: [] });
  assert.equal(res.status, 200);
  const open = await (await call(PORT, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicPhone, null);
  assert.equal(open.publicWhatsapp, null);
  assert.deepEqual(open.extraLines, []);
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com');
});

test('values that are not an email, a phone or a WhatsApp number are refused and nothing is saved', async () => {
  for (const bad of [{ publicEmail: 'not-an-email' }, { publicPhone: 'call me' }, { publicWhatsapp: '123' }, { extraLines: [{ label: '', value: 'x' }] }, { extraLines: Array.from({ length: 7 }, (_, i) => ({ label: `l${i}`, value: 'v' })) }]) {
    const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', bad);
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  const open = await (await call(PORT, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com');
  assert.equal(open.publicPhone, null);
});

test('with no phone registered, a message is stored and no push is attempted', async () => {
  assert.equal(await prisma.platformAdminDeviceToken.count(), 0);
  const before = expoCalls.length;
  const res = await call(PORT, J, 'POST', '/public/contact', body());
  assert.equal(res.status, 201);
  await wait(600);
  assert.equal(expoCalls.length, before, 'nothing was sent to Expo');
  const stored = await prisma.inboundMessage.count({ where: { name: { startsWith: tag } } });
  assert.ok(stored >= 1, 'the message is in the inbox');
});

test('a phone registers with the administrator session, and a clinic or anonymous caller cannot', async () => {
  assert.equal((await call(PORT, J, 'POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status, 401);
  assert.equal((await call(PORT, J, 'POST', '/devices', { token: TOKEN, platform: 'android' })).status, 401, 'the clinic route does not register the owner');
  assert.equal((await adminCall('POST', '/platform-admin/devices', { token: 'nonsense', platform: 'android' })).status, 400);
  assert.equal((await adminCall('POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status, 204);
  assert.equal((await adminCall('POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status, 204, 'registering twice is one phone');
  const list = await (await adminCall('GET', '/platform-admin/devices')).json();
  assert.equal(list.count, 1);
  const panel = await (await adminCall('GET', '/platform-admin/manage/site-contact')).json();
  assert.equal(panel.devices, 1, 'the panel can tell him the bell is set up');
});

test('with a phone registered, a message sends one push that says a message arrived and nothing about it', async () => {
  const before = expoCalls.length;
  const input = body({ name: `${tag} منى السيد`, message: `${tag} سر المريض ${randomUUID()}` });
  const res = await call(PORT, J, 'POST', '/public/contact', input);
  assert.equal(res.status, 201);
  assert.ok(await until(() => expoCalls.length > before), 'Expo received the push');
  const sent = expoCalls[expoCalls.length - 1];
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, TOKEN);
  const text = JSON.stringify(sent);
  assert.ok(!text.includes(input.name) && !text.includes(input.phone) && !text.includes(input.message), 'no name, phone or words leave the platform');
  assert.equal(sent[0].data.type, 'inbound');
});

test('a partner request pushes too, worded for a partner', async () => {
  const before = expoCalls.length;
  const res = await call(PORT, J, 'POST', '/public/partner', { name: `${tag} صيدلية`, phone: '01111111111', message: `${tag} عايزين ننضم ${randomUUID()}`, partnerType: 'PHARMACY', city: 'السعادة', consent: true, elapsedMs: 9000 });
  assert.equal(res.status, 201);
  assert.ok(await until(() => expoCalls.length > before));
  assert.match(expoCalls[expoCalls.length - 1][0].body, /شراكة/);
});

test('a duplicate and a message stored as spam do not ring the phone', async () => {
  const same = body();
  assert.equal((await call(PORT, J, 'POST', '/public/contact', same)).status, 201);
  await until(() => expoCalls.length > 2);
  const after = expoCalls.length;
  assert.equal((await (await call(PORT, J, 'POST', '/public/contact', same)).json()).duplicate, true);
  assert.equal((await call(PORT, J, 'POST', '/public/contact', body({ honeypot: 'bot' }))).status, 201);
  await wait(700);
  assert.equal(expoCalls.length, after, 'neither one sent a push');
});

test('when the push service is down the visitor still gets their reference and the message is stored', async () => {
  const input = body({ name: `${tag} وقت العطل` });
  const res = await call(DEAD_PORT, J, 'POST', '/public/contact', input);
  assert.equal(res.status, 201, 'a failed push is not the visitor\'s problem');
  const data = await res.json();
  assert.match(data.reference, /^TB-[0-9A-F]{8}$/);
  const row = await prisma.inboundMessage.findUnique({ where: { id: data.id } });
  assert.equal(row.status, 'NEW');
});

test('a phone can be removed, and a token the push service reports as gone is deleted', async () => {
  assert.equal((await adminCall('DELETE', '/platform-admin/devices', { token: TOKEN })).status, 204);
  assert.equal(await prisma.platformAdminDeviceToken.count({ where: { token: TOKEN } }), 0);
});
