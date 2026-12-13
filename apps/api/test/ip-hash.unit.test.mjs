// Unit tests for the salted address hash (`common/security-events`), the one the security log and the «أنا صاحب المكان»
// claim form both use.
//
// Why it matters: a bare SHA-256 of an IPv4 address is not a pseudonym. There are about four billion addresses, so
// anyone holding a database dump can hash every one of them and read the column back as a list of who visited. The
// salt is what makes the value a pseudonym instead: without it the table says nothing on its own, and with it the
// owner can still tell one sender from another.
// Run: node --test apps/api/test/ip-hash.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hashIp } from '../dist/common/security-events.js';

const plain = (value) => createHash('sha256').update(value).digest('hex');

test('an address is stored as a salted hash, not as a digest of the address', () => {
  const address = '203.0.113.7';
  const hashed = hashIp(address);
  assert.match(hashed, /^[0-9a-f]{32}$/, 'the column takes a 32-character hex value');
  assert.notEqual(hashed, plain(address), 'a plain digest of the address is the address to anyone who hashes it');
  assert.notEqual(hashed, plain(address).slice(0, 32));
});

test('the salt decides the value, so the table alone cannot be reversed by hashing every address', () => {
  const address = '203.0.113.7';
  const before = process.env.SECURITY_EVENT_SALT;
  try {
    process.env.SECURITY_EVENT_SALT = 'salt-one';
    const one = hashIp(address);
    process.env.SECURITY_EVENT_SALT = 'salt-two';
    const two = hashIp(address);
    assert.notEqual(one, two, 'a different salt gives a different value for the same address');
    // And neither value is the bare digest, so neither can be matched against a pre-computed table of addresses.
    for (const value of [one, two]) {
      assert.notEqual(value, plain(address));
      assert.notEqual(value, plain(address).slice(0, 32));
    }
  } finally {
    if (before === undefined) delete process.env.SECURITY_EVENT_SALT;
    else process.env.SECURITY_EVENT_SALT = before;
  }
});

test('the same address under the same salt is stable, so a repeat sender is still recognisable', () => {
  const before = process.env.SECURITY_EVENT_SALT;
  try {
    process.env.SECURITY_EVENT_SALT = 'salt-one';
    assert.equal(hashIp('203.0.113.7'), hashIp('203.0.113.7'));
    assert.notEqual(hashIp('203.0.113.7'), hashIp('203.0.113.8'));
  } finally {
    if (before === undefined) delete process.env.SECURITY_EVENT_SALT;
    else process.env.SECURITY_EVENT_SALT = before;
  }
});

test('no address is no value, not a hash of the word "unknown"', () => {
  assert.equal(hashIp(undefined), '');
  assert.equal(hashIp(''), '');
});
