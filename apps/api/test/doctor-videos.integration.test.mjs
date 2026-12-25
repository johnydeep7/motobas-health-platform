// «فيديوهات الأطباء»: a doctor's short video, the switch that keeps it dark, who may change it, and what the public
// page and the search card say about it. Needs PostgreSQL + `npm run build:api`.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { startApi } from './helpers/server.mjs';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const ADMIN_PW = 'Correct-Horse-9';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};
const J = { 'content-type': 'application/json' };
const tag = () => randomUUID().slice(0, 8);

const call = (session, method, path, body) =>
  fetch(API + path, {
    method,
    headers: { ...J, cookie: session.cookie, origin: ORIGIN, 'x-csrf-token': session.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const adminCall = (method, path, body) =>
  fetch(API + path, { method, headers: ctx.adminHeaders, body: body ? JSON.stringify(body) : undefined });

async function makeDoctor(name, extra = {}) {
  const user = await prisma.user.create({
    data: { email: `dv-${tag()}@t.test`, displayName: name, passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  const doctor = await prisma.doctorProfile.create({
    data: { userId: user.id, fullName: name, verification: 'VERIFIED', publicProfileEnabled: true, ...extra },
  });
  const session = await login(API, user.email);
  return { user, doctor, session };
}

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(API + '/health');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  ctx.hash = await argon2.hash(PW);
  ctx.doctor = await makeDoctor(`سارة ${tag()}`);
  ctx.other = await makeDoctor(`منى ${tag()}`);
  const admin = await prisma.platformAdmin.create({
    data: { email: `dv-admin-${tag()}@s.test`, displayName: 'مدير', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const loginResponse = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: ADMIN_PW }),
  });
  assert.ok(loginResponse.ok, 'admin login ' + loginResponse.status);
  ctx.adminHeaders = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await loginResponse.json()).accessToken };
  ctx.adminId = admin.id;
});

after(async () => {
  await restoreSwitches(prisma, ['DOCTOR_VIDEOS'])();
  await prisma.$disconnect();
});

const setSwitch = (isEnabled) =>
  prisma.featureSwitch.upsert({
    where: { key: 'DOCTOR_VIDEOS' },
    create: { key: 'DOCTOR_VIDEOS', labelAr: 'فيديوهات الأطباء', descriptionAr: 'اختبار', isEnabled },
    update: { isEnabled },
  });

test('the switch is what makes a saved video public: off, the page is exactly what it was', async () => {
  await setSwitch(false);
  const added = await call(ctx.doctor.session, 'POST', '/me/doctor/videos', { url: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(added.status, 201, await added.text());
  const before = await (await fetch(API + `/directory/doctors/${ctx.doctor.doctor.id}`)).json();
  assert.deepEqual(before.videos, []);

  await setSwitch(true);
  const open = await (await fetch(API + `/directory/doctors/${ctx.doctor.doctor.id}`)).json();
  assert.equal(open.videos.length, 1);
  assert.equal(open.videos[0].videoId, 'dQw4w9WgXcQ');
  assert.match(open.videos[0].posterUrl, /^https:\/\/i\.ytimg\.com\/vi\/dQw4w9WgXcQ\//);
  assert.equal(open.hasVideo, true);

  const search = await (await fetch(API + `/directory/doctors?q=${encodeURIComponent(ctx.doctor.doctor.fullName)}`)).json();
  const hit = search.items.find((item) => item.id === ctx.doctor.doctor.id);
  assert.equal(hit?.hasVideo, true);
  // Nothing about who added it, or when, is in a public answer.
  assert.equal(JSON.stringify(open.videos).includes('platformAdminId'), false);
});

test('a hidden video stays off the page but stays in the doctor’s own list', async () => {
  await setSwitch(true);
  const list = await (await call(ctx.doctor.session, 'GET', '/me/doctor/videos')).json();
  const video = list.items[0];
  const hidden = await call(ctx.doctor.session, 'PATCH', `/me/doctor/videos/${video.id}`, { isVisible: false });
  assert.equal(hidden.status, 200);
  const open = await (await fetch(API + `/directory/doctors/${ctx.doctor.doctor.id}`)).json();
  assert.deepEqual(open.videos, []);
  const search = await (await fetch(API + `/directory/doctors?q=${encodeURIComponent(ctx.doctor.doctor.fullName)}`)).json();
  assert.equal(search.items.find((item) => item.id === ctx.doctor.doctor.id)?.hasVideo, false);
  const own = await (await call(ctx.doctor.session, 'GET', '/me/doctor/videos')).json();
  assert.equal(own.items.length, 1);
  assert.equal(own.items[0].isVisible, false);
  await call(ctx.doctor.session, 'PATCH', `/me/doctor/videos/${video.id}`, { isVisible: true });
});

test('a link that is not a YouTube video is refused, and so is the same video twice', async () => {
  const notYouTube = await call(ctx.doctor.session, 'POST', '/me/doctor/videos', { url: 'https://vimeo.com/123456789' });
  assert.equal(notYouTube.status, 400);
  assert.match((await notYouTube.json()).message, /يوتيوب/);
  const nonsense = await call(ctx.doctor.session, 'POST', '/me/doctor/videos', { url: 'hello' });
  assert.equal(nonsense.status, 400);
  const duplicate = await call(ctx.doctor.session, 'POST', '/me/doctor/videos', {
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s',
  });
  assert.equal(duplicate.status, 400);
});

test('a doctor reaches his own videos only', async () => {
  const own = await (await call(ctx.doctor.session, 'GET', '/me/doctor/videos')).json();
  const video = own.items[0];
  // The other doctor's session cannot see it in his list and cannot touch it by id.
  const otherList = await (await call(ctx.other.session, 'GET', '/me/doctor/videos')).json();
  assert.deepEqual(otherList.items, []);
  const patch = await call(ctx.other.session, 'PATCH', `/me/doctor/videos/${video.id}`, { titleAr: 'من حد تاني' });
  assert.equal(patch.status, 404);
  const remove = await call(ctx.other.session, 'DELETE', `/me/doctor/videos/${video.id}`);
  assert.equal(remove.status, 404);
  // And the row is untouched.
  const still = await (await call(ctx.doctor.session, 'GET', '/me/doctor/videos')).json();
  assert.equal(still.items[0].id, video.id);
});

test('the admin adds, edits, reorders, hides and deletes for any doctor, and every change is in the audit log', async () => {
  const path = `/platform-admin/manage/doctors/${ctx.doctor.doctor.id}/videos`;
  const firstResponse = await adminCall('POST', path, { url: 'https://www.youtube.com/shorts/aaaaaaaaaaa', titleAr: 'كلمة عن العيادة' });
  const firstBody = await firstResponse.json();
  assert.equal(firstResponse.status, 201, JSON.stringify(firstBody));
  const secondResponse = await adminCall('POST', path, { url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' });
  const secondBody = await secondResponse.json();
  assert.equal(secondResponse.status, 201, JSON.stringify(secondBody));
  const one = firstBody.item;
  const two = secondBody.item;

  const list = await (await adminCall('GET', path)).json();
  assert.equal(list.enabled, true);
  assert.ok(list.items.some((item) => item.id === one.id && item.titleAr === 'كلمة عن العيادة'));

  // The order is the whole list at once, so it names every video this doctor has, with the two new ones first.
  const rest = list.items.filter((item) => item.id !== one.id && item.id !== two.id).map((item) => item.id);
  const reordered = await adminCall('PUT', `${path}/order`, { ids: [two.id, one.id, ...rest] });
  assert.equal(reordered.status, 200);
  const afterMove = await (await adminCall('GET', path)).json();
  assert.deepEqual(
    afterMove.items.slice(0, 2).map((item) => item.id),
    [two.id, one.id],
  );

  const edited = await adminCall('PATCH', `${path}/${one.id}`, { titleAr: 'عنوان جديد', isVisible: false });
  assert.equal(edited.status, 200);
  const afterEdit = await (await adminCall('GET', path)).json();
  const editedRow = afterEdit.items.find((item) => item.id === one.id);
  assert.equal(editedRow.titleAr, 'عنوان جديد');
  assert.equal(editedRow.isVisible, false);

  const removed = await adminCall('DELETE', `${path}/${two.id}`);
  assert.equal(removed.status, 200);
  const afterDelete = await (await adminCall('GET', path)).json();
  assert.equal(
    afterDelete.items.some((item) => item.id === two.id),
    false,
  );

  const log = await (await adminCall('GET', '/platform-admin/audit-log?type=DoctorVideo&limit=50')).json();
  const actions = log.entries.map((row) => row.action);
  for (const action of ['DOCTOR_VIDEO_ADDED', 'DOCTOR_VIDEO_UPDATED', 'DOCTOR_VIDEO_REORDERED', 'DOCTOR_VIDEO_REMOVED'])
    assert.ok(actions.includes(action), action + ' in ' + actions.join(','));
});

test('a doctor’s own change is in the audit log with his account, not the admin’s', async () => {
  const rows = await prisma.auditLog.findMany({
    where: { entityType: 'DoctorVideo', actorUserId: ctx.doctor.user.id },
    orderBy: { createdAt: 'asc' },
  });
  assert.ok(rows.length >= 1);
  assert.ok(rows.some((row) => row.action === 'DOCTOR_VIDEO_ADDED'));
  assert.equal(rows[0].actorType, 'USER');
});

test('a list that lost a row cannot silently drop a video off the page', async () => {
  const path = `/platform-admin/manage/doctors/${ctx.doctor.doctor.id}/videos`;
  const added = await adminCall('POST', path, { url: 'https://www.youtube.com/watch?v=ccccccccccc' });
  assert.equal(added.status, 201);
  const list = await (await adminCall('GET', path)).json();
  const partial = await adminCall('PUT', `${path}/order`, { ids: [list.items[0].id] });
  assert.equal(partial.status, 400);
  const foreign = await adminCall('PUT', `${path}/order`, { ids: [list.items[0].id, list.items[1].id, randomUUID()] });
  assert.equal(foreign.status, 400);
});
