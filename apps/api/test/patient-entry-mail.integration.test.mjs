// The two free pieces, end to end: a real SMTP conversation and a real tokeninfo answer.
//
// The rest of the patient suite runs with the mailer and Google switched off, which proves the clinic path and proves
// that a missing key cannot break anything. This file proves the other half: that when the keys are there, the six
// digits actually leave the server over SMTP, that the digits that arrive are the digits that open the file, and that a
// Google ID token is only worth something when Google says it was minted for our client id.
//
// Nothing here talks to Brevo or to Google: an SMTP server and a tokeninfo endpoint are stood up in this process, and
// the API is started pointing at them. Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { startApi } from './helpers/server.mjs';
import { consentFor } from './helpers/consent.mjs';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { restoreSwitches } from './helpers/feature-switches.mjs';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `pm${randomUUID().slice(0, 8)}`;
const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
const J = { 'content-type': 'application/json' };
const ctx = {};
let API = '';
let smtp;
let tokeninfo;

/** A tiny SMTP server: enough of RFC 5321 for nodemailer, and it keeps what was sent. */
function startSmtp() {
  const messages = [];
  const server = createTcpServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 stub ESMTP\r\n');
    let buffer = '';
    let inData = false;
    let data = '';
    socket.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push(data);
            data = '';
            socket.write('250 OK queued\r\n');
          } else {
            data += `${line}\r\n`;
          }
          continue;
        }
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === 'EHLO' || verb === 'HELO') socket.write('250-stub greets you\r\n250 SIZE 10240000\r\n');
        else if (verb === 'MAIL' || verb === 'RCPT' || verb === 'RSET' || verb === 'NOOP') socket.write('250 OK\r\n');
        else if (verb === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (verb === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else socket.write('250 OK\r\n');
      }
    });
    socket.on('error', () => {});
  });
  return { server, messages };
}

/** The six digits a message carries, whether they arrived as text, quoted-printable or base64. */
/**
 * The SMTP conversation finishes after the request returns, and a send can produce more than one message, so a test
 * that reads the newest message straight away can read the previous code and fail with a 401 that is its own race.
 * Wait for the messages this send promised, then take them in the order they arrived.
 */
async function waitForMessages(before, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (smtp.messages.length <= before && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  assert.ok(smtp.messages.length > before, 'the message arrived over SMTP');
  return smtp.messages.slice(before);
}

function codeIn(raw) {
  const decoded = [raw];
  for (const line of raw.split(/\r?\n/)) {
    if (/^[A-Za-z0-9+/=]{40,}$/.test(line.trim())) {
      try {
        decoded.push(Buffer.from(line.trim(), 'base64').toString('utf8'));
      } catch {
        /* not base64 after all */
      }
    }
  }
  const found = decoded.join('\n').match(/(?<!\d)\d{6}(?!\d)/g);
  return found ? found[found.length - 1] : null;
}

/**
 * Every six-digit group a message carries, nearest the end first.
 *
 * The code is the number the patient reads, but a message can carry another six-digit run (a date, part of a
 * reference). Rather than guess which one is the code, the test tries each in turn: the server answers 201 for the
 * right one and refuses the rest, which is exactly what a person typing the wrong number would see.
 */
function codesIn(raw) {
  const decoded = [raw];
  for (const line of raw.split(/\r?\n/)) {
    if (/^[A-Za-z0-9+/=]{40,}$/.test(line.trim())) {
      try {
        decoded.push(Buffer.from(line.trim(), 'base64').toString('utf8'));
      } catch {
        /* not base64 after all */
      }
    }
  }
  const found = decoded.join('\n').match(/(?<!\d)\d{6}(?!\d)/g) ?? [];
  return [...new Set(found.reverse())];
}

const call = (method, path, body, headers = {}) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...headers },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

const cookiesFrom = (res) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

before(async () => {
  smtp = startSmtp();
  await new Promise((resolve) => smtp.server.listen(0, '127.0.0.1', resolve));
  const smtpPort = smtp.server.address().port;

  tokeninfo = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const token = url.searchParams.get('id_token') ?? '';
    res.setHeader('content-type', 'application/json');
    // «other-client» is a real Google token minted for somebody else's page: refused, because the client id is checked.
    const aud = token === 'other-client' ? 'somebody-elses-client.apps.googleusercontent.com' : CLIENT_ID;
    if (token === 'unverified-email') {
      res.end(JSON.stringify({ aud, sub: 'google-sub-2', email: 'nobody@example.test', email_verified: 'false' }));
      return;
    }
    res.end(JSON.stringify({ aud, sub: 'google-sub-1', email: 'Mona@Example.test', email_verified: 'true' }));
  });
  await new Promise((resolve) => tokeninfo.listen(0, '127.0.0.1', resolve));
  const tokeninfoPort = tokeninfo.address().port;

  ({ api: API } = await startApi({
    env: {
      DISABLE_AUTOMATION_JOBS: 'true',
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_TOKENINFO_URL: `http://127.0.0.1:${tokeninfoPort}/tokeninfo`,
      BREVO_SMTP_HOST: '127.0.0.1',
      BREVO_SMTP_PORT: String(smtpPort),
      BREVO_SMTP_USER: 'stub-user',
      BREVO_SMTP_PASS: 'stub-pass',
      MAIL_FROM: 'ميعاد <no-reply@test.invalid>',
    },
  }));

  const hash = await argon2.hash(TEST_PASSWORD);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع ١', phone: '+201000000778' },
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
  await prisma.featureSwitch.upsert({
    where: { key: 'PATIENT_ACCOUNT' },
    create: { key: 'PATIENT_ACCOUNT', labelAr: 'ملف المريض', descriptionAr: 'ملف المريض', isEnabled: true },
    update: { isEnabled: true },
  });
  Object.assign(ctx, { org, branch, svc, reception });
});

after(async () => {
  const orgId = ctx.org?.id;
  const accounts = await prisma.patientAccount.findMany({ where: { phone: { startsWith: '+2012' } }, select: { id: true } });
  const ids = accounts.map((a) => a.id);
  await prisma.patientCode.deleteMany({ where: { accountId: { in: ids } } });
  await prisma.patientDevice.deleteMany({ where: { accountId: { in: ids } } });
  await prisma.patientIdentity.deleteMany({ where: { accountId: { in: ids } } });
  await prisma.patientAccount.deleteMany({ where: { id: { in: ids } } });
  if (orgId) {
    await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
    await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.svc.id } });
    await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
    await prisma.organizationMembership.deleteMany({ where: { organizationId: orgId } });
    await prisma.branch.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { email: `rec-${tag}@s.test` } });
  }
  await prisma.featureSwitch.deleteMany({ where: { key: 'PATIENT_ACCOUNT' } });
  await prisma.$disconnect();
  smtp?.server.close();
  tokeninfo?.close();
});

/** A patient with a booking, and a code from the desk that opens the number. */
async function openedNumber() {
  const phone = '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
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
  const booked = await fetch(`${API}/bookings`, {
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
  const booking = await booked.json();
  assert.equal(booked.status, 201, `booking: ${booked.status} ${JSON.stringify(booking)}`);
  const row = await prisma.booking.findUnique({ where: { publicReference: booking.publicReference } });

  // The desk's own sign-in, for the code endpoint.
  const staff = await login(API, ctx.reception.email);
  assert.equal(staff.status, 201, `the desk signed in: ${staff.status}`);
  const issued = await call(
    'POST',
    `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/patient-code`,
    { bookingId: row.id },
    { cookie: staff.cookie, origin: 'http://localhost:3000', 'x-csrf-token': staff.csrf },
  );
  const code = await issued.json();
  assert.equal(issued.status, 201, `issue: ${issued.status} ${JSON.stringify(code)}`);
  const opened = await call('POST', '/patient/verify/clinic/confirm', { phone, code: code.code });
  assert.equal(opened.status, 201, 'the clinic code opens the number');
  return { phone, cookies: cookiesFrom(opened), csrfToken: (await opened.clone().json()).csrfToken };
}

test('with the keys in place the page offers all three ways in', async () => {
  const status = await (await call('GET', '/patient/status')).json();
  assert.equal(status.enabled, true);
  assert.equal(status.emailEnabled, true, 'the mailer is configured');
  assert.equal(status.googleEnabled, true, 'the Google client id is set');
  assert.equal(status.googleClientId, CLIENT_ID);
});

test('an email code leaves the server over SMTP, and the digits that arrive open the file', async () => {
  const { phone, cookies, csrfToken } = await openedNumber();
  const write = { cookie: cookies, origin: 'http://localhost:3000', 'x-csrf-token': csrfToken };
  const email = `mona-${tag}@example.test`;

  const before = smtp.messages.length;
  const started = await call('POST', '/patient/identities/email/start', { email }, write);
  assert.equal(started.status, 201, JSON.stringify(await started.clone().json()));
  assert.equal(smtp.messages.length, before + 1, 'one message, over a real SMTP conversation');
  const linkCodes = codesIn(smtp.messages[smtp.messages.length - 1]);
  assert.ok(linkCodes.length > 0, 'the message carries six digits');
  assert.match(String(linkCodes[0]), /^\d{6}$/, 'the message carries six digits');

  let linked;
  for (const candidate of linkCodes.slice(0, 5)) {
    linked = await call('POST', '/patient/identities/email/confirm', { email, code: candidate }, write);
    if (linked.status === 201) break;
  }
  assert.equal(linked.status, 201, JSON.stringify(await linked.clone().json()));

  // A new device asks the door for a code, the code arrives by email, and it opens the file.
  const beforeLogin = smtp.messages.length;
  const sent = await call('POST', '/patient/verify/email/start', { phone });
  assert.equal((await sent.json()).sent, true);
  const loginCodes = (await waitForMessages(beforeLogin)).flatMap(codesIn);
  assert.ok(loginCodes.length > 0, 'the mail carried a code');
  let opened;
  for (const candidate of loginCodes.slice(0, 5)) {
    opened = await call('POST', '/patient/verify/email/confirm', { phone, code: candidate });
    if (opened.status === 201) break;
  }
  const body = await opened.json();
  assert.equal(opened.status, 201, JSON.stringify(body));
  assert.equal(body.opened, true);
  assert.equal(body.via, 'EMAIL');
  assert.match(cookiesFrom(opened), /motobas_patient_device=/, 'and the device is remembered');
});

test('a number with no linked address is answered the same way, and nothing is sent', async () => {
  const phone = '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const before = smtp.messages.length;
  const started = await call('POST', '/patient/verify/email/start', { phone });
  const body = await started.json();
  assert.equal(started.status, 201);
  assert.equal(body.sent, true, 'the answer never says whether the number has a file');
  assert.equal(smtp.messages.length, before, 'and nothing goes out to a number nobody proved');
});

test('a Google token counts only when Google says it was minted for our client id', async () => {
  const { phone, cookies, csrfToken } = await openedNumber();
  const write = { cookie: cookies, origin: 'http://localhost:3000', 'x-csrf-token': csrfToken };

  // Somebody else's token, and a token whose email Google has not verified: both link nothing.
  for (const credential of ['other-client', 'unverified-email']) {
    const refused = await call('POST', '/patient/identities/google', { credential }, write);
    assert.equal(refused.status, 400, `${credential}: ${refused.status}`);
  }

  const linked = await call('POST', '/patient/identities/google', { credential: 'good-token' }, write);
  const linkedBody = await linked.json();
  assert.equal(linked.status, 201, JSON.stringify(linkedBody));
  assert.equal(linkedBody.email, 'mona@example.test', 'the address is normalised');

  // From a device that has never been here: the linked Google account is the proof.
  const opened = await call('POST', '/patient/verify/google', { phone, credential: 'good-token' });
  const body = await opened.json();
  assert.equal(opened.status, 201, JSON.stringify(body));
  assert.equal(body.opened, true);
  assert.equal(body.via, 'GOOGLE');

  // The same press for a number with no linked account opens nothing, and says the neutral sentence.
  const other = '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const neutral = await (await call('POST', '/patient/verify/google', { phone: other, credential: 'good-token' })).json();
  assert.equal(neutral.opened, false);
  assert.ok(neutral.messageAr);
});

// The switches this file opened are put back, so the next file in the shard starts where a fresh install does.
after(restoreSwitches(prisma, ['PATIENT_ACCOUNT']));
