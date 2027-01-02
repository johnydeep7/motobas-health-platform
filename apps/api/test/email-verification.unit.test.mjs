// «تأكيد البريد»: كود ٦ أرقام بيتحفظ بالهاش، والمحاولات محدودة، والتأكيد بيكتب التاريخ على المستخدم.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EmailVerificationService } from '../dist/email-verification/email-verification.service.js';

const sha = (v) => createHash('sha256').update(v).digest('hex');

function fakePrisma(over = {}) {
  const state = { created: [], updated: [], users: [] };
  const prisma = {
    state,
    user: {
      findFirst: async () => ({ id: 'u1' }),
      updateMany: async (q) => {
        state.users.push(q);
        return { count: 1 };
      },
    },
    emailVerificationCode: {
      create: async ({ data }) => {
        state.created.push(data);
        return { id: 'c1', ...data };
      },
      findFirst: async () => over.row ?? null,
      update: async (q) => {
        state.updated.push(q);
        return { id: 'c1' };
      },
    },
    $transaction: async (ops) => ops,
  };
  return prisma;
}

test('send stores a hashed code and asks the mailer to deliver it', async () => {
  const prisma = fakePrisma();
  const sent = [];
  const mailer = { enabled: true, sendCode: async (to, code, why) => sent.push({ to, code, why }) };
  const service = new EmailVerificationService(prisma, mailer);
  const res = await service.send(' A@B.com ');
  assert.equal(res.sent, true);
  assert.equal(prisma.state.created.length, 1);
  assert.equal(prisma.state.created[0].email, 'a@b.com');
  assert.equal(prisma.state.created[0].codeHash.length, 64);
  assert.equal(sent[0].to, 'a@b.com');
  assert.equal(sha(sent[0].code), prisma.state.created[0].codeHash);
});

test('send says so when the mailer is off, and refuses an unknown address', async () => {
  const service = new EmailVerificationService(fakePrisma(), { enabled: false });
  assert.deepEqual(await service.send('a@b.com'), { sent: false });
  await assert.rejects(() => service.send('not-an-email'), /مش صحيح/);
});

test('a wrong code counts an attempt; the right code confirms and marks the user', async () => {
  const row = { id: 'c1', email: 'a@b.com', codeHash: sha('123456'), expiresAt: new Date(Date.now() + 60_000), attempts: 0 };
  const prisma = fakePrisma({ row });
  const service = new EmailVerificationService(prisma, { enabled: false });
  await assert.rejects(() => service.confirm('a@b.com', '000000'), /مش صحيح/);
  assert.equal(prisma.state.updated[0].data.attempts.increment, 1);
  const ok = await service.confirm('a@b.com', '123456');
  assert.deepEqual(ok, { verified: true });
  assert.equal(prisma.state.users.length, 1);
  assert.ok(prisma.state.users[0].data.emailVerifiedAt instanceof Date);
});

test('an expired code is refused', async () => {
  const row = { id: 'c1', email: 'a@b.com', codeHash: sha('123456'), expiresAt: new Date(Date.now() - 1000), attempts: 0 };
  const service = new EmailVerificationService(fakePrisma({ row }), { enabled: false });
  await assert.rejects(() => service.confirm('a@b.com', '123456'), /انتهى/);
});
