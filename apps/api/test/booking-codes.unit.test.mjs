// «كود واتساب للحجز»: the six digits, the words around them, and the link that carries them to the clinic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_CODE_MESSAGE_DEFAULT,
  BOOKING_CODE_TTL_MINUTES_DEFAULT,
  BOOKING_CODE_MAX_ATTEMPTS_DEFAULT,
  bookingCodeWhatsappUrl,
  buildBookingCodeSettings,
  messageTemplateProblem,
  renderBookingCodeMessage,
  whatsappDigits,
} from '../dist/booking-codes/booking-codes.defaults.js';
import { newBookingCode } from '../dist/booking-codes/booking-codes.service.js';

test('a code is always six digits, leading zero included', () => {
  for (let i = 0; i < 500; i++) {
    const code = newBookingCode();
    assert.match(code, /^\d{6}$/);
  }
});

test('a database that saved nothing reads the shipped words, lifetime and attempts', () => {
  const settings = buildBookingCodeSettings(null);
  assert.equal(settings.messageTemplate, BOOKING_CODE_MESSAGE_DEFAULT);
  assert.equal(settings.ttlMinutes, BOOKING_CODE_TTL_MINUTES_DEFAULT);
  assert.equal(settings.maxAttempts, BOOKING_CODE_MAX_ATTEMPTS_DEFAULT);
  assert.equal(settings.receivingPhone, null);
});

test('a half-filled row keeps the shipped value for everything it did not write', () => {
  const settings = buildBookingCodeSettings({ receivingPhone: '+201099696099' });
  assert.equal(settings.messageTemplate, BOOKING_CODE_MESSAGE_DEFAULT);
  assert.equal(settings.ttlMinutes, BOOKING_CODE_TTL_MINUTES_DEFAULT);
  assert.equal(settings.receivingPhone, '+201099696099');
});

test('a saved lifetime outside the allowed range falls back instead of being obeyed', () => {
  assert.equal(buildBookingCodeSettings({ ttlMinutes: 0 }).ttlMinutes, BOOKING_CODE_TTL_MINUTES_DEFAULT);
  assert.equal(buildBookingCodeSettings({ ttlMinutes: 5_000 }).ttlMinutes, BOOKING_CODE_TTL_MINUTES_DEFAULT);
  assert.equal(buildBookingCodeSettings({ ttlMinutes: 15 }).ttlMinutes, 15);
});

test('every placeholder in the template is replaced with the booking’s own fact', () => {
  const message = renderBookingCodeMessage('{code}|{reference}|{clinic}|{branch}|{service}|{name}|{when}|{minutes}', {
    code: '482913',
    reference: 'MTB-9F2A7C4E10',
    clinic: 'عيادة د. منى',
    branch: 'الفرع الرئيسي',
    service: 'كشف أطفال',
    name: 'أحمد',
    when: 'غدًا ٦:٣٠ م',
    minutes: 10,
  });
  assert.equal(message, '482913|MTB-9F2A7C4E10|عيادة د. منى|الفرع الرئيسي|كشف أطفال|أحمد|غدًا ٦:٣٠ م|10');
});

test('a template without the code or the booking number is refused: the desk could not match it to a booking', () => {
  assert.ok(messageTemplateProblem('حجز {reference}'));
  assert.ok(messageTemplateProblem('الكود {code}'));
  assert.equal(messageTemplateProblem(BOOKING_CODE_MESSAGE_DEFAULT), null);
});

test('the WhatsApp link is the clinic’s number in digits, with the message already written', () => {
  assert.equal(whatsappDigits('+20 109 969 6099'), '201099696099');
  const url = bookingCodeWhatsappUrl('+201099696099', 'الكود: 482913');
  assert.ok(url.startsWith('https://wa.me/201099696099?text='));
  assert.equal(decodeURIComponent(url.split('text=')[1]), 'الكود: 482913');
});
