// «ملفك عند ميعاد»: the door to a patient's file, against a real database and a running API.
//
// What this suite proves, and why each one matters:
//   - the switch closes everything, so nothing can be reached while the owner keeps it off;
//   - a number nobody has confirmed opens nothing, and every path answers the same way, so the page cannot be used to
//     learn which numbers have a file;
//   - a code from the clinic is the only thing that opens a number for the first time, it comes off the booking and not
//     off a typed number, it expires, and it is worth five wrong guesses and no more;
//   - once opened, the device that opened it does not ask again, and signing it out makes it ask again;
//   - Google and email are linked from inside the file and never from the door: a Google account that is not linked
//     opens nothing;
//   - booking without an account is untouched.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';
import { consentFor } from './helpers/consent.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `pe${randomUUID().slice(0, 8)}`;
const ctx = {};
const J = { 'content-type': 'application/json' };
const ORIGIN = 'http://localhost:3000';

const call = (method, path, body, headers = {}) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...headers },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

/** Only the device cookie: a phone whose session has gone but whose device is still remembered. */
const deviceOnly = (cookies) =>
  cookies
    .split('; ')
    .filter((c) => c.startsWith('motobas_patient_device='))
    .join('; ');

const cookiesFrom = (res) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

before(async () => {
  ({ api: API } = await startApi({
    env: { DISABLE_AUTOMATION_JOBS: 'true', GOOGLE_CLIENT_ID: '', BREVO_SMTP_USER: '', BREVO_SMTP_PASS: '' },
  }));
  const hash = await argon2.hash(TEST_PASSWORD);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_2', planStageKey: 'SUPPORT' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع ١', phone: '+201000000777' },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  const reception = await prisma.user.create({
    data: { email: `rec-${tag}@s.test`, displayName: 'استقبال', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: reception.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const staff = await login(API, reception.email);
  assert.ok(staff.csrf, 'the desk signed in');
  Object.assign(ctx, { org, branch, svc, reception, staff });
});

after(async () => {
  const orgId = ctx.org.id;
  const accounts = await prisma.patientAccount.findMany({ where: { phone: { startsWith: '+2011' } }, select: { id: true, userId: true } });
  await prisma.patientCode.deleteMany({ where: { accountId: { in: accounts.map((a) => a.id) } } });
  await prisma.patientDevice.deleteMany({ where: { accountId: { in: accounts.map((a) => a.id) } } });
  await prisma.patientIdentity.deleteMany({ where: { accountId: { in: accounts.map((a) => a.id) } } });
  await prisma.patientAccount.deleteMany({ where: { id: { in: accounts.map((a) => a.id) } } });
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.svc.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: orgId } });
  await prisma.branch.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.user.deleteMany({ where: { email: `rec-${tag}@s.test` } });
  await prisma.featureSwitch.deleteMany({ where: { key: 'PATIENT_ACCOUNT' } });
  await prisma.$disconnect();
});

/** A patient with a booking at this clinic today, and the phone the booking was made with. */
async function patientWithBooking() {
  const phone = '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const t = new Date(Date.now() + 3 * 3_600_000);
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.svc.id,
      slotKey: randomUUID(),
      startsAt: t,
      endsAt: new Date(t.getTime() + 1_800_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
  const res = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.svc.id,
      mode: 'DIRECT',
      patientName: 'منى حسن',
      patientPhone: phone,
      slotId: slot.id,
      ...(await consentFor(API)),
    }),
  });
  const body = await res.json();
  assert.equal(res.status, 201, `booking: ${res.status} ${JSON.stringify(body)}`);
  const row = await prisma.booking.findUnique({ where: { publicReference: body.publicReference } });
  return { phone, bookingId: row.id };
}

/** The desk asks for the code for the booking in front of it. */
async function issueCode(bookingId) {
  const res = await call(
    'POST',
    `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/patient-code`,
    { bookingId },
    { cookie: ctx.staff.cookie, origin: ORIGIN, 'x-csrf-token': ctx.staff.csrf },
  );
  const body = await res.json();
  assert.equal(res.status, 201, `issue: ${res.status} ${JSON.stringify(body)}`);
  return body;
}

test('with the switch off the door does not exist', async () => {
  await prisma.featureSwitch.upsert({
    where: { key: 'PATIENT_ACCOUNT' },
    create: { key: 'PATIENT_ACCOUNT', labelAr: 'ملف المريض', descriptionAr: 'ملف المريض', isEnabled: false },
    update: { isEnabled: false },
  });
  const status = await (await call('GET', '/patient/status')).json();
  assert.equal(status.enabled, false);
  assert.equal((await call('POST', '/patient/entry', { phone: '01004419520' })).status, 404);
});

test('a number nobody confirmed opens nothing, and the answer is the same for everybody', async () => {
  await prisma.featureSwitch.update({ where: { key: 'PATIENT_ACCOUNT' }, data: { isEnabled: true } });
  const unknown = await (await call('POST', '/patient/entry', { phone: '01004419520' })).json();
  assert.equal(unknown.opened, false);
  assert.deepEqual(unknown.methods, ['GOOGLE', 'EMAIL', 'CLINIC']);
  assert.ok(unknown.messageAr, 'the screen is given words to say');

  const { phone } = await patientWithBooking();
  const withBooking = await (await call('POST', '/patient/entry', { phone })).json();
  assert.equal(withBooking.opened, false, 'a booking alone does not open a file');
  assert.equal(withBooking.messageAr, unknown.messageAr, 'the same sentence, whoever is asking');
});

test('the clinic code opens the number, and the device that used it does not ask again', async () => {
  const { phone, bookingId } = await patientWithBooking();
  const issued = await issueCode(bookingId);
  assert.match(issued.code, /^\d{6}$/);
  assert.equal(issued.phone, phone, 'the number comes off the booking');
  assert.match(issued.qrPayload, /code=\d{6}/);

  const opened = await call('POST', '/patient/verify/clinic/confirm', { phone, code: issued.code });
  assert.equal(opened.status, 201, JSON.stringify(await opened.clone().json()));
  const cookies = cookiesFrom(opened);
  assert.match(cookies, /motobas_patient_device=/, 'the device is remembered');
  assert.match(cookies, /motobas_session=/, 'and the patient is signed in');

  const account = await prisma.patientAccount.findUnique({ where: { phone } });
  assert.ok(account.verifiedAt, 'the number is confirmed');

  // The same device, with its own cookie, walks straight in on the number alone.
  const again = await (await call('POST', '/patient/entry', { phone }, { cookie: deviceOnly(cookies) })).json();
  assert.equal(again.opened, true, JSON.stringify(again));
  assert.equal(again.via, 'DEVICE');

  // A device with no cookie is asked to prove it again.
  const other = await (await call('POST', '/patient/entry', { phone })).json();
  assert.equal(other.opened, false);
});

test('a code is worth one use, five wrong guesses, and its own expiry', async () => {
  const { phone, bookingId } = await patientWithBooking();
  const issued = await issueCode(bookingId);
  const wrong = await call('POST', '/patient/verify/clinic/confirm', { phone, code: '000000' });
  assert.equal(wrong.status, 401);
  for (let i = 0; i < 4; i++) await call('POST', '/patient/verify/clinic/confirm', { phone, code: '000000' });
  const afterFive = await call('POST', '/patient/verify/clinic/confirm', { phone, code: issued.code });
  assert.equal(afterFive.status, 401, 'five wrong guesses burn the code, even for the right digits');

  const fresh = await issueCode(bookingId);
  await prisma.patientCode.updateMany({ where: { bookingId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await call('POST', '/patient/verify/clinic/confirm', { phone, code: fresh.code })).status, 401, 'an expired code is dead');

  const third = await issueCode(bookingId);
  assert.equal((await call('POST', '/patient/verify/clinic/confirm', { phone, code: third.code })).status, 201);
  assert.equal(
    (await call('POST', '/patient/verify/clinic/confirm', { phone, code: third.code })).status,
    401,
    'the same code does not work twice',
  );
});

test('the clinic code is reception’s, and it names the booking it was issued for', async () => {
  const { bookingId } = await patientWithBooking();
  const anonymous = await call('POST', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/patient-code`, { bookingId });
  assert.ok([401, 403].includes(anonymous.status), `anonymous: ${anonymous.status}`);

  const otherOrg = randomUUID();
  const wrongBranch = await call(
    'POST',
    `/organizations/${otherOrg}/branches/${ctx.branch.id}/patient-code`,
    { bookingId },
    { cookie: ctx.staff.cookie, origin: ORIGIN, 'x-csrf-token': ctx.staff.csrf },
  );
  assert.ok([403, 404].includes(wrongBranch.status), `another facility: ${wrongBranch.status}`);
});

test('a device that is signed out asks again', async () => {
  const { phone, bookingId } = await patientWithBooking();
  const issued = await issueCode(bookingId);
  const opened = await call('POST', '/patient/verify/clinic/confirm', { phone, code: issued.code });
  // A browser does what the page does: the answer hands it the CSRF token, and every write after that sends it back.
  const { csrfToken } = await opened.clone().json();
  const cookies = cookiesFrom(opened);
  const session = await (await call('GET', '/patient/devices', undefined, { cookie: cookies })).json();
  assert.equal(session.count, 1);
  assert.equal(session.devices[0].current, true);
  assert.ok(session.devices[0].labelAr, 'the device has a name the patient can recognise');

  const deviceId = session.devices[0].id;
  const revoked = await call('DELETE', `/patient/devices/${deviceId}`, undefined, {
    cookie: cookies,
    origin: ORIGIN,
    'x-csrf-token': csrfToken,
  });
  assert.equal(revoked.status, 200, JSON.stringify(await revoked.clone().json()));
  const after = await (await call('POST', '/patient/entry', { phone }, { cookie: deviceOnly(cookies) })).json();
  assert.equal(after.opened, false, 'a signed-out device is a new device');
});

test('Google and email open nothing until they are linked from inside the file', async () => {
  const { phone, bookingId } = await patientWithBooking();
  // Not linked, not openable — and the answer is the neutral one, not «مفيش حساب».
  const google = await (await call('POST', '/patient/verify/google', { phone, credential: 'not-a-real-token' })).json();
  assert.equal(google.opened, false);
  assert.equal(google.methods.length, 3);

  // The email path answers the same whether or not the number has a file: nothing is sent to a number with no linked
  // address, and the caller is not told which case it hit.
  const unknownEmail = await (await call('POST', '/patient/verify/email/start', { phone: '01004419520' })).json();
  const knownEmail = await (await call('POST', '/patient/verify/email/start', { phone })).json();
  assert.equal(unknownEmail.sent, true);
  assert.equal(knownEmail.sent, true);
  assert.equal(unknownEmail.messageAr, knownEmail.messageAr);

  // Linking needs an open number, so a stranger cannot attach their own address to somebody's file.
  const issued = await issueCode(bookingId);
  const opened = await call('POST', '/patient/verify/clinic/confirm', { phone, code: issued.code });
  const { csrfToken } = await opened.clone().json();
  const cookies = cookiesFrom(opened);
  const badGoogle = await call(
    'POST',
    '/patient/identities/google',
    { credential: 'nope' },
    {
      cookie: cookies,
      origin: ORIGIN,
      'x-csrf-token': csrfToken,
    },
  );
  assert.ok([400, 401].includes(badGoogle.status), `bad google: ${badGoogle.status}`);
});

test("the file's own doors: devices, links and the refusals around them", async () => {
  await prisma.featureSwitch.update({ where: { key: 'PATIENT_ACCOUNT' }, data: { isEnabled: true } });
  // Nobody signed in: the list of devices and the links are not public.
  assert.equal((await call('GET', '/patient/devices')).status, 401);
  assert.equal((await call('GET', '/patient/identities')).status, 401);

  const { phone, bookingId } = await patientWithBooking();
  const issued = await issueCode(bookingId);
  const opened = await call('POST', '/patient/verify/clinic/confirm', { phone, code: issued.code });
  const { csrfToken } = await opened.clone().json();
  const cookies = cookiesFrom(opened);
  const write = { cookie: cookies, origin: ORIGIN, 'x-csrf-token': csrfToken };

  // Nothing linked yet, and a device that is not ours cannot be signed out.
  const links = await (await call('GET', '/patient/identities', undefined, { cookie: cookies })).json();
  assert.equal(links.count, 0);
  const stranger = await call('DELETE', `/patient/devices/${randomUUID()}`, undefined, write);
  assert.equal(stranger.status, 404, 'a device that is not in the list is not found');

  // An email can only be linked with a code, and the code is asked for from inside the file.
  const off = await call('POST', '/patient/identities/email/start', { email: `p-${tag}@s.test` }, write);
  assert.equal(off.status, 400, 'no mailer, no code, and the page is told plainly');

  // The row the mailer would have written: the same hash, the same window.
  const email = `p-${tag}@s.test`;
  const code = '654321';
  const account = await prisma.patientAccount.findUnique({ where: { phone } });
  await prisma.patientCode.create({
    data: {
      kind: 'EMAIL',
      phone,
      accountId: account.id,
      email,
      codeHash: createHash('sha256').update(code).digest('hex'),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  const wrong = await call('POST', '/patient/identities/email/confirm', { email, code: '000000' }, write);
  assert.equal(wrong.status, 401);
  const linked = await call('POST', '/patient/identities/email/confirm', { email, code }, write);
  assert.equal(linked.status, 201, JSON.stringify(await linked.clone().json()));
  const after = await (await call('GET', '/patient/identities', undefined, { cookie: cookies })).json();
  assert.equal(after.count, 1);
  assert.equal(after.identities[0].email, email);

  // A Google account that is not real links nothing; and an unlinked id is not found.
  const badGoogle = await call('POST', '/patient/identities/google', { credential: 'not-a-token' }, write);
  assert.equal(badGoogle.status, 400);
  const gone = await call('DELETE', `/patient/identities/${randomUUID()}`, undefined, write);
  assert.equal(gone.status, 404);
  const unlinked = await call('DELETE', `/patient/identities/${after.identities[0].id}`, undefined, write);
  assert.equal(unlinked.status, 200, JSON.stringify(await unlinked.clone().json()));
  assert.equal((await (await call('GET', '/patient/identities', undefined, { cookie: cookies })).json()).count, 0);
});

test('a cancelled booking has no code, and a number with no booking is never told which', async () => {
  await prisma.featureSwitch.update({ where: { key: 'PATIENT_ACCOUNT' }, data: { isEnabled: true } });
  const { bookingId } = await patientWithBooking();
  await prisma.booking.update({ where: { id: bookingId }, data: { status: 'CANCELLED' } });
  const refused = await call(
    'POST',
    `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/patient-code`,
    { bookingId },
    { cookie: ctx.staff.cookie, origin: ORIGIN, 'x-csrf-token': ctx.staff.csrf },
  );
  assert.equal(refused.status, 400, 'a cancelled booking gets no code');

  // A number that is not a number never opens a file, and never says anything about who does have one.
  const junk = await call('POST', '/patient/entry', { phone: 'abc' });
  const junkBody = await junk.json();
  assert.notEqual(junkBody.opened, true, `junk phone: ${junk.status}`);
  assert.ok(!/مفيش حساب|مش موجود/.test(JSON.stringify(junkBody)), 'nothing that tells a stranger which numbers have a file');
});

test('booking without an account still works', async () => {
  const { phone, bookingId } = await patientWithBooking();
  const row = await prisma.booking.findUnique({ where: { id: bookingId } });
  assert.equal(row.status, 'CONFIRMED', 'the booking goes through with no file, no code and no sign-in');
  // What booking has always done: the visit is booked against the number. What it must not do is open a file for it.
  const account = await prisma.patientAccount.findUnique({ where: { phone } });
  assert.equal(account?.verifiedAt ?? null, null, 'booking alone does not confirm the number');
  const devices = await prisma.patientDevice.count({ where: { accountId: account?.id ?? randomUUID() } });
  assert.equal(devices, 0, 'booking leaves no device behind');
  const identities = await prisma.patientIdentity.count({ where: { accountId: account?.id ?? randomUUID() } });
  assert.equal(identities, 0, 'booking links no Google account or address');
});

// The switches this file opened are put back, so the next file in the shard starts where a fresh install does.
after(restoreSwitches(prisma, ['PATIENT_ACCOUNT']));
