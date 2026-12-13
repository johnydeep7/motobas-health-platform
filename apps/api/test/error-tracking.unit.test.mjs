// Unit tests for what an error report is allowed to carry: a route and a release, never a patient.
// Run: node --test apps/api/test/error-tracking.unit.test.mjs (after `npm run build:api`)
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { errorTrackingEnabled, scrubText, sentryRelease, startErrorTracking } from '../dist/common/sentry.js';

const realDsn = process.env.SENTRY_DSN;
const realVersion = process.env.APP_VERSION;
const realCommit = process.env.RENDER_GIT_COMMIT;

afterEach(() => {
  if (realDsn === undefined) delete process.env.SENTRY_DSN;
  else process.env.SENTRY_DSN = realDsn;
  if (realVersion === undefined) delete process.env.APP_VERSION;
  else process.env.APP_VERSION = realVersion;
  if (realCommit === undefined) delete process.env.RENDER_GIT_COMMIT;
  else process.env.RENDER_GIT_COMMIT = realCommit;
});

test('with no DSN nothing is started and nothing is sent', () => {
  delete process.env.SENTRY_DSN;
  assert.equal(startErrorTracking(), false);
  assert.equal(errorTrackingEnabled(), false);
});

test('a phone number inside an error message is replaced', () => {
  assert.equal(scrubText('booking failed for 01012345678'), 'booking failed for [number]');
  assert.equal(scrubText('call +201099696099 please'), 'call [number] please');
  assert.equal(scrubText('number 0101 234 5678'), 'number [number]');
});

test('an email address inside an error message is replaced', () => {
  assert.equal(scrubText('duplicate key for johanydeep779@gmail.com'), 'duplicate key for [email]');
});

test('an ordinary message is left alone', () => {
  assert.equal(scrubText('Cannot read properties of undefined (reading id)'), 'Cannot read properties of undefined (reading id)');
  assert.equal(scrubText('at BookingService.create (booking.service.ts:120:7)'), 'at BookingService.create (booking.service.ts:120:7)');
});

test('the release names the version and the commit that is running', () => {
  process.env.APP_VERSION = '0.52.0';
  process.env.RENDER_GIT_COMMIT = 'abcdef1234567890';
  assert.equal(sentryRelease(), '0.52.0@abcdef1');
  delete process.env.RENDER_GIT_COMMIT;
  assert.equal(sentryRelease(), '0.52.0');
});
