// «واتساب للمريض»: the switch, the four Arabic templates, and the one rule that matters — while the switch is off,
// nothing leaves the building. Run: node --test apps/api/test/whatsapp.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWhatsAppSettings, whatsAppStatusLine } from '../dist/messaging/whatsapp/whatsapp.config.js';
import {
  WHATSAPP_TEMPLATE_LIST,
  WHATSAPP_TEMPLATES,
  renderTemplateBody,
  templateValuesFit,
} from '../dist/messaging/whatsapp/whatsapp.templates.js';
import { WhatsAppCloudProvider, WhatsAppSendError, toWhatsAppAddress } from '../dist/messaging/whatsapp/whatsapp.provider.js';
import { WhatsAppService } from '../dist/messaging/whatsapp/whatsapp.service.js';
import { HOLD_FORWARD_MS, RELEASE_MAX_AGE_MS, WHATSAPP_HELD, WHATSAPP_HELD_STALE, isHeld } from '../dist/messaging/outbox-state.js';
import { OutboxDispatcher } from '../dist/messaging/outbox.dispatcher.js';

const on = { WHATSAPP_ENABLED: 'true', WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 'token-abc' };
const booking = {
  publicReference: 'MTB-1234567890',
  patientPhoneSnapshot: '+201200000000',
  confirmedStartAt: new Date('2027-01-07T15:30:00Z'),
  organizationName: 'عيادة النور',
};

/** A fetch that records every call and answers with whatever the test wants. */
function fakeFetch(reply = { ok: true, status: 200, body: { messages: [{ id: 'wamid.TEST' }] } }) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: reply.ok, status: reply.status, json: async () => reply.body };
  };
  return { calls, impl };
}

test('the switch ships off, and off means no credentials are even looked at', () => {
  const settings = readWhatsAppSettings({});
  assert.equal(settings.enabled, false);
  assert.equal(settings.ready, false, 'a switch that is off is never ready');
  assert.deepEqual(settings.missing, [], 'nothing is "missing" while the feature is off');
  assert.match(whatsAppStatusLine(settings), /مقفول/);
});

test('an enabled switch without a number id or a token is enabled-but-not-configured, and says what is missing', () => {
  const settings = readWhatsAppSettings({ WHATSAPP_ENABLED: 'true' });
  assert.equal(settings.enabled, true);
  assert.equal(settings.ready, false);
  assert.deepEqual(settings.missing, ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN']);
  assert.match(whatsAppStatusLine(settings), /ناقصه/);
});

test('a blank variable is unset, and the switch is case-insensitive', () => {
  const settings = readWhatsAppSettings({ ...on, WHATSAPP_ENABLED: 'TRUE', WHATSAPP_ACCESS_TOKEN: '   ' });
  assert.equal(settings.enabled, true);
  assert.deepEqual(settings.missing, ['WHATSAPP_ACCESS_TOKEN'], 'a whitespace token is not a token');
  assert.equal(settings.ready, false);
});

test('all four templates are utility, Arabic, and have one sample per placeholder', () => {
  assert.deepEqual(WHATSAPP_TEMPLATE_LIST.map((t) => t.event).sort(), [
    'BOOKING_CONFIRMED',
    'BOOKING_CREATED',
    'BOOKING_REMINDER',
    'QUEUE_SOON',
  ]);
  for (const template of WHATSAPP_TEMPLATE_LIST) {
    assert.equal(template.category, 'UTILITY', `${template.name} must be the cheapest, most honest category`);
    assert.equal(template.language, 'ar');
    assert.ok(template.bodyAr.trim().length > 0);
    assert.equal(template.samples.length, template.params.length, `${template.name}: a reviewer needs one sample each`);
    assert.ok(templateValuesFit(template, template.samples), `${template.name}: samples line up with the placeholders`);
  }
});

test('a preview fills the body, and a missing value never silently becomes an empty sentence', () => {
  const confirmed = WHATSAPP_TEMPLATES.BOOKING_CONFIRMED;
  assert.equal(
    renderTemplateBody(confirmed, ['عيادة النور', '٥:٣٠ م', 'MTB-1']),
    'حجزك في عيادة النور اتأكد. الميعاد: ٥:٣٠ م. رقم الحجز: MTB-1.',
  );
  assert.equal(templateValuesFit(confirmed, ['عيادة النور', '', 'MTB-1']), false, 'an empty value does not fit');
  assert.equal(templateValuesFit(confirmed, ['عيادة النور', '٥:٣٠ م']), false, 'one value short does not fit');
});

test('the message carries the clinic, the Cairo appointment and the reference, and no phone number in its text', () => {
  const service = new WhatsAppService(readWhatsAppSettings(on));
  const message = service.messageFor('BOOKING_REMINDER', booking);
  assert.ok(message);
  assert.equal(message.to, '+201200000000');
  assert.equal(message.template.name, 'booking_reminder_ar');
  assert.equal(message.template.language, 'ar');
  assert.equal(message.template.params[0], 'عيادة النور');
  assert.ok(message.template.params[1].includes('يناير'), 'the appointment is written out in Arabic');
  assert.equal(message.template.params[2], 'MTB-1234567890');
  assert.ok(!message.template.params.join(' ').includes('0120'), 'the patient number is not repeated inside the text');
});

test('an event with no approved template is not invented on the fly', () => {
  const service = new WhatsAppService(readWhatsAppSettings(on));
  assert.equal(service.messageFor('BOOKING_CANCELLED', booking), null);
  assert.equal(service.hasTemplate('BOOKING_CANCELLED'), false);
});

test('a template with a hole (no appointment time) is refused rather than sent half-written', () => {
  const service = new WhatsAppService(readWhatsAppSettings(on));
  assert.equal(service.messageFor('BOOKING_REMINDER', { ...booking, confirmedStartAt: null }), null);
});

test('the queue alert carries how many are ahead', () => {
  const service = new WhatsAppService(readWhatsAppSettings(on));
  const message = service.messageFor('QUEUE_SOON', booking, 3);
  assert.ok(message);
  assert.equal(message.template.params[1], '3');
});

test('while the switch is off, a send is refused before any request is built', async () => {
  const { calls, impl } = fakeFetch();
  const provider = new WhatsAppCloudProvider(readWhatsAppSettings({}), impl);
  assert.equal(provider.ready, false);
  await assert.rejects(
    () => provider.send({ to: '+201200000000', template: { name: 'booking_confirmed_ar', language: 'ar', params: ['a', 'b', 'c'] } }),
    (e) => e instanceof WhatsAppSendError && e.code === 'WHATSAPP_NOT_READY',
  );
  assert.equal(calls.length, 0, 'zero network calls while the switch is off');
});

test('a send with the switch on is a Cloud API template request with the body values in order', async () => {
  const { calls, impl } = fakeFetch();
  const provider = new WhatsAppCloudProvider(readWhatsAppSettings(on), impl);
  const result = await provider.send({
    to: '+20 120 000 0000',
    template: { name: 'booking_confirmed_ar', language: 'ar', params: ['عيادة', '٥:٣٠', 'MTB-1'] },
  });
  assert.equal(result.messageId, 'wamid.TEST');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://graph.facebook.com/v23.0/1234567890/messages');
  assert.equal(calls[0].init.headers.authorization, 'Bearer token-abc');
  assert.equal(calls[0].body.messaging_product, 'whatsapp');
  assert.equal(calls[0].body.to, '201200000000', 'digits only, no plus and no spaces');
  assert.equal(calls[0].body.type, 'template');
  assert.equal(calls[0].body.template.name, 'booking_confirmed_ar');
  assert.equal(calls[0].body.template.language.code, 'ar');
  assert.deepEqual(
    calls[0].body.template.components[0].parameters.map((p) => p.text),
    ['عيادة', '٥:٣٠', 'MTB-1'],
  );
});

test('the address is the digits of the number, whatever formatting it was stored with', () => {
  assert.equal(toWhatsAppAddress('+20 120-000-0000'), '201200000000');
});

test('Meta’s answers are split into retry and do-not-retry', async () => {
  const cases = [
    { reply: { ok: false, status: 401, body: { error: { code: 190, message: 'bad token' } } }, code: 'WHATSAPP_AUTH', retry: false },
    {
      reply: { ok: false, status: 400, body: { error: { code: 131026, message: 'undeliverable' } } },
      code: 'WHATSAPP_UNREACHABLE',
      retry: false,
    },
    {
      reply: { ok: false, status: 400, body: { error: { code: 132001, message: 'template not found' } } },
      code: 'WHATSAPP_TEMPLATE',
      retry: false,
    },
    {
      reply: { ok: false, status: 429, body: { error: { code: 80007, message: 'rate limit' } } },
      code: 'WHATSAPP_RATE_LIMIT',
      retry: true,
    },
    { reply: { ok: false, status: 503, body: {} }, code: 'WHATSAPP_NETWORK', retry: true },
  ];
  for (const c of cases) {
    const { impl } = fakeFetch(c.reply);
    const provider = new WhatsAppCloudProvider(readWhatsAppSettings(on), impl);
    await assert.rejects(
      () => provider.send({ to: '+201200000000', template: { name: 'x', language: 'ar', params: [] } }),
      (e) => e instanceof WhatsAppSendError && e.code === c.code && e.retryable === c.retry,
      `${c.code} should be retryable=${c.retry}`,
    );
  }
});

test('a network failure is retryable, not a reason to give up on the message', async () => {
  const provider = new WhatsAppCloudProvider(readWhatsAppSettings(on), async () => {
    throw new Error('ECONNRESET');
  });
  await assert.rejects(
    () => provider.send({ to: '+201200000000', template: { name: 'x', language: 'ar', params: [] } }),
    (e) => e instanceof WhatsAppSendError && e.code === 'WHATSAPP_NETWORK' && e.retryable === true,
  );
});

test('the panel copy names the switch and lists the templates with their Arabic text', () => {
  const status = new WhatsAppService(readWhatsAppSettings({})).status();
  assert.equal(status.enabled, false);
  assert.equal(status.ready, false);
  assert.equal(status.templates.length, 4);
  assert.ok(status.templates.every((t) => t.bodyAr.includes('{{1}}')));
  assert.ok(
    status.templates.every((t) => !t.preview.includes('{{1}}')),
    'the preview is filled, the body is not',
  );
});

// --- the queue side ---------------------------------------------------------------------------------------------

const heldRow = {
  id: 'row-1',
  eventKey: 'k',
  eventType: 'BOOKING_CONFIRMED',
  aggregateType: 'BOOKING',
  aggregateId: 'b1',
  attemptCount: 0,
};

/** A dispatcher wired to stubs: one booking row, a provider that cannot deliver, and a WhatsApp switch the test sets. */
function makeDispatcher({ whatsappEnabled = false, ready = false, send = async () => ({ messageId: 'wamid.T' }) } = {}) {
  const calls = { updates: [], sent: [], undelivered: [] };
  const prisma = {
    $transaction: async (fn) =>
      fn({ $queryRaw: async () => [{ id: heldRow.id }], notificationOutbox: { updateMany: async () => ({ count: 1 }) } }),
    notificationOutbox: {
      findUnique: async () => heldRow,
      update: async ({ data }) => {
        calls.updates.push(data);
        return heldRow;
      },
      updateMany: async ({ where, data }) => {
        calls.updates.push({ where, data });
        return { count: 2 };
      },
    },
    booking: {
      findUnique: async () => ({
        id: 'b1',
        branchId: 'branch-1',
        publicReference: 'MTB-1',
        patientPhoneSnapshot: '+201200000000',
        confirmedStartAt: new Date('2027-01-07T15:30:00Z'),
        branchService: { branch: { organization: { name: 'عيادة النور' } } },
      }),
      count: async () => 3,
    },
    organizationMembership: { findMany: async () => [] },
    deviceToken: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
  };
  const provider = { canDeliver: false, send: async () => {} };
  const push = { enabled: false, send: async () => [] };
  const inbox = {
    recordFromOutbox: async () => true,
    recordUndelivered: async (item, reason) => {
      calls.undelivered.push(reason);
      return true;
    },
  };
  const settings = readWhatsAppSettings(whatsappEnabled ? (ready ? on : { WHATSAPP_ENABLED: 'true' }) : {});
  const channel = { ready, send: async (m) => (calls.sent.push(m), send()) };
  const whatsapp = new WhatsAppService(settings, channel);
  const dispatcher = new OutboxDispatcher(prisma, provider, push, { beat: () => {} }, inbox, whatsapp);
  return { dispatcher, calls };
}

test('with the switch off the message is held, not written off, and the clinic is told to call', async () => {
  const { dispatcher, calls } = makeDispatcher();
  const sent = await dispatcher.dispatchBatch();
  assert.equal(sent, 0);
  assert.equal(calls.sent.length, 0, 'nothing was sent');
  const last = calls.updates.at(-1);
  assert.equal(last.lastError, WHATSAPP_HELD);
  assert.equal(last.processedAt, undefined, 'the row keeps its place: it is held, not processed');
  assert.ok(last.availableAt instanceof Date, 'parked, so the dispatcher does not pick it up on every pass');
  assert.deepEqual(calls.undelivered, [WHATSAPP_HELD]);
  assert.equal(isHeld(last.lastError), true);
});

test('with the switch on the same row goes out as a WhatsApp template', async () => {
  const { dispatcher, calls } = makeDispatcher({ whatsappEnabled: true, ready: true });
  const sent = await dispatcher.dispatchBatch();
  assert.equal(sent, 1);
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.sent[0].template.name, 'booking_confirmed_ar');
  assert.equal(calls.updates.at(-1).processedAt instanceof Date, true);
  assert.equal(calls.updates.at(-1).lastError, null);
});

test('a refused number stops the row with the reason instead of retrying six times', async () => {
  const { dispatcher, calls } = makeDispatcher({
    whatsappEnabled: true,
    ready: true,
    send: async () => {
      throw new WhatsAppSendError('WHATSAPP_UNREACHABLE', 'undeliverable', false, 400, 131026);
    },
  });
  const sent = await dispatcher.dispatchBatch();
  assert.equal(sent, 0);
  const last = calls.updates.at(-1);
  assert.ok(last.processedAt instanceof Date, 'an answer, not an accident: the row is closed');
  assert.match(last.lastError, /WHATSAPP/);
  assert.equal(calls.undelivered.length, 1);
});

test('a rate limit keeps the row and retries later', async () => {
  const { dispatcher, calls } = makeDispatcher({
    whatsappEnabled: true,
    ready: true,
    send: async () => {
      throw new WhatsAppSendError('WHATSAPP_RATE_LIMIT', 'slow down', true, 429, 80007);
    },
  });
  const sent = await dispatcher.dispatchBatch();
  assert.equal(sent, 0);
  const last = calls.updates.at(-1);
  assert.equal(last.processedAt, undefined);
  assert.equal(last.attemptCount, 1);
});

test('turning the switch on releases the last day of held messages and closes the older ones', async () => {
  const { dispatcher, calls } = makeDispatcher({ whatsappEnabled: true, ready: true });
  const released = await dispatcher.releaseHeld(new Date('2027-01-07T12:00:00Z'));
  assert.equal(released, 2);
  const [stale, fresh] = calls.updates;
  assert.equal(stale.data.lastError, WHATSAPP_HELD_STALE);
  assert.ok(stale.data.processedAt instanceof Date);
  assert.equal(fresh.data.lastError, null);
  assert.ok(fresh.data.availableAt instanceof Date);
  // The two windows are a day apart and neither overlaps: old rows closed, recent rows sent.
  assert.ok(RELEASE_MAX_AGE_MS < HOLD_FORWARD_MS);
});

test('a release does nothing while the switch is still off', async () => {
  const { dispatcher, calls } = makeDispatcher();
  assert.equal(await dispatcher.releaseHeld(), 0);
  assert.equal(calls.updates.length, 0, 'no write, and certainly no send');
});
