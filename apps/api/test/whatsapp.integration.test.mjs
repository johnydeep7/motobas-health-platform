// «واتساب للمريض»: the shipped module, exercised the way the queue uses it.
//
// These run against `dist` — the same build the API runs — so they cover the real settings reader, the template table,
// the message the service builds and the request the provider would send. The one thing they never do is call Meta:
// the provider takes its `fetch` as an argument, and every test here passes a fake that counts the calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (p) => import(path.join(root, 'dist', p));

const { readWhatsAppSettings, whatsAppStatusLine } = await load('messaging/whatsapp/whatsapp.config.js');
const { WHATSAPP_TEMPLATES, WHATSAPP_TEMPLATE_LIST, renderTemplateBody, templateValuesFit } = await load(
  'messaging/whatsapp/whatsapp.templates.js',
);
const { WhatsAppCloudProvider, WhatsAppSendError, toWhatsAppAddress } = await load('messaging/whatsapp/whatsapp.provider.js');
const { WhatsAppService } = await load('messaging/whatsapp/whatsapp.service.js');

const booking = {
  publicReference: 'MTB-1234567890',
  patientPhoneSnapshot: '+201004419520',
  confirmedStartAt: new Date('2026-12-30T10:00:00Z'),
  organizationName: 'عيادة النور',
};

/** A fetch that answers whatever the test wants and remembers every call it was given. */
const fakeFetch = (answer = () => ({ ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.1' }] }) })) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return answer(url, init);
  };
  return { fn, calls };
};

test('the switch ships off, and off means not ready: no number, no token, no call', async () => {
  const settings = readWhatsAppSettings({});
  assert.equal(settings.enabled, false);
  assert.equal(settings.ready, false);
  assert.match(whatsAppStatusLine(settings), /مقفول|مش مفعّل|واتساب/);

  const { fn, calls } = fakeFetch();
  const channel = new WhatsAppCloudProvider(settings, fn);
  assert.equal(channel.ready, false);
  const service = new WhatsAppService(settings, channel);
  assert.equal(service.enabled, false);
  assert.equal(service.ready, false);
  // The queue asks the service for a message only when it may send; with the switch off nothing is built and nothing is
  // sent, which is the promise the whole feature rests on.
  await assert.rejects(() => channel.send({ to: '+201004419520', template: { name: 'x', language: 'ar', params: [] } }));
  assert.equal(calls.length, 0, 'zero network calls while the switch is off');
});

test('the switch on without credentials is enabled but not ready, and says what is missing', () => {
  const settings = readWhatsAppSettings({ WHATSAPP_ENABLED: 'true' });
  assert.equal(settings.enabled, true);
  assert.equal(settings.ready, false);
  assert.ok(settings.missing.length >= 2, 'a number id and a token are both missing');
});

test('the switch on with credentials is the only state that can send', () => {
  const settings = readWhatsAppSettings({
    WHATSAPP_ENABLED: 'true',
    WHATSAPP_PHONE_NUMBER_ID: '123456',
    WHATSAPP_ACCESS_TOKEN: 'token',
  });
  assert.equal(settings.ready, true);
  const { fn, calls } = fakeFetch();
  const channel = new WhatsAppCloudProvider(settings, fn);
  assert.equal(channel.ready, true);
  const request = channel.buildRequest({
    to: '+201004419520',
    template: { name: 'booking_confirmed_ar', language: 'ar', params: ['أ', 'ب'] },
  });
  assert.match(request.url, /123456\/messages/);
  assert.equal(request.init.method, 'POST');
  const body = JSON.parse(request.init.body);
  assert.equal(body.to, '201004419520');
  assert.equal(body.type, 'template');
  assert.equal(calls.length, 0, 'building a request is not sending one');
});

test('every event the queue can raise has an Arabic template with its holes filled', () => {
  assert.ok(WHATSAPP_TEMPLATE_LIST.length >= 3);
  for (const template of WHATSAPP_TEMPLATE_LIST) {
    const preview = renderTemplateBody(template, template.samples);
    assert.ok(preview.length > 0, template.name);
    assert.ok(!preview.includes('{{'), `${template.name} left a hole in its own preview`);
    assert.equal(templateValuesFit(template, template.samples), true, template.name);
  }
  assert.ok(WHATSAPP_TEMPLATES.BOOKING_CONFIRMED);
});

test('the service builds the confirmation the queue sends, from the booking alone', () => {
  const settings = readWhatsAppSettings({
    WHATSAPP_ENABLED: 'true',
    WHATSAPP_PHONE_NUMBER_ID: '123456',
    WHATSAPP_ACCESS_TOKEN: 'token',
  });
  const service = new WhatsAppService(settings, { ready: true, send: async () => ({ messageId: 'wamid.1' }) });
  const message = service.messageFor('BOOKING_CONFIRMED', booking);
  assert.ok(message);
  assert.equal(message.to, booking.patientPhoneSnapshot);
  assert.equal(message.template.name, WHATSAPP_TEMPLATES.BOOKING_CONFIRMED.name);
  assert.ok(message.template.params.every((value) => value.trim().length > 0));
  // An event with no template is not invented: the queue falls back to another channel.
  assert.equal(service.messageFor('BOOKING_CANCELLED', booking), null);
});

test('a send that Meta refuses is a typed error, so the queue knows whether to retry', async () => {
  const settings = readWhatsAppSettings({
    WHATSAPP_ENABLED: 'true',
    WHATSAPP_PHONE_NUMBER_ID: '123456',
    WHATSAPP_ACCESS_TOKEN: 'token',
  });
  const { fn, calls } = fakeFetch(() => ({ ok: false, status: 401, json: async () => ({ error: { code: 190, message: 'bad token' } }) }));
  const channel = new WhatsAppCloudProvider(settings, fn);
  await assert.rejects(
    () => channel.send({ to: '+201004419520', template: { name: 'booking_confirmed_ar', language: 'ar', params: ['أ'] } }),
    (error) => error instanceof WhatsAppSendError && typeof error.retryable === 'boolean',
  );
  assert.equal(calls.length, 1, 'one attempt, and the answer is the error, not a retry loop');
});

test('the panel gets the switch, the missing pieces and the Arabic text of every template', () => {
  const settings = readWhatsAppSettings({});
  const status = new WhatsAppService(settings, { ready: false, send: async () => ({ messageId: null }) }).status();
  assert.equal(status.enabled, false);
  assert.equal(status.ready, false);
  assert.ok(status.note.length > 0);
  assert.ok(status.templates.length >= 3);
  for (const template of status.templates) {
    assert.ok(template.bodyAr.length > 0, template.name);
    assert.ok(template.preview.length > 0, template.name);
  }
  assert.equal(toWhatsAppAddress('+20 100 441 9520'), '201004419520');
});
