// Unit tests for the login throttle: the pair tier refuses, the account tier only slows down.
// Run: node --test apps/api/test/login-throttle.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { LoginThrottle } from '../dist/auth/login-throttle.js';

const ID = 'mona.owner@motobas.local';

test('eight wrong passwords from one address refuse that address, and only that address', () => {
  const t = new LoginThrottle();
  for (let i = 0; i < 8; i += 1) {
    t.gate(ID, '203.0.113.7');
    t.noteFailure(ID, '203.0.113.7');
  }
  assert.throws(() => t.gate(ID, '203.0.113.7'), /from this address/);
  assert.equal(t.gate(ID, '203.0.113.8'), 0, 'another address is not affected by someone else’s failures');
});

test('a distributed attack slows the next login down instead of locking the account', () => {
  const t = new LoginThrottle();
  for (let i = 0; i < 10; i += 1) {
    t.gate(ID, `203.0.113.${100 + i}`);
    t.noteFailure(ID, `203.0.113.${100 + i}`);
  }
  const wait = t.gate(ID, '198.51.100.1');
  assert.ok(wait >= 250, 'a login after ten spread-out failures waits');
  assert.ok(wait <= 2000, 'and the wait stays bounded, so the request still answers');
  for (let i = 0; i < 30; i += 1) {
    t.gate(ID, `203.0.113.${1 + i}`);
    t.noteFailure(ID, `203.0.113.${1 + i}`);
  }
  assert.equal(t.gate(ID, '198.51.100.2'), 2000, 'the wait is capped');
});

test('a correct password clears the account, so an honest typo never lingers', () => {
  const t = new LoginThrottle();
  for (let i = 0; i < 8; i += 1) {
    t.noteFailure(ID, '203.0.113.7');
  }
  assert.throws(() => t.gate(ID, '203.0.113.7'));
  t.noteSuccess(ID, '203.0.113.7');
  assert.equal(t.gate(ID, '203.0.113.7'), 0);
  assert.equal(t.gate(ID, '203.0.113.8'), 0);
});

test('the windows expire on their own', () => {
  const t = new LoginThrottle({ pairLimit: 2, pairWindowMs: 20, identifierDelayAt: 1, identifierWindowMs: 20 });
  t.noteFailure(ID, '203.0.113.7');
  t.noteFailure(ID, '203.0.113.7');
  assert.throws(() => t.gate(ID, '203.0.113.7'));
  return new Promise((resolve) => setTimeout(resolve, 40)).then(() => {
    assert.equal(t.gate(ID, '203.0.113.7'), 0, 'the pair window ran out');
  });
});
