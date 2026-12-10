// The two public forms and the inbox he reads them in: what a visitor can send, what is refused, what is stored as
// spam, and that a message really arrives in the panel with a count on it. Needs PostgreSQL with migrations applied
// and `npm run build:api`.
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

const PORT = 4167;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `in${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const children = []; const ctx = {};

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const submit = async (kind, body) => {
  const res = await call(J, 'POST', `/public/${kind}`, body);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const contactBody = (over = {}) => ({
  name: `${tag} أحمد`, phone: '01012345678', message: `${tag} الحجز مش ظاهر عندي`, topic: 'BOOKING', consent: true, elapsedMs: 9000, ...over,
});
const partnerBody = (over = {}) => ({
  name: `${tag} صيدلية النور`, phone: '01111111111', message: `${tag} صيدلية في السعادة`, partnerType: 'PHARMACY', city: 'السعادة', consent: true, elapsedMs: 9000, ...over,
});
const adminCall = (method, p, body) => call(ctx.H, method, p, body);

function startApp(env) {
  const child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', INBOUND_MAX_PER_SENDER_PER_HOUR: '1000', ...env },
    stdio: 'ignore',
  });
  children.push(child);
  return child;
}

before(async () => {
  startApp({ API_PORT: String(PORT) });
  for (let i = 0; i < 60; i++) {
    try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.inboundMessage.deleteMany({ where: { name: { startsWith: tag } } });
  for (const child of children) child?.kill();
  await prisma.$disconnect();
});

test('a contact message from a visitor with no account is stored and answered with a reference', async () => {
  const res = await submit('contact', contactBody());
  assert.equal(res.status, 201);
  assert.match(res.body.reference, /^TB-[0-9A-F]{8}$/, 'the person gets something to quote');
  assert.equal(res.body.duplicate, false);

  const row = await prisma.inboundMessage.findUnique({ where: { id: res.body.id } });
  assert.equal(row.kind, 'CONTACT');
  assert.equal(row.topic, 'BOOKING');
  assert.equal(row.status, 'NEW');
  assert.equal(row.phone, '+201012345678', 'an Egyptian mobile is stored the one way it is dialled');
  assert.equal(row.partnerType, null);
  assert.equal(row.city, null);
});

test('a partner request keeps the type and the place, so he knows who to call first', async () => {
  const res = await submit('partner', partnerBody({ partnerType: 'LAB', city: 'الجزيرة الخضراء' }));
  assert.equal(res.status, 201);
  const row = await prisma.inboundMessage.findUnique({ where: { id: res.body.id } });
  assert.equal(row.kind, 'PARTNER');
  assert.equal(row.partnerType, 'LAB');
  assert.equal(row.city, 'الجزيرة الخضراء');
  assert.equal(row.topic, null);
});

test('every kind of partner is accepted, including the one that has no type', async () => {
  for (const partnerType of ['CLINIC', 'LAB', 'PHARMACY', 'RADIOLOGY', 'MARKETING', 'OTHER']) {
    const res = await submit('partner', partnerBody({ partnerType, city: 'مطوبس', message: `نوع ${partnerType}` }));
    assert.equal(res.status, 201, partnerType);
  }
  // A partner who leaves the type out is still a partner: the form defaults to OTHER rather than turning them away.
  const res = await submit('partner', partnerBody({ partnerType: undefined, message: 'مش عارف اختار إيه' }));
  assert.equal(res.status, 201);
  const row = await prisma.inboundMessage.findUnique({ where: { id: res.body.id } });
  assert.equal(row.partnerType, 'OTHER');
});

test('what is not a message is refused before it is stored', async () => {
  assert.equal((await submit('contact', contactBody({ phone: '123' }))).status, 400, 'a phone that cannot be dialled');
  assert.equal((await submit('contact', contactBody({ message: 'ا' }))).status, 400, 'a message too short to act on');
  assert.equal((await submit('contact', contactBody({ consent: undefined }))).status, 400, 'no agreement to store it');
  assert.equal((await submit('contact', contactBody({ topic: 'TOASTER' }))).status, 400, 'a topic that is not one of the choices');
  assert.equal((await submit('partner', partnerBody({ city: '' }))).status, 400, 'a partner with no place');
  assert.equal((await submit('partner', partnerBody({ partnerType: 'BAKERY' }))).status, 400, 'a type that is not offered');
  // A field nobody may set: the DTO is whitelisted, so it is refused rather than quietly stored.
  assert.equal((await submit('contact', contactBody({ status: 'ANSWERED' }))).status, 400);
});

test('the same message sent twice by the same person is one row, and the second answer says so', async () => {
  const first = await submit('contact', contactBody({ phone: '01098765432', message: 'بعتتها مرتين بالغلط' }));
  const second = await submit('contact', contactBody({ phone: '01098765432', message: 'بعتتها مرتين بالغلط' }));
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(second.body.duplicate, true);
  assert.equal(second.body.reference, first.body.reference);
  const rows = await prisma.inboundMessage.count({ where: { phone: '+201098765432', message: 'بعتتها مرتين بالغلط' } });
  assert.equal(rows, 1);
});

test('a filled honeypot is stored as spam and never counted as a message waiting for him', async () => {
  const before = await (await adminCall('GET', '/platform-admin/manage/inbox/unread')).json();
  const res = await submit('contact', contactBody({ name: `${tag} bot`, honeypot: 'http://spam.example', message: 'viagra cheap' }));
  assert.equal(res.status, 201, 'a bot is told nothing: it gets the same answer as a person');
  const row = await prisma.inboundMessage.findUnique({ where: { id: res.body.id } });
  assert.equal(row.status, 'SPAM');
  assert.ok(row.spamScore >= 50);
  assert.match(row.spamReason, /حقل مخفي/);

  const after = await (await adminCall('GET', '/platform-admin/manage/inbox/unread')).json();
  assert.equal(after.new, before.new, 'spam does not move the badge');
});

test('a form sent faster than a person can type is spam, and so is a message with no words in it', async () => {
  const fast = await submit('contact', contactBody({ name: `${tag} fast`, elapsedMs: 100, message: 'سريع' }));
  assert.equal((await prisma.inboundMessage.findUnique({ where: { id: fast.body.id } })).status, 'SPAM');

  const noWords = await submit('contact', contactBody({ name: `${tag} nums`, message: '1234567890123' }));
  const row = await prisma.inboundMessage.findUnique({ where: { id: noWords.body.id } });
  assert.equal(row.status, 'SPAM');
  assert.match(row.spamReason, /من غير كلام/);
});

test('the inbox is the owner\u2019s alone', async () => {
  assert.equal((await call(J, 'GET', '/platform-admin/manage/inbox')).status, 401);
  assert.equal((await call(J, 'GET', '/platform-admin/manage/inbox/unread')).status, 401);
  assert.equal((await call(J, 'POST', `/platform-admin/manage/inbox/${randomUUID()}/status`, { status: 'READ' })).status, 401);
});

test('the message he received is in the list, readable, with its type and its reference', async () => {
  const sent = await submit('partner', partnerBody({ name: `${tag} معمل الحياة`, partnerType: 'LAB', city: 'مطوبس', message: `${tag} معمل تحاليل في شارع المحكمة` }));
  const list = await (await adminCall('GET', '/platform-admin/manage/inbox?kind=PARTNER&status=NEW')).json();
  const row = list.items.find((item) => item.id === sent.body.id);
  assert.ok(row, 'the message is in the inbox');
  assert.equal(row.reference, sent.body.reference);
  assert.equal(row.partnerType, 'LAB');
  assert.equal(row.city, 'مطوبس');
  assert.equal(row.message, `${tag} معمل تحاليل في شارع المحكمة`);
  assert.equal(row.phone, '+201111111111');
  assert.ok(list.counts.new >= 1);
});

test('he can sort by kind, by status and by what he remembers: a name, a number or a word', async () => {
  const partners = await (await adminCall('GET', '/platform-admin/manage/inbox?kind=PARTNER')).json();
  assert.ok(partners.items.every((item) => item.kind === 'PARTNER'));

  const spam = await (await adminCall('GET', '/platform-admin/manage/inbox?status=SPAM')).json();
  assert.ok(spam.items.every((item) => item.status === 'SPAM'));

  const byName = await (await adminCall('GET', `/platform-admin/manage/inbox?q=${encodeURIComponent(`${tag} معمل الحياة`)}`)).json();
  assert.ok(byName.items.some((item) => item.name === `${tag} معمل الحياة`));

  const byPhone = await (await adminCall('GET', '/platform-admin/manage/inbox?q=01111111111')).json();
  assert.ok(byPhone.items.length >= 1, 'a phone written without the country code still finds the row');

  const byWord = await (await adminCall('GET', `/platform-admin/manage/inbox?q=${encodeURIComponent('شارع المحكمة')}`)).json();
  assert.ok(byWord.items.some((item) => item.message.includes('شارع المحكمة')));
});

test('the badge the panel shows on open counts what is waiting, and names the newest one', async () => {
  const sent = await submit('partner', partnerBody({ name: `${tag} أحدث رسالة`, message: 'آخر رسالة وصلت' }));
  const unread = await (await adminCall('GET', '/platform-admin/manage/inbox/unread')).json();
  assert.ok(unread.new >= 1);
  assert.equal(unread.latest.id, sent.body.id);
  assert.equal(unread.latest.reference, sent.body.reference);
  assert.equal(unread.latest.name, `${tag} أحدث رسالة`);
});

test('moving a message through the inbox is recorded, with his own words in the audit log', async () => {
  const sent = await submit('contact', contactBody({ name: `${tag} رد`, phone: '01055555555', message: 'محتاج رد' }));
  const answered = await adminCall('POST', `/platform-admin/manage/inbox/${sent.body.id}/status`, { status: 'ANSWERED', note: 'اتصلت واتحلت' });
  assert.equal(answered.status, 200);
  const row = await prisma.inboundMessage.findUnique({ where: { id: sent.body.id } });
  assert.equal(row.status, 'ANSWERED');
  assert.ok(row.answeredAt instanceof Date, 'the panel knows when he answered it');
  assert.equal(row.adminNote, 'اتصلت واتحلت');

  const audit = await prisma.auditLog.findFirst({ where: { entityType: 'InboundMessage', entityId: sent.body.id }, orderBy: { createdAt: 'desc' } });
  assert.equal(audit.action, 'INBOUND_MESSAGE_STATUS');
  assert.equal(audit.reason, 'اتصلت واتحلت');
  assert.equal(audit.metadata.to, 'ANSWERED');
});

test('a note can be kept without changing the status, and an unknown message is not invented', async () => {
  const sent = await submit('contact', contactBody({ name: `${tag} ملاحظة`, phone: '01066666666', message: 'محتاج ملاحظة' }));
  const noted = await adminCall('POST', `/platform-admin/manage/inbox/${sent.body.id}/note`, { note: 'هجرب أكلمه بكرة' });
  assert.equal(noted.status, 200);
  const row = await prisma.inboundMessage.findUnique({ where: { id: sent.body.id } });
  assert.equal(row.status, 'NEW', 'a note is not a status change');
  assert.equal(row.adminNote, 'هجرب أكلمه بكرة');

  assert.equal((await adminCall('POST', `/platform-admin/manage/inbox/${randomUUID()}/status`, { status: 'READ' })).status, 404);
  assert.equal((await adminCall('POST', `/platform-admin/manage/inbox/${sent.body.id}/status`, { status: 'ARCHIVED' })).status, 400);
});

test('one address cannot fill the inbox: the sixth message in an hour is refused', async () => {
  // The suite's main instance multiplies the limits so its own traffic never trips them. This check needs the real
  // numbers, so it runs its own API on another port with the multiplier off.
  const PORT2 = 4168;
  const API2 = `http://127.0.0.1:${PORT2}/api/v1`;
  // Two limits guard this form: the per-address one in main.ts, and the service's own "one address is flooding" rule.
  // This instance runs both at their real numbers, and starts with this address's hour empty so the count is its own.
  startApp({ API_PORT: String(PORT2), RATE_LIMIT_MULTIPLIER: '1', INBOUND_MAX_PER_SENDER_PER_HOUR: '2' });
  for (let i = 0; i < 60; i++) {
    try { await fetch(API2 + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  // The counter lives in the database the suite shares, so an earlier run's five messages would already have used up
  // this address's hour. The check is about the limiter, not about what previous runs left behind.
  await prisma.rateLimitCounter.deleteMany({ where: { key: { contains: 'public/contact' } } });
  const sender = await prisma.inboundMessage.findFirst({ where: { senderHash: { not: null } }, select: { senderHash: true } });
  await prisma.inboundMessage.deleteMany({ where: { senderHash: sender.senderHash } });
  const post = (i) => fetch(`${API2}/public/contact`, {
    method: 'POST', headers: J,
    body: JSON.stringify(contactBody({ name: `${tag} flood ${i}`, phone: '01077777777', message: `رسالة رقم ${i}` })),
  });
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await post(i)).status);
  assert.deepEqual(statuses.slice(0, 5), [201, 201, 201, 201, 201]);
  assert.equal(statuses[5], 429, 'the sixth is refused by the limiter that was already there');

  // The third message from one address is stored, but flagged: the person is never blocked, he just reads it in the
  // spam list instead of the inbox.
  const third = await prisma.inboundMessage.findFirst({ where: { name: `${tag} flood 2` }, select: { status: true, spamReason: true } });
  assert.equal(third.status, 'SPAM');
  assert.match(third.spamReason, /رسائل كتير/);
});
