// The owner's booking alert: the words, the Cairo clock, and how little of the patient they carry.
// Run: node --test apps/api/test/admin-booking-push.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingAlert, firstNameOf } from '../dist/admin-alerts/admin-booking-push.service.js';

const opts = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const inZone = (zone, at) => new Intl.DateTimeFormat('ar-EG', { timeZone: zone, ...opts }).format(at);

test('the first name is the first word, and nothing else follows it', () => {
  assert.equal(firstNameOf('أحمد محمد علي'), 'أحمد');
  assert.equal(firstNameOf('  سارة   حسن '), 'سارة');
  assert.equal(firstNameOf('منى'), 'منى');
  assert.equal(firstNameOf('   '), '');
});

test('the alert names the clinic and the appointment on the Cairo clock, not the server clock', () => {
  // 07:30 UTC is 09:30 in Cairo in December.
  const start = new Date('2026-12-13T07:30:00Z');
  const alert = bookingAlert({
    organizationName: 'عيادة النور',
    patientName: 'أحمد محمد علي',
    start,
    pending: false,
    reference: 'MTB-ABC123',
  });
  assert.equal(alert.title, 'حجز جديد على ميعاد');
  assert.ok(alert.body.includes('عيادة النور'), 'the clinic');
  assert.ok(alert.body.includes(inZone('Africa/Cairo', start)), 'the Cairo time');
  assert.notEqual(
    inZone('Africa/Cairo', start),
    inZone('UTC', start),
    'the two clocks really differ, so the assertion above means something',
  );
});

test('only the first name of the patient travels, never the rest of the name or a phone number', () => {
  const alert = bookingAlert({
    organizationName: 'عيادة النور',
    patientName: 'أحمد محمد علي',
    start: new Date('2026-12-13T07:30:00Z'),
    pending: false,
    reference: 'MTB-ABC123',
  });
  assert.ok(alert.body.includes('أحمد'));
  assert.ok(!alert.body.includes('محمد'), 'the family name stays in the panel');
  assert.ok(!alert.body.includes('0100'), 'no phone number');
});

test('a request booking says the time is the one asked for, not a confirmed appointment', () => {
  const start = new Date('2026-12-14T15:00:00Z');
  const alert = bookingAlert({ organizationName: 'معمل النور', patientName: 'سارة حسن', start, pending: true, reference: 'MTB-XYZ' });
  assert.equal(alert.title, 'طلب حجز جديد على ميعاد');
  assert.ok(alert.body.includes('الوقت المطلوب'));
  assert.ok(alert.body.includes(inZone('Africa/Cairo', start)));
});

test('each booking is its own notification, and a tap lands in the panel', () => {
  const a = bookingAlert({
    organizationName: 'عيادة',
    patientName: 'أ',
    start: new Date('2026-12-13T07:30:00Z'),
    pending: false,
    reference: 'MTB-1',
  });
  const b = bookingAlert({
    organizationName: 'عيادة',
    patientName: 'أ',
    start: new Date('2026-12-13T07:30:00Z'),
    pending: false,
    reference: 'MTB-2',
  });
  assert.notEqual(a.tag, b.tag, 'two bookings at the same minute must not replace each other');
  assert.equal(a.url, '/admin/manage');
});
