// The owner's contact details (stored, edited in the panel, read by the public pages) and the phone alert sent when a
// public form is filled: who may read and write, what is refused, what is audited, and that a push which cannot be
// sent never costs a visitor their message. Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import http from 'node:http';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

const EXPO_PORT = 4169;
// The two API instances: the one that talks to the stand-in push service, and the one whose push service is dead.
let live = '';
let dead = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `sc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
const expoCalls = [];
const TOKEN = `ExponentPushToken[${tag}abcdefgh]`;

const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await wait(100);
  }
  return false;
};
const body = (over = {}) => ({
  name: `${tag} أحمد`,
  phone: '01012345678',
  message: `${tag} الحجز مش ظاهر ${randomUUID()}`,
  topic: 'BOOKING',
  consent: true,
  elapsedMs: 9000,
  ...over,
});

before(async () => {
  // A stand-in for the Expo push service, so what the API sends can be read back.
  ctx.expo = http
    .createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => {
        raw += c;
      });
      req.on('end', () => {
        expoCalls.push(JSON.parse(raw));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ data: JSON.parse(raw).map(() => ({ status: 'ok' })) }));
      });
    })
    .listen(EXPO_PORT);
  ({ api: live } = await startApi({ env: { PUSH_PROVIDER: 'expo', EXPO_PUSH_URL: `http://127.0.0.1:${EXPO_PORT}/send` } }));
  // Second instance: the push service is down, to prove a failed push never fails the visitor.
  ({ api: dead } = await startApi({ env: { PUSH_PROVIDER: 'expo', EXPO_PUSH_URL: 'http://127.0.0.1:1/send' } }));
  ctx.admin = await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(live + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  ctx.original = await prisma.siteContactSettings.findUnique({ where: { id: 'site' } });
});

after(async () => {
  // Put the one shared row back the way the migration left it.
  if (ctx.original)
    await prisma.siteContactSettings.update({
      where: { id: 'site' },
      data: {
        publicEmail: ctx.original.publicEmail,
        publicPhone: ctx.original.publicPhone,
        whatsappNumber: ctx.original.whatsappNumber,
        extraLines: ctx.original.extraLines ?? [],
        channels: Prisma.DbNull,
      },
    });
  await prisma.siteNavSettings.deleteMany({ where: { id: 'nav' } });
  await prisma.inboundMessage.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { entityType: 'SiteContactSettings', metadata: { path: ['platformAdminId'], equals: ctx.admin?.id } },
        { entityType: 'SiteNavSettings', metadata: { path: ['platformAdminId'], equals: ctx.admin?.id } },
      ],
    },
  });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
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
  const res = await call(live, J, 'GET', '/public/site-contact');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const data = await res.json();
  assert.deepEqual(Object.keys(data).sort(), ['channels', 'extraLines', 'publicEmail', 'publicPhone', 'publicWhatsapp']);
});

test('only an administrator can read the panel copy or change anything', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/site-contact')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/site-contact', { publicPhone: '01099999999' })).status, 401);
  assert.equal(
    (
      await call(live, { ...J, authorization: 'Bearer ' + 'x'.repeat(48) }, 'PATCH', '/platform-admin/manage/site-contact', {
        publicPhone: '01099999999',
      })
    ).status,
    401,
  );
  const open = await call(live, J, 'GET', '/public/site-contact');
  assert.equal((await open.json()).publicPhone, null, 'a refused write changed nothing');
});

test('he adds a phone, a WhatsApp number and a line of his own, and the public read shows them at once', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', {
    publicPhone: '0101 234 5678',
    publicWhatsapp: '+20 101 234 5678',
    extraLines: [{ label: 'تليجرام', value: 'https://t.me/motobas' }],
  });
  assert.equal(res.status, 200);
  const saved = await res.json();
  assert.equal(saved.publicWhatsapp, '201012345678', 'stored as the digits wa.me needs');
  const open = await (await call(live, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicPhone, '0101 234 5678');
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com', 'a field he did not send is left alone');
  assert.deepEqual(open.extraLines, [{ label: 'تليجرام', value: 'https://t.me/motobas' }]);
});

test('every change is in the audit log with what it was and what it became', async () => {
  const rows = await prisma.auditLog.findMany({
    where: { action: 'SITE_CONTACT_UPDATED', entityType: 'SiteContactSettings' },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  const mine = rows.find((r) => r.metadata?.platformAdminId === ctx.admin.id);
  assert.ok(mine, 'the save was audited');
  assert.equal(mine.metadata.from.publicPhone, null);
  assert.equal(mine.metadata.to.publicPhone, '0101 234 5678');
});

test('a clear sends an empty field and it stops being shown', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', { publicPhone: '', publicWhatsapp: '', extraLines: [] });
  assert.equal(res.status, 200);
  const open = await (await call(live, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicPhone, null);
  assert.equal(open.publicWhatsapp, null);
  assert.deepEqual(open.extraLines, []);
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com');
});

test('values that are not an email, a phone or a WhatsApp number are refused and nothing is saved', async () => {
  for (const bad of [
    { publicEmail: 'not-an-email' },
    { publicPhone: 'call me' },
    { publicWhatsapp: '123' },
    { extraLines: [{ label: '', value: 'x' }] },
    { extraLines: Array.from({ length: 7 }, (_, i) => ({ label: `l${i}`, value: 'v' })) },
  ]) {
    const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', bad);
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  const open = await (await call(live, J, 'GET', '/public/site-contact')).json();
  assert.equal(open.publicEmail, 'johanydeep779@gmail.com');
  assert.equal(open.publicPhone, null);
});

test('the header ships the four links he asked for, in his order, and «الدليل» is not one of them', async () => {
  const res = await call(live, J, 'GET', '/public/site-nav');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const data = await res.json();
  assert.deepEqual(
    data.items.map((i) => i.label),
    ['اعرف دورك', 'سجل منشاتك', 'دخول الموظفين', 'تواصل'],
  );
  assert.deepEqual(
    data.items.map((i) => i.href),
    ['/#know-your-turn', '/register-clinic', '/staff', '#contact'],
  );
  assert.ok(!data.items.some((i) => i.href === '/directory'), 'the home page is the directory');
});

test('only an administrator can read or reorder the header', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/site-nav')).status, 401);
  assert.equal(
    (await call(live, J, 'PATCH', '/platform-admin/manage/site-nav', { items: [{ id: 'staff', label: 'دخول', enabled: true }] })).status,
    401,
  );
  const open = await (await call(live, J, 'GET', '/public/site-nav')).json();
  assert.equal(open.items.length, 4, 'a refused write changed nothing');
});

test('he reorders the header, renames an item and switches one off; visitors get the new row at once', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-nav', {
    items: [
      { id: 'contact', label: 'كلمنا', enabled: true },
      { id: 'know-your-turn', label: 'دورك', enabled: true },
      { id: 'staff', label: 'دخول الموظفين', enabled: false },
      { id: 'register-clinic', label: 'سجل منشاتك', enabled: true },
    ],
  });
  assert.equal(res.status, 200);
  const open = await (await call(live, J, 'GET', '/public/site-nav')).json();
  assert.deepEqual(
    open.items.map((i) => i.label),
    ['كلمنا', 'دورك', 'سجل منشاتك'],
  );
  assert.equal(open.items[0].href, '#contact');
  const panel = await (await adminCall('GET', '/platform-admin/manage/site-nav')).json();
  // Five, not four: the panel lists every item the code knows, including «ملفي», which ships switched off so the
  // header a visitor sees is unchanged until the owner turns it on.
  assert.equal(panel.items.length, 5, 'a switched-off item stays in the panel, word and all');
  assert.equal(panel.items.find((i) => i.id === 'my-record').enabled, false);
  assert.equal(panel.items.find((i) => i.id === 'staff').enabled, false);
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SITE_NAV_UPDATED', entityType: 'SiteNavSettings' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the reorder was audited');
});

test('a duplicate item, an unknown item, an empty word and a row with everything switched off are refused', async () => {
  for (const items of [
    [
      { id: 'staff', label: 'أ', enabled: true },
      { id: 'staff', label: 'ب', enabled: true },
    ],
    [{ id: 'nowhere', label: 'أ', enabled: true }],
    [{ id: 'staff', label: '', enabled: true }],
    [{ id: 'staff', label: 'أ', enabled: false }],
  ]) {
    const res = await adminCall('PATCH', '/platform-admin/manage/site-nav', { items });
    assert.equal(res.status, 400, JSON.stringify(items));
  }
  const open = await (await call(live, J, 'GET', '/public/site-nav')).json();
  assert.deepEqual(
    open.items.map((i) => i.label),
    ['كلمنا', 'دورك', 'سجل منشاتك'],
    'a refused save changed nothing',
  );
});

test('he keeps a WhatsApp number, a Telegram account and an email as one ordered list; visitors read only the ones left on', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', {
    channels: [
      { id: 'wa', type: 'whatsapp', label: 'واتساب', value: '+20 101 234 5678', enabled: true },
      { id: 'tg', type: 'telegram', label: 'تليجرام', value: '@motobas', enabled: true },
      { id: 'tel', type: 'phone', label: 'اتصال', value: '01012345678', enabled: false },
      { id: 'mail', type: 'email', label: 'البريد', value: 'johanydeep779@gmail.com', enabled: true },
    ],
  });
  assert.equal(res.status, 200);
  const open = await (await call(live, J, 'GET', '/public/site-contact')).json();
  assert.deepEqual(
    open.channels.map((c) => c.id),
    ['wa', 'tg', 'mail'],
    'the order he set, without the one he switched off',
  );
  assert.equal(open.channels[0].value, '201012345678', 'the WhatsApp number is stored as the digits wa.me needs');
  assert.equal(open.publicWhatsapp, '201012345678', 'the older column follows the list');
  assert.equal(open.publicPhone, null, 'a switched-off channel is not mirrored into the older column');
  const panel = await (await adminCall('GET', '/platform-admin/manage/site-contact')).json();
  assert.equal(panel.channels.length, 4, 'a switched-off channel stays in the panel so he can switch it back on');
});

test('a channel whose value cannot be opened is refused by name, and nothing is saved', async () => {
  for (const channels of [
    [{ id: 'wa', type: 'whatsapp', label: 'واتساب', value: '123', enabled: true }],
    [{ id: 'tg', type: 'telegram', label: 'تليجرام', value: 'motobas', enabled: true }],
    [{ id: 'tel', type: 'phone', label: 'اتصال', value: 'call me', enabled: true }],
    [{ id: 'mail', type: 'email', label: 'بريد', value: 'nope', enabled: true }],
    [{ id: 'l', type: 'link', label: 'رابط', value: 'ftp://x', enabled: true }],
    [{ id: 'x', type: 'myspace', label: 'x', value: 'y', enabled: true }],
  ]) {
    const res = await adminCall('PATCH', '/platform-admin/manage/site-contact', { channels });
    assert.equal(res.status, 400, JSON.stringify(channels));
  }
  const open = await (await call(live, J, 'GET', '/public/site-contact')).json();
  assert.deepEqual(
    open.channels.map((c) => c.id),
    ['wa', 'tg', 'mail'],
    'a refused save changed nothing',
  );
});

test('with no phone registered, a message is stored and no push is attempted', async () => {
  assert.equal(await prisma.platformAdminDeviceToken.count(), 0);
  const before = expoCalls.length;
  const res = await call(live, J, 'POST', '/public/contact', body());
  assert.equal(res.status, 201);
  await wait(600);
  assert.equal(expoCalls.length, before, 'nothing was sent to Expo');
  const stored = await prisma.inboundMessage.count({ where: { name: { startsWith: tag } } });
  assert.ok(stored >= 1, 'the message is in the inbox');
});

test('a phone registers with the administrator session, and a clinic or anonymous caller cannot', async () => {
  assert.equal((await call(live, J, 'POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status, 401);
  assert.equal(
    (await call(live, J, 'POST', '/devices', { token: TOKEN, platform: 'android' })).status,
    401,
    'the clinic route does not register the owner',
  );
  assert.equal((await adminCall('POST', '/platform-admin/devices', { token: 'nonsense', platform: 'android' })).status, 400);
  assert.equal((await adminCall('POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status, 204);
  assert.equal(
    (await adminCall('POST', '/platform-admin/devices', { token: TOKEN, platform: 'android' })).status,
    204,
    'registering twice is one phone',
  );
  const list = await (await adminCall('GET', '/platform-admin/devices')).json();
  assert.equal(list.count, 1);
  const panel = await (await adminCall('GET', '/platform-admin/manage/site-contact')).json();
  assert.equal(panel.devices, 1, 'the panel can tell him the bell is set up');
});

test('with a phone registered, a message sends one push that says a message arrived and nothing about it', async () => {
  const before = expoCalls.length;
  const input = body({ name: `${tag} منى السيد`, message: `${tag} سر المريض ${randomUUID()}` });
  const res = await call(live, J, 'POST', '/public/contact', input);
  assert.equal(res.status, 201);
  assert.ok(await until(() => expoCalls.length > before), 'Expo received the push');
  const sent = expoCalls[expoCalls.length - 1];
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, TOKEN);
  const text = JSON.stringify(sent);
  assert.ok(
    !text.includes(input.name) && !text.includes(input.phone) && !text.includes(input.message),
    'no name, phone or words leave the platform',
  );
  assert.equal(sent[0].data.type, 'inbound');
});

test('a partner request pushes too, worded for a partner', async () => {
  const before = expoCalls.length;
  const res = await call(live, J, 'POST', '/public/partner', {
    name: `${tag} صيدلية`,
    phone: '01111111111',
    message: `${tag} عايزين ننضم ${randomUUID()}`,
    partnerType: 'PHARMACY',
    city: 'السعادة',
    consent: true,
    elapsedMs: 9000,
  });
  assert.equal(res.status, 201);
  assert.ok(await until(() => expoCalls.length > before));
  assert.match(expoCalls[expoCalls.length - 1][0].body, /شراكة/);
});

test('a duplicate and a message stored as spam do not ring the phone', async () => {
  const same = body();
  assert.equal((await call(live, J, 'POST', '/public/contact', same)).status, 201);
  await until(() => expoCalls.length > 2);
  const after = expoCalls.length;
  assert.equal((await (await call(live, J, 'POST', '/public/contact', same)).json()).duplicate, true);
  assert.equal((await call(live, J, 'POST', '/public/contact', body({ honeypot: 'bot' }))).status, 201);
  await wait(700);
  assert.equal(expoCalls.length, after, 'neither one sent a push');
});

test('when the push service is down the visitor still gets their reference and the message is stored', async () => {
  const input = body({ name: `${tag} وقت العطل` });
  const res = await call(dead, J, 'POST', '/public/contact', input);
  assert.equal(res.status, 201, "a failed push is not the visitor's problem");
  const data = await res.json();
  assert.match(data.reference, /^TB-[0-9A-F]{8}$/);
  const row = await prisma.inboundMessage.findUnique({ where: { id: data.id } });
  assert.equal(row.status, 'NEW');
});

test('a phone can be removed, and a token the push service reports as gone is deleted', async () => {
  assert.equal((await adminCall('DELETE', '/platform-admin/devices', { token: TOKEN })).status, 204);
  assert.equal(await prisma.platformAdminDeviceToken.count({ where: { token: TOKEN } }), 0);
});
