// The owner's announcements: what he writes in the panel, what the site and the app are allowed to read, and the
// counters he judges the wording by. Needs PostgreSQL with migrations applied and `npm run build:api`.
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

const PORT = 4161;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `an${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
let child; const ctx = {};

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const live = async (audience) => (await (await fetch(`${API}/announcements?audience=${audience}`)).json());
const create = async (body) => {
  const res = await call(ctx.H, 'POST', '/platform-admin/manage/announcements', body);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
/** Keeps the live list small: `listLive` returns at most five, so a test that leaves them on can hide the next one. */
const retire = (id) => call(ctx.H, 'POST', `/platform-admin/manage/announcements/${id}/active`, { active: false, reason: 'انتهاء الاختبار' });

before(async () => {
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.announcement.deleteMany({ where: { bodyAr: { startsWith: tag } } });
  child?.kill();
  await prisma.$disconnect();
});

test('the public read needs no session, and is cacheable for half a minute', async () => {
  const res = await fetch(`${API}/announcements?audience=web`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /public, max-age=30/);
  assert.ok(Array.isArray(await res.json()));
  // An audience the client made up reads as the website instead of failing.
  assert.equal((await fetch(`${API}/announcements?audience=toaster`)).status, 200);
});

test('writing needs the owner session', async () => {
  assert.equal((await call(J, 'POST', '/platform-admin/manage/announcements', { bodyAr: 'اختبار' })).status, 401);
  assert.equal((await fetch(`${API}/platform-admin/manage/announcements`)).status, 401);
  assert.equal((await call(J, 'DELETE', `/platform-admin/manage/announcements/${randomUUID()}`, { reason: 'حذف', confirmName: 'x' })).status, 401);
});

test('what he writes is validated before it is stored', async () => {
  assert.equal((await create({ bodyAr: ' ' })).status, 400, 'an empty announcement is not an announcement');
  assert.equal((await create({ bodyAr: `${tag} زر ناقص`, buttonLabel: 'اضغط' })).status, 400, 'half a button is refused');
  assert.equal((await create({ bodyAr: `${tag} رابط خطر`, buttonLabel: 'اضغط', buttonUrl: 'javascript:alert(1)' })).status, 400, 'only http(s) links');
  assert.equal((await create({ bodyAr: `${tag} تواريخ`, startsAt: '2026-12-20T10:00:00.000Z', endsAt: '2026-12-19T10:00:00.000Z' })).status, 400);
  assert.equal((await create({ bodyAr: `${tag} ستايل`, style: 'BANNER' })).status, 400);
  assert.equal(await prisma.announcement.count({ where: { bodyAr: { startsWith: tag } } }), 0, 'nothing bad was stored');
});

test('a web announcement reaches the site and not the app', async () => {
  const made = await create({ bodyAr: `${tag} الويب بس`, audience: 'WEB', style: 'BAR', buttonLabel: 'اعرف أكتر', buttonUrl: 'https://example.com/news' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const web = await live('web');
  const row = web.find((a) => a.id === made.body.id);
  assert.ok(row, 'the site sees it');
  assert.deepEqual(row, {
    id: made.body.id, text: `${tag} الويب بس`, style: 'BAR', trigger: 'PAGE_LOAD', dismissible: true,
    button: { label: 'اعرف أكتر', url: 'https://example.com/news' },
  });
  assert.equal((await live('app')).some((a) => a.id === made.body.id), false, 'the app does not');
  await retire(made.body.id);
});

test('both audiences and the app audience each get what is meant for them', async () => {
  const both = await create({ bodyAr: `${tag} للاتنين`, audience: 'BOTH', style: 'MODAL', dismissible: false });
  const appOnly = await create({ bodyAr: `${tag} التطبيق بس`, audience: 'APP', trigger: 'AFTER_BOOKING' });
  assert.equal(both.status, 201); assert.equal(appOnly.status, 201);
  const web = await live('web'); const app = await live('app');
  assert.ok(web.some((a) => a.id === both.body.id));
  assert.ok(app.some((a) => a.id === both.body.id));
  assert.equal(web.some((a) => a.id === appOnly.body.id), false);
  const inApp = app.find((a) => a.id === appOnly.body.id);
  assert.equal(inApp.trigger, 'AFTER_BOOKING');
  assert.equal((await live('web')).find((a) => a.id === both.body.id).dismissible, false);
  await retire(both.body.id); await retire(appOnly.body.id);
});

test('a date window decides when it is live, and switching it off hides it everywhere', async () => {
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const past = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const scheduled = await create({ bodyAr: `${tag} من بكرة`, startsAt: future });
  const expired = await create({ bodyAr: `${tag} خلص`, endsAt: past });
  const now = await create({ bodyAr: `${tag} دلوقتي`, startsAt: past, endsAt: future });
  for (const made of [scheduled, expired, now]) assert.equal(made.status, 201, JSON.stringify(made.body));
  const web = await live('web');
  assert.equal(web.some((a) => a.id === scheduled.body.id), false, 'not yet');
  assert.equal(web.some((a) => a.id === expired.body.id), false, 'too late');
  assert.ok(web.some((a) => a.id === now.body.id), 'inside its window');

  const off = await call(ctx.H, 'POST', `/platform-admin/manage/announcements/${now.body.id}/active`, { active: false, reason: 'إيقاف مؤقت للاختبار' });
  assert.ok(off.ok);
  assert.equal((await live('web')).some((a) => a.id === now.body.id), false, 'off means off');
  assert.ok((await live('app')).every((a) => a.id !== now.body.id));
  const on = await call(ctx.H, 'POST', `/platform-admin/manage/announcements/${now.body.id}/active`, { active: true, reason: 'رجّعه للاختبار' });
  assert.ok(on.ok);
  assert.ok((await live('web')).some((a) => a.id === now.body.id), 'and on means on again');
  for (const made of [scheduled, expired, now]) await retire(made.body.id);
});

test('he can edit the words, the button and the window', async () => {
  const made = await create({ bodyAr: `${tag} نسخة أولى`, buttonLabel: 'قديم', buttonUrl: 'https://example.com/old' });
  const id = made.body.id;
  const up = await call(ctx.H, 'PATCH', `/platform-admin/manage/announcements/${id}`, { bodyAr: `${tag} النسخة التانية`, buttonLabel: 'جديد', buttonUrl: 'https://example.com/new', style: 'MODAL' });
  assert.ok(up.ok, 'update ' + up.status);
  const row = (await live('web')).find((a) => a.id === id);
  assert.equal(row.text, `${tag} النسخة التانية`);
  assert.deepEqual(row.button, { label: 'جديد', url: 'https://example.com/new' });
  assert.equal(row.style, 'MODAL');

  // An empty string clears the button, which the panel does when he removes it.
  const cleared = await call(ctx.H, 'PATCH', `/platform-admin/manage/announcements/${id}`, { buttonLabel: '', buttonUrl: '' });
  assert.ok(cleared.ok);
  assert.equal((await live('web')).find((a) => a.id === id).button, null);
  assert.equal((await call(ctx.H, 'PATCH', `/platform-admin/manage/announcements/${randomUUID()}`, { bodyAr: 'نص سليم' })).status, 404, 'an id that does not exist is not found');
  await retire(id);
});

test('deleting needs the reason and the exact words typed back', async () => {
  const made = await create({ bodyAr: `${tag} هيتحذف` });
  const id = made.body.id;
  assert.equal((await call(ctx.H, 'DELETE', `/platform-admin/manage/announcements/${id}`, { reason: 'حذف إعلان بالغلط', confirmName: 'كلام غلط' })).status, 400);
  assert.equal(await prisma.announcement.count({ where: { id } }), 1, 'still there after a refused delete');
  const gone = await call(ctx.H, 'DELETE', `/platform-admin/manage/announcements/${id}`, { reason: 'حذف إعلان مكرر', confirmName: `${tag} هيتحذف` });
  assert.ok(gone.ok, 'delete ' + gone.status);
  assert.equal(await prisma.announcement.count({ where: { id } }), 0);
  // The words survive in the audit log, so he can write the same announcement again exactly as it was.
  const audit = await prisma.auditLog.findFirst({ where: { entityType: 'Announcement', entityId: id, action: 'ANNOUNCEMENT_DELETED' } });
  assert.ok(audit);
  assert.equal(audit.metadata.bodyAr, `${tag} هيتحذف`);
});

test('the panel counts what visitors did with each announcement, and nothing about who they are', async () => {
  const made = await create({ bodyAr: `${tag} بإحصاء` });
  const id = made.body.id;
  const send = (type) => call(J, 'POST', '/analytics/track', { type, detail: id, source: 'WEBSITE' });
  for (const type of ['ANNOUNCEMENT_VIEW', 'ANNOUNCEMENT_VIEW', 'ANNOUNCEMENT_VIEW', 'ANNOUNCEMENT_DISMISS', 'ANNOUNCEMENT_CLICK']) await send(type);
  const list = await (await call(ctx.H, 'GET', '/platform-admin/manage/announcements')).json();
  const row = list.find((a) => a.id === id);
  assert.deepEqual(row.counts, { seen: 3, dismissed: 1, clicked: 1 });
  assert.equal(row.countedDays, 30);
  // The counter carries no identity: only a type and the announcement id are stored.
  const event = await prisma.analyticsEvent.findFirst({ where: { type: 'ANNOUNCEMENT_VIEW', detail: id } });
  assert.equal(event.detail, id);
  assert.equal(event.organizationId, null);
  assert.equal(event.contactKind, null);
  // A free-text detail is refused, so the counter can never become a place to write something about a person.
  assert.equal((await call(J, 'POST', '/analytics/track', { type: 'ANNOUNCEMENT_VIEW', detail: 'اسم المريض أحمد' })).status, 400);
  await retire(id);
});

test('every change he makes is in the audit log', async () => {
  const made = await create({ bodyAr: `${tag} مسجّل` });
  const id = made.body.id;
  await call(ctx.H, 'PATCH', `/platform-admin/manage/announcements/${id}`, { bodyAr: `${tag} مسجّل ومعدّل` });
  await retire(id);
  const actions = (await prisma.auditLog.findMany({ where: { entityType: 'Announcement', entityId: id }, orderBy: { createdAt: 'asc' } })).map((r) => r.action);
  assert.deepEqual(actions, ['ANNOUNCEMENT_CREATED', 'ANNOUNCEMENT_UPDATED', 'ANNOUNCEMENT_DEACTIVATED']);
  assert.ok((await prisma.auditLog.findFirst({ where: { entityType: 'Announcement', entityId: id, action: 'ANNOUNCEMENT_CREATED' } })).metadata.platformAdminId);
});
