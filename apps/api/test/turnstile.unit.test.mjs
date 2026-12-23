// Unit tests for the Turnstile verdict: a genuine token is evidence, and every other answer leaves the booking
// exactly where it was. Nothing in here may ever produce a refusal.
// Run: node --test apps/api/test/turnstile.unit.test.mjs (after `npm run build:api`)
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkTurnstile, turnstileConfigured } from '../dist/booking/turnstile.js';

const realFetch = globalThis.fetch;
const realSecret = process.env.TURNSTILE_SECRET_KEY;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
  else process.env.TURNSTILE_SECRET_KEY = realSecret;
});

const withSecret = (value = 'test-secret') => {
  process.env.TURNSTILE_SECRET_KEY = value;
};
const stubFetch = (impl) => {
  globalThis.fetch = impl;
};

test('with no secret configured the widget is not part of this deployment', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(turnstileConfigured(), false);
  assert.equal(await checkTurnstile('some-token'), 'absent');
});

test('a page that never got a token is not judged, and Cloudflare is not called', async () => {
  withSecret();
  let called = false;
  stubFetch(() => {
    called = true;
    return Promise.resolve(new Response('{}'));
  });
  assert.equal(await checkTurnstile(undefined), 'absent');
  assert.equal(await checkTurnstile('   '), 'absent');
  assert.equal(called, false);
});

test('a token Cloudflare confirms is passed', async () => {
  withSecret();
  let sentBody = '';
  stubFetch((_url, init) => {
    sentBody = String(init.body);
    return Promise.resolve(new Response(JSON.stringify({ success: true })));
  });
  assert.equal(await checkTurnstile('token-abc', '203.0.113.9'), 'passed');
  assert.match(sentBody, /response=token-abc/);
  assert.match(sentBody, /remoteip=203\.0\.113\.9/);
});

test('a token Cloudflare rejects is failed, and the address is not forwarded when it is unknown', async () => {
  withSecret();
  let sentBody = '';
  stubFetch((_url, init) => {
    sentBody = String(init.body);
    return Promise.resolve(new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] })));
  });
  assert.equal(await checkTurnstile('forged', 'unknown'), 'failed');
  assert.doesNotMatch(sentBody, /remoteip/);
});

test('Cloudflare answering with an error status is unavailable, not a refusal', async () => {
  withSecret();
  stubFetch(() => Promise.resolve(new Response('upstream down', { status: 502 })));
  assert.equal(await checkTurnstile('token'), 'unavailable');
});

test('a network failure or a timeout is unavailable, not a refusal', async () => {
  withSecret();
  stubFetch(() => Promise.reject(new Error('getaddrinfo ENOTFOUND challenges.cloudflare.com')));
  assert.equal(await checkTurnstile('token'), 'unavailable');
  stubFetch(() => Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' })));
  assert.equal(await checkTurnstile('token'), 'unavailable');
});

test('an oversized token is cut before it leaves the server', async () => {
  withSecret();
  let sentBody = '';
  stubFetch((_url, init) => {
    sentBody = String(init.body);
    return Promise.resolve(new Response(JSON.stringify({ success: true })));
  });
  await checkTurnstile('x'.repeat(5000));
  assert.ok(sentBody.length < 2200, `body was ${sentBody.length} characters`);
});
