// «واتساب مباشر» في اللوحة: النصوص اللي بتتحفظ، اللي بترجع للافتراضي، واللي بتترفض لأن العيادة مش هتعرف تربطها بحجز.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import { WhatsappService, WHATSAPP_SETTINGS_ID } from '../dist/whatsapp/whatsapp.service.js';

/** The two tables this service touches, in memory: one settings row and the audit log. */
function fakePrisma(seed = null) {
  const state = { row: seed, audits: [] };
  const prisma = {
    whatsappMessageSettings: {
      findUnique: async ({ where }) => (state.row && where.id === WHATSAPP_SETTINGS_ID ? state.row : null),
      upsert: async ({ create, update }) => {
        state.row = { id: WHATSAPP_SETTINGS_ID, ...(state.row ? update : create) };
        return state.row;
      },
    },
    auditLog: { create: async ({ data }) => state.audits.push(data) },
    $transaction: async (fn) => fn(prisma),
  };
  return { prisma, state };
}

const service = (prisma) => new WhatsappService(prisma);

test('a database that never saved a template answers the sentences the code ships', async () => {
  const { prisma } = fakePrisma();
  assert.deepEqual(await service(prisma).templates(), { ...WHATSAPP_TEMPLATE_DEFAULTS });
});

test('a saved row wins for its own key, and a key it never wrote keeps the shipped sentence', async () => {
  const { prisma } = fakePrisma({ id: WHATSAPP_SETTINGS_ID, templates: { clinicIntro: 'أهلاً في {clinic}', bookingConfirm: '  ' } });
  const templates = await service(prisma).templates();
  assert.equal(templates.clinicIntro, 'أهلاً في {clinic}');
  assert.equal(templates.bookingConfirm, WHATSAPP_TEMPLATE_DEFAULTS.bookingConfirm);
});

test('the panel reads the five messages with the holes each one can fill', async () => {
  const { prisma } = fakePrisma();
  const view = await service(prisma).readForAdmin();
  assert.equal(view.messages.length, 5);
  // «شارك رقم الحجز»: the message a page opens when the branch named no number — a share, not a chat with the clinic.
  const share = view.messages.find((m) => m.key === 'bookingShare');
  assert.equal(share.sender, 'patient');
  assert.ok(share.tokens.some((t) => t.token === '{reference}'));
  const confirm = view.messages.find((m) => m.key === 'deskConfirm');
  assert.equal(confirm.sender, 'clinic');
  assert.ok(confirm.tokens.some((t) => t.token === '{reference}'));
  assert.equal(confirm.changed, false);
});

test('a confirmation without the booking number is refused before it is stored', async () => {
  const { prisma, state } = fakePrisma();
  await assert.rejects(
    () => service(prisma).update('admin-1', { deskConfirm: 'أهلاً {name}' }),
    (error) => error?.getStatus?.() === 400,
  );
  assert.equal(state.row, null, 'nothing is written when the message cannot be matched to a booking');
});

test('a save stores only what he wrote, and an empty value puts the shipped sentence back', async () => {
  const { prisma, state } = fakePrisma();
  const first = await service(prisma).update('admin-1', { clinicIntro: 'مرحبًا في {clinic}', deskReminder: '' });
  assert.equal(first.changed, 1, 'the empty field asked for the default, which is what was already in force');
  assert.deepEqual(state.row.templates, { clinicIntro: 'مرحبًا في {clinic}' });
  assert.equal(state.audits.length, 1);
  assert.equal(state.audits[0].action, 'WHATSAPP_TEMPLATE_UPDATED');

  const second = await service(prisma).update('admin-1', { clinicIntro: '' });
  assert.equal(second.changed, 1);
  assert.equal(second.templates.clinicIntro, WHATSAPP_TEMPLATE_DEFAULTS.clinicIntro);
  assert.deepEqual(state.row.templates, {}, 'a key back on the default is not kept in the row');
});

test('the preview fills the message with example values a person can read', async () => {
  const { prisma } = fakePrisma();
  const { message } = service(prisma).preview('bookingConfirm', 'تأكيد {reference} في {clinic}\nالميعاد: {when}');
  assert.match(message, /MTB-9F2A7C4E10/);
  assert.match(message, /عيادة د\. منى/);
  assert.ok(!message.includes('{'), 'no hole is left in the preview');
});
