// Telegram bot: linking by contact share, OTP delivery, not-linked handling, webhook secret. Uses a local mock of the Telegram Bot API.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = 4115, TG = 4116; const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
const sent = []; let blockChat = null; let pollQueue = [];
let child, mock;
const SECRET = 'whsec_test_123456';

before(async () => {
  mock = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
      const m = req.url.match(/^\/botTESTTOKEN\/(\w+)$/);
      const j = body ? JSON.parse(body) : {};
      res.setHeader('content-type', 'application/json');
      if (!m) { res.statusCode = 404; return res.end('{"ok":false}'); }
      if (m[1] === 'sendMessage') {
        if (String(j.chat_id) === blockChat) { res.statusCode = 403; return res.end(JSON.stringify({ ok: false, description: 'Forbidden: bot was blocked by the user' })); }
        sent.push(j); return res.end(JSON.stringify({ ok: true, result: { message_id: sent.length } }));
      }
      if (m[1] === 'getUpdates') { const r = pollQueue; pollQueue = []; if (!r.length) return setTimeout(() => res.end('{"ok":true,"result":[]}'), 300); return res.end(JSON.stringify({ ok: true, result: r })); }
      res.end('{"ok":true,"result":true}');
    });
  }).listen(TG);
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'true', MESSAGING_PROVIDER: 'telegram', TELEGRAM_BOT_TOKEN: 'TESTTOKEN', TELEGRAM_BOT_USERNAME: 'MotobasBot', TELEGRAM_API_BASE: `http://127.0.0.1:${TG}`, TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_POLLING: 'true' }, stdio: 'inherit' });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
});
after(async () => { child.kill(); mock.close(); await prisma.telegramLink.deleteMany({ where: { phone: { in: ['+201012345678', '+201055555555'] } } }); await prisma.$disconnect(); });

const otpReq = (phone) => fetch(API + '/bookings/otp/request', { method: 'POST', headers: J, body: JSON.stringify({ phone }) });
const hook = (update, secret = SECRET) => fetch(API + '/telegram/webhook', { method: 'POST', headers: { ...J, ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) }, body: JSON.stringify(update) });
const contactMsg = (chat, from, phone, uid) => ({ update_id: Date.now(), message: { chat: { id: chat, type: 'private' }, from: { id: from }, contact: { phone_number: phone, user_id: uid } } });

test('OTP for an unlinked phone returns 409 TELEGRAM_NOT_LINKED with the bot link and stores no code', async () => {
  await prisma.phoneVerification.deleteMany({ where: { phone: '+201012345678' } }); await prisma.telegramLink.deleteMany({ where: { phone: '+201012345678' } });
  const r = await otpReq('01012345678');
  assert.equal(r.status, 409);
  const b = await r.json();
  assert.equal(b.code, 'TELEGRAM_NOT_LINKED'); assert.equal(b.botUrl, 'https://t.me/MotobasBot');
  assert.equal(await prisma.phoneVerification.count({ where: { phone: '+201012345678' } }), 0);
});

test('webhook rejects a missing or wrong secret and does not link', async () => {
  assert.equal((await hook(contactMsg(777, 777, '201012345678', 777), null)).status, 403);
  assert.equal((await hook(contactMsg(777, 777, '201012345678', 777), 'wrong-secret-value')).status, 403);
  assert.equal(await prisma.telegramLink.count({ where: { phone: '+201012345678' } }), 0);
});

test('/start asks for the contact with a share-phone button', async () => {
  sent.length = 0;
  assert.equal((await hook({ update_id: 1, message: { chat: { id: 777, type: 'private' }, from: { id: 777 }, text: '/start' } })).status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].reply_markup.keyboard[0][0].request_contact, true);
});

test("sharing someone else's contact does not link", async () => {
  await hook(contactMsg(777, 777, '201055555555', 999));
  assert.equal(await prisma.telegramLink.count({ where: { phone: '+201055555555' } }), 0);
});

test('sharing own contact links; OTP then arrives in Telegram and verifies', async () => {
  assert.equal((await hook(contactMsg(777, 777, '201012345678', 777))).status, 200);
  const link = await prisma.telegramLink.findUnique({ where: { phone: '+201012345678' } });
  assert.equal(link.chatId, '777');
  sent.length = 0;
  const r = await otpReq('01012345678');
  assert.equal(r.status, 201);
  const msg = sent.find((m) => String(m.chat_id) === '777' && /\d{6}/.test(m.text));
  assert.ok(msg, 'code message sent to chat 777');
  const code = msg.text.match(/(\d{6})/)[1];
  const bad = await fetch(API + '/bookings/otp/verify', { method: 'POST', headers: J, body: JSON.stringify({ phone: '01012345678', code: code === '000000' ? '111111' : '000000' }) });
  assert.equal(bad.status, 401);
  const ok = await fetch(API + '/bookings/otp/verify', { method: 'POST', headers: J, body: JSON.stringify({ phone: '01012345678', code }) });
  assert.ok((await ok.json()).verificationToken);
});

test('long polling picks up a contact share without any webhook', async () => {
  pollQueue.push({ update_id: 50, message: { chat: { id: 888, type: 'private' }, from: { id: 888 }, contact: { phone_number: '+20 105 555 5555', user_id: 888 } } });
  for (let i = 0; i < 30; i++) { if (await prisma.telegramLink.findUnique({ where: { phone: '+201055555555' } })) break; await new Promise((r) => setTimeout(r, 300)); }
  assert.equal((await prisma.telegramLink.findUnique({ where: { phone: '+201055555555' } }))?.chatId, '888');
});

test('blocked bot: link is dropped and the patient is asked to link again', async () => {
  blockChat = '888';
  const r = await otpReq('01055555555');
  assert.equal(r.status, 409);
  assert.equal(await prisma.telegramLink.count({ where: { phone: '+201055555555' } }), 0);
  blockChat = null;
});
