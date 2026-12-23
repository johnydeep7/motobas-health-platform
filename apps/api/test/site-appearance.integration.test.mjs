// «تحكم الموقع»: the site's colours and logo, written in the panel. Who may read and write, what is refused because it
// cannot be read on screen, and that the public pages get his colours without a deploy.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let live = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `ap${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};

const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);

before(async () => {
  ({ api: live } = await startApi({}));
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
});

after(async () => {
  await prisma.siteAppearanceSettings.deleteMany({ where: { id: 'look' } });
  await prisma.auditLog.deleteMany({ where: { entityType: 'SiteAppearanceSettings' } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a site that never saved a colour reads as the colours it ships with', async () => {
  const res = await call(live, J, 'GET', '/public/site-appearance');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const data = await res.json();
  assert.deepEqual(data, {
    brandColor: '#0F6B66',
    brandDarkColor: '#073B38',
    accentColor: '#F2A93B',
    pageColor: '#FAF7F2',
    bandColor: '#F1E9DE',
    gradientStart: '#073B38',
    gradientEnd: '#0F6B66',
    logoUrl: null,
  });
});

test('only an administrator can read the panel copy or change a colour', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/site-appearance')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/site-appearance', { brandColor: '#123456' })).status, 401);
  assert.equal(
    (await (await call(live, J, 'GET', '/public/site-appearance')).json()).brandColor,
    '#0F6B66',
    'a refused write changed nothing',
  );
});

test('he picks a colour, and the public read carries it at once', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-appearance', { brandColor: '#0A5C57', pageColor: '#FBF8F3' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.brandColor, '#0A5C57');
  assert.equal(data.pageColor, '#FBF8F3');
  const open = await (await call(live, J, 'GET', '/public/site-appearance')).json();
  assert.equal(open.brandColor, '#0A5C57');
  assert.equal(open.bandColor, '#F1E9DE', 'a colour he did not send is left alone');
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SITE_APPEARANCE_UPDATED', entityType: 'SiteAppearanceSettings' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the change was audited');
  assert.equal(audit.metadata.to.brandColor, '#0A5C57');
});

test('a colour that would make the text on it unreadable is refused, with the ratio in the message', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-appearance', { brandColor: '#7FC8C3' });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(JSON.stringify(body), /4\.5|٤\.٥/);
  assert.equal(
    (await (await call(live, J, 'GET', '/public/site-appearance')).json()).brandColor,
    '#0A5C57',
    'the refused colour never reached the site',
  );
});

test('the page and the band are measured against the text that sits on them', async () => {
  assert.equal(
    (await adminCall('PATCH', '/platform-admin/manage/site-appearance', { pageColor: '#1A1A1A' })).status,
    400,
    'ink on a near-black page is unreadable',
  );
  assert.equal(
    (await adminCall('PATCH', '/platform-admin/manage/site-appearance', { bandColor: '#9AA5A8' })).status,
    400,
    'muted notes on a grey band are unreadable',
  );
});

test('a colour written in another case or without the hash is stored one way, and an empty field returns the shipped colour', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/site-appearance', { brandColor: '0b6b64' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).brandColor, '#0B6B64');
  const cleared = await adminCall('PATCH', '/platform-admin/manage/site-appearance', { brandColor: '', pageColor: '' });
  assert.equal(cleared.status, 200);
  const data = await cleared.json();
  assert.equal(data.brandColor, '#0F6B66');
  assert.equal(data.pageColor, '#FAF7F2');
});

test('a logo has to be an https address, and the panel reads it back', async () => {
  assert.equal(
    (await adminCall('PATCH', '/platform-admin/manage/site-appearance', { logoUrl: 'http://insecure.example/x.png' })).status,
    400,
  );
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/site-appearance', { logoUrl: 'not a url' })).status, 400);
  const ok = await adminCall('PATCH', '/platform-admin/manage/site-appearance', {
    logoUrl: 'https://motobas-web.onrender.com/icons/icon-192.png',
  });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).logoUrl, 'https://motobas-web.onrender.com/icons/icon-192.png');
  const panel = await (await adminCall('GET', '/platform-admin/manage/site-appearance')).json();
  assert.equal(panel.contrast.length, 7, 'every colour is measured for the panel');
  assert.ok(panel.contrast.every((row) => typeof row.ratio === 'number'));
});
