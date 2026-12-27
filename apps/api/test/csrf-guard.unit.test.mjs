// The CSRF guard's one decision: which writes a stranger may make, and whether this browser's cookies put a write behind
// the check.
//
// Why this file exists: the guard answered «CSRF validation failed» to a patient joining the waiting list on the live
// site — a browser that held a session cookie from an earlier booking. Every test the API had ran as a browser with no
// cookies, so the guard passed its tests while being broken for real people. Each case below is stated for BOTH browsers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicPatientWrite, isPublicWritePath, needsCsrfCheck, UNSAFE_METHODS } from '../dist/common/public-writes.js';

/** A write from a browser that never signed in. */
const stranger = (path, method = 'POST') => needsCsrfCheck({ path, method, isLogin: false, hasSession: false, hasAdminSession: false });
/** A write from a browser holding a patient's session cookie — a returning patient, not a first-time visitor. */
const patient = (path, method = 'POST') => needsCsrfCheck({ path, method, isLogin: false, hasSession: true, hasAdminSession: false });
/** A write from the owner's own browser, signed in as platform admin, opening a public page. */
const admin = (path, method = 'POST') => needsCsrfCheck({ path, method, isLogin: false, hasSession: false, hasAdminSession: true });

test('joining the waiting list is not blocked for a patient who is already signed in', () => {
  // The bug that reached the live site: the visitor had booked before, so the browser held a session cookie, and the
  // page answered «مقدرناش نسجلك في القايمة».
  assert.equal(patient('/api/v1/bookings/waitlist'), false);
  assert.equal(patient('/api/v1/bookings/waitlist/status'), false);
  assert.equal(admin('/api/v1/bookings/waitlist'), false, 'the owner checking his own site is not turned away either');
});

test('and it still works for a browser that never signed in', () => {
  assert.equal(stranger('/api/v1/bookings/waitlist'), false);
  assert.equal(stranger('/api/v1/bookings/waitlist/status'), false);
});

test('a write behind the panel is still checked when the browser holds a session', () => {
  // The guard must not have been opened up on the way past: these are the ones it protects.
  assert.equal(patient('/api/v1/organizations'), true);
  assert.equal(admin('/api/v1/platform-admin/manage/users/1'), true);
  assert.equal(patient('/api/v1/bookings/organizations/org-1/branches/br-1/confirm'), true);
  assert.equal(admin('/api/v1/platform-admin/manage/rules/', 'PATCH'), true);
  assert.equal(patient('/api/v1/patient/devices/dev-1', 'DELETE'), true);
});

test('a write with no cookie anywhere is never a CSRF question', () => {
  assert.equal(stranger('/api/v1/organizations'), false, 'with no session there is nothing to ride');
});

test('a read is never a CSRF question', () => {
  assert.equal(patient('/api/v1/organizations', 'GET'), false);
  assert.equal(patient('/api/v1/bookings/waitlist', 'GET'), false);
  assert.deepEqual([...UNSAFE_METHODS].sort(), ['DELETE', 'PATCH', 'POST', 'PUT']);
});

test('the patient’s own writes keep working, each with the token it carries instead of a session', () => {
  const publicWrites = [
    '/api/v1/bookings',
    '/api/v1/bookings/manage/cancel',
    '/api/v1/bookings/manage/reschedule',
    '/api/v1/bookings/manage/review',
    '/api/v1/bookings/otp/request',
    '/api/v1/public/waitlist/offers/offer-1/accept',
    '/api/v1/public/waitlist/offers/offer-1/decline',
    '/api/v1/public/waitlist/reminders/subscribe',
    '/api/v1/public/patient-reminders/subscribe',
    '/api/v1/public/contact',
    '/api/v1/public/clinic-signup/',
    '/api/v1/directory/listings/listing-1/claim',
    '/api/v1/patient/entry',
    '/api/v1/patient/verify/email/start',
  ];
  for (const path of publicWrites) {
    assert.equal(isPublicWritePath(path), true, `${path} is a public write`);
    assert.equal(patient(path), false, `${path} must not be refused to a signed-in visitor`);
  }
});

test('the counters the public site reports are not lost when the visitor happens to be signed in', () => {
  // Same class of bug, quieter: a page view that answers 403 is a page view the owner never sees.
  assert.equal(patient('/api/v1/analytics/track'), false);
  assert.equal(patient('/api/v1/analytics/track-batch'), false);
});

test('login is never blocked by a stale cookie from the other side of the site', () => {
  for (const path of ['/api/v1/auth/login', '/api/v1/platform-admin/login', '/api/v1/patient/login', '/api/v1/patient/register']) {
    assert.equal(
      needsCsrfCheck({ path, method: 'POST', isLogin: true, hasSession: true, hasAdminSession: true }),
      false,
      `${path} carries the password and sets fresh cookies`,
    );
  }
});

test('a path that only looks public is still checked', () => {
  // Prefix matching must not turn into a hole: these start like public paths but are not them.
  assert.equal(patient('/api/v1/bookings/organizations'), true);
  assert.equal(patient('/api/v1/publicity'), true, 'a prefix without the slash is a different path');
  assert.equal(patient('/api/v1/directory/listings/listing-1/claims'), true);
});

test('every write a patient makes under /public/ is named, and none of them is behind the check', () => {
  const patientWrites = [
    '/api/v1/public/contact',
    '/api/v1/public/partner',
    '/api/v1/public/clinic-signup',
    '/api/v1/public/patient-reminders/subscribe',
    '/api/v1/public/patient-reminders/unsubscribe',
    '/api/v1/public/patient-visit-attachments',
    '/api/v1/public/patient-visit-attachments/file',
    '/api/v1/public/patient-visit-attachments/consent',
    '/api/v1/public/patient-visit-attachments/withdraw',
    '/api/v1/public/patient-follow-up',
    '/api/v1/public/patient-follow-up/cancel',
    '/api/v1/public/waitlist/offers/offer-1/accept',
    '/api/v1/public/waitlist/offers/offer-1/decline',
    '/api/v1/public/waitlist/reminders/subscribe',
    '/api/v1/public/waitlist/reminders/unsubscribe',
  ];
  for (const path of patientWrites) {
    assert.equal(isPublicPatientWrite(path), true, `${path} is one of the patient's writes`);
    assert.equal(patient(path), false, `${path} must not be refused to a signed-in visitor`);
  }
});

test('a write under a public read controller is no longer exempt just because of its prefix', () => {
  // The controllers behind the site's own pages live under /public/ and only read; the panel writes through
  // /platform-admin/manage/. A prefix that exempted everything under /public/ would exempt the next write added there,
  // silently. These are not routes today — the test states the rule that keeps them out of the exemption tomorrow.
  assert.equal(isPublicPatientWrite('/api/v1/public/site-appearance'), false);
  assert.equal(patient('/api/v1/public/site-appearance', 'PATCH'), true);
  assert.equal(patient('/api/v1/public/texts', 'PATCH'), true);
  assert.equal(patient('/api/v1/public/home/blocks/reorder'), true);
  assert.equal(patient('/api/v1/public/patient-reminders/config', 'POST'), true, 'the config is a read, not a write');
});
