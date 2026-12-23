// The managed blocks above the categories: «الأفضل» and what customers said — what the page and the app read, and what
// the panel is allowed to do to them.
// Run: DATABASE_URL=... node --test apps/api/test/home-blocks.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `hb${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
let API = '';

const call = (method, path, body, H = ctx.H) =>
  fetch(API + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const publicBlocks = async () => await (await fetch(`${API}/public/home/blocks`)).json();

before(async () => {
  ({ api: API } = await startApi());
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.homeHighlight.deleteMany({ where: { titleAr: { contains: tag } } });
  await prisma.homeTestimonial.deleteMany({ where: { nameAr: { contains: tag } } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('the panel writes an «الأفضل» line, and the page and the app read it back', async () => {
  const created = await call('POST', '/platform-admin/manage/home-blocks/highlights', {
    titleAr: `أفضل عيادة ${tag}`,
    bodyAr: 'كشف سريع ودور معروف',
    linkUrl: '/directory',
    paidLabelAr: 'مميز',
  });
  assert.equal(created.status, 201, await created.clone().text());
  const row = await created.json();
  assert.equal(row.titleAr, `أفضل عيادة ${tag}`);

  const blocks = await publicBlocks();
  const mine = blocks.highlights.find((h) => h.id === row.id);
  assert.ok(mine, 'the entry the owner just wrote is on the public answer');
  assert.equal(mine.paidLabelAr, 'مميز', 'a paid entry carries its label to the page');
  assert.equal(mine.linkUrl, '/directory');
});

test('a hidden entry stays in the panel and leaves every patient surface', async () => {
  const created = await (await call('POST', '/platform-admin/manage/home-blocks/highlights', { titleAr: `مخفي ${tag}` })).json();
  const hidden = await call('PATCH', `/platform-admin/manage/home-blocks/highlights/${created.id}`, {
    titleAr: `مخفي ${tag}`,
    isActive: false,
  });
  assert.ok(hidden.ok, 'hide ' + hidden.status);
  assert.equal(
    (await publicBlocks()).highlights.some((h) => h.id === created.id),
    false,
    'a hidden entry is not shown',
  );
  const panel = await (await call('GET', '/platform-admin/manage/home-blocks')).json();
  assert.ok(
    panel.highlights.some((h) => h.id === created.id),
    'the panel still holds it, so he can bring it back',
  );
});

test('the order he drags the list into is the order the page draws', async () => {
  const first = await (await call('POST', '/platform-admin/manage/home-blocks/highlights', { titleAr: `أول ${tag}` })).json();
  const second = await (await call('POST', '/platform-admin/manage/home-blocks/highlights', { titleAr: `تاني ${tag}` })).json();
  const reordered = await call('POST', '/platform-admin/manage/home-blocks/reorder', { list: 'highlights', ids: [second.id, first.id] });
  assert.ok(reordered.ok, 'reorder ' + reordered.status);

  // Other rows in the shared database do not disturb the two he just moved: what matters is their order relative to
  // each other, which is what the panel sends and what the page draws.
  const ids = (await publicBlocks()).highlights.map((h) => h.id);
  assert.ok(ids.indexOf(second.id) >= 0 && ids.indexOf(first.id) >= 0, 'both are on the page');
  assert.ok(ids.indexOf(second.id) < ids.indexOf(first.id), 'the page follows his order');
});

test('a comment is only on the page because he wrote it there', async () => {
  const created = await call('POST', '/platform-admin/manage/home-blocks/testimonials', {
    nameAr: `أم ${tag}`,
    quoteAr: 'دخلت في ميعادي والانتظار كان قصير.',
    sourceAr: 'عيادة النور',
    rating: 5,
  });
  assert.equal(created.status, 201, await created.clone().text());
  const row = await created.json();
  const blocks = await publicBlocks();
  const mine = blocks.testimonials.find((t) => t.id === row.id);
  assert.ok(mine);
  assert.equal(mine.rating, 5);
  assert.equal(mine.quoteAr, 'دخلت في ميعادي والانتظار كان قصير.');
});

test('a title can never carry a script as its link', async () => {
  const bad = await call('POST', '/platform-admin/manage/home-blocks/highlights', {
    titleAr: `خبيث ${tag}`,
    linkUrl: 'javascript:alert(1)',
  });
  assert.equal(bad.status, 400, 'a javascript link is refused on the way in');
  const badImage = await call('POST', '/platform-admin/manage/home-blocks/highlights', {
    titleAr: `خبيث ٢ ${tag}`,
    imageUrl: 'data:text/html,<script>',
  });
  assert.equal(badImage.status, 400);
});

test('deleting needs the exact words he is deleting', async () => {
  const created = await (await call('POST', '/platform-admin/manage/home-blocks/highlights', { titleAr: `للحذف ${tag}` })).json();
  const wrong = await call('DELETE', `/platform-admin/manage/home-blocks/highlights/${created.id}`, {
    reason: 'مسح تجربة',
    confirmName: 'اسم تاني',
  });
  assert.equal(wrong.status, 400);
  const right = await call('DELETE', `/platform-admin/manage/home-blocks/highlights/${created.id}`, {
    reason: 'مسح تجربة',
    confirmName: `للحذف ${tag}`,
  });
  assert.ok(right.ok, 'delete ' + right.status);
  assert.equal(
    (await publicBlocks()).highlights.some((h) => h.id === created.id),
    false,
  );
});

test('the public answer carries nothing about who is reading it, and no panel-only fields', async () => {
  const res = await fetch(`${API}/public/home/blocks`);
  assert.ok(res.ok);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const blocks = await res.json();
  for (const row of blocks.highlights) {
    assert.equal('isActive' in row, false, 'a hidden/visible switch is not a public field');
    assert.equal('sortOrder' in row, false);
  }
});
