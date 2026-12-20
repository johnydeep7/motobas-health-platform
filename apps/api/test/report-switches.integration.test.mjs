// «تقارير المؤسسة»: which blocks a clinic's own screen shows. Who may write, what is refused, and that the public read
// the clinic's screen uses carries only the list of hidden keys.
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
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const tag = `rs${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
const call = (base, H, method, p, body) => fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);

before(async () => {
  ({ api: live } = await startApi({}));
  ctx.admin = await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(live + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.reportSettings.deleteMany({ where: { id: 'reports' } });
  await prisma.auditLog.deleteMany({ where: { entityType: 'ReportSettings' } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a site that never saved a switch shows every report', async () => {
  const res = await call(live, J, 'GET', '/public/report-switches');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  assert.deepEqual(await res.json(), { hidden: [] });
});

test('only an administrator can read the panel copy or change a switch', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/report-switches')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/report-switches', { hidden: ['forecast'] })).status, 401);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: [] }, 'a refused write changed nothing');
});

test('he switches two reports off, the clinic screen stops seeing them, and the change is audited', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['forecast', 'peak'] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).hidden, ['forecast', 'peak']);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: ['forecast', 'peak'] });
  const audit = await prisma.auditLog.findFirst({ where: { action: 'REPORT_SWITCHES_UPDATED', entityType: 'ReportSettings' }, orderBy: { createdAt: 'desc' } });
  assert.ok(audit, 'the change was audited');
  assert.deepEqual(audit.metadata.to, ['forecast', 'peak']);
});

test('the panel lists every report with the words it shows', async () => {
  const panel = await (await adminCall('GET', '/platform-admin/manage/report-switches')).json();
  assert.equal(panel.keys.length, 7);
  assert.deepEqual(panel.hidden, ['forecast', 'peak']);
  assert.ok(panel.keys.every((row) => row.key && row.label));
});

test('a report that does not exist is refused, and duplicates collapse', async () => {
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['nonsense'] })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: 'forecast' })).status, 400);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: ['forecast', 'peak'] }, 'a refused save changed nothing');
  const deduped = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['today', 'today'] });
  assert.equal(deduped.status, 200);
  assert.deepEqual((await deduped.json()).hidden, ['today']);
});

test('clearing the list brings every report back', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: [] });
  assert.equal(res.status, 200);
  assert.deepEqual(await (await res.json()).hidden, []);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: [] });
});
