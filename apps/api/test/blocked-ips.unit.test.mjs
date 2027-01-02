// «العناوين المرفوضة»: القايمة فاضية افتراضيًا (مفيش بلوك)، والمقارنة بالعنوان بعد التطبيع مش بالبادئة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedAddresses, isBlockedAddress } from '../dist/common/blocked-ips.js';

test('nothing is refused when the variable is empty or missing', () => {
  assert.deepEqual(blockedAddresses(''), []);
  assert.deepEqual(blockedAddresses(undefined), []);
  assert.equal(isBlockedAddress('203.0.113.9', []), false);
  assert.equal(isBlockedAddress('203.0.113.9', blockedAddresses('')), false);
});

test('the list is read from the variable, with spaces ignored and duplicates dropped', () => {
  assert.deepEqual(blockedAddresses(' 203.0.113.9 , 198.51.100.7 ,203.0.113.9 '), ['203.0.113.9', '198.51.100.7']);
});

test('an address on the list is refused and a neighbour is not', () => {
  const list = blockedAddresses('203.0.113.9');
  assert.equal(isBlockedAddress('203.0.113.9', list), true);
  assert.equal(isBlockedAddress('203.0.113.90', list), false);
  assert.equal(isBlockedAddress('203.0.113.8', list), false);
});

test('an entry that is not an address is dropped instead of matching everything', () => {
  assert.deepEqual(blockedAddresses('unknown, 203.0.113.9:51234'), ['203.0.113.9']);
  assert.equal(isBlockedAddress(undefined, blockedAddresses('203.0.113.9')), false);
});

test('IPv6 is matched the way the limiter normalises it', () => {
  const list = blockedAddresses('2001:DB8::1');
  assert.equal(isBlockedAddress('2001:db8::1', list), true);
  assert.equal(isBlockedAddress('2001:db8::2', list), false);
});
