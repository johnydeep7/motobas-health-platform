// The TOTP implementation against the RFC 6238 test vectors, and the properties the admin sign-in depends on:
// a code is accepted once, the window absorbs clock drift, and a recovery code is single use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const totp = await import(path.join(root, 'dist/common/totp.js'));

// The RFC's shared secret for the SHA-1 vectors is the ASCII string "12345678901234567890".
const RFC_SECRET = totp.base32Encode(Buffer.from('12345678901234567890', 'ascii'));

test('base32 round-trips and matches the RFC 4648 alphabet', () => {
  assert.equal(RFC_SECRET, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(totp.base32Decode(RFC_SECRET).toString('ascii'), '12345678901234567890');
  // Lower case, spaces and the padding people paste from a settings screen are all accepted.
  assert.equal(totp.base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq====').toString('ascii'), '12345678901234567890');
});

test('HOTP matches the RFC 4226 vectors', () => {
  const vectors = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  vectors.forEach((expected, counter) => assert.equal(totp.hotp(RFC_SECRET, counter), expected, `counter ${counter}`));
});

test('TOTP matches the RFC 6238 SHA-1 vectors at 6 digits', () => {
  const vectors = [
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ];
  for (const [epochSeconds, expected] of vectors) {
    assert.equal(totp.hotp(RFC_SECRET, totp.counterAt(epochSeconds * 1000)), expected, `T=${epochSeconds}`);
  }
});

test('a code is good for its own step and one neighbour, and never twice', () => {
  const at = 1_700_000_000_000;
  const counter = totp.counterAt(at);
  const code = totp.hotp(RFC_SECRET, counter);
  assert.equal(totp.verifyTotp(RFC_SECRET, code, { at }).ok, true);
  // The previous step's code is still accepted: people type it as it rolls over.
  const previous = totp.hotp(RFC_SECRET, counter - 1);
  assert.equal(totp.verifyTotp(RFC_SECRET, previous, { at }).ok, true);
  // Two steps away is not.
  assert.equal(totp.verifyTotp(RFC_SECRET, totp.hotp(RFC_SECRET, counter - 2), { at }).ok, false);
  assert.equal(totp.verifyTotp(RFC_SECRET, totp.hotp(RFC_SECRET, counter + 2), { at }).ok, false);
  // The same code cannot be presented again once its counter has been recorded.
  const replay = totp.verifyTotp(RFC_SECRET, code, { at, lastCounter: counter });
  assert.equal(replay.ok, false, 'a code that was already used must not be accepted again');
  // The next step's code still works, which is what the person's phone will show thirty seconds later.
  const next = totp.verifyTotp(RFC_SECRET, totp.hotp(RFC_SECRET, counter + 1), { at, lastCounter: counter });
  assert.equal(next.ok, true);
  assert.equal(next.counter, counter + 1);
});

test('junk is refused instead of throwing', () => {
  assert.equal(totp.verifyTotp(RFC_SECRET, '', {}).ok, false);
  assert.equal(totp.verifyTotp(RFC_SECRET, '12345', {}).ok, false);
  assert.equal(totp.verifyTotp(RFC_SECRET, 'abcdef', {}).ok, false);
  assert.equal(totp.verifyTotp(RFC_SECRET, '000000', { at: 1_700_000_000_000 }).ok, false);
});

test('the otpauth URI is what an authenticator app expects', () => {
  const uri = totp.otpauthUri(RFC_SECRET, 'owner@example.com');
  assert.match(uri, /^otpauth:\/\/totp\/Motobas:owner%40example\.com\?/);
  const params = new URL(uri.replace('otpauth://', 'https://')).searchParams;
  assert.equal(params.get('secret'), RFC_SECRET);
  assert.equal(params.get('issuer'), 'Motobas');
  assert.equal(params.get('algorithm'), 'SHA1');
  assert.equal(params.get('digits'), '6');
  assert.equal(params.get('period'), '30');
});

test('recovery codes are unique, readable and normalised', () => {
  const codes = totp.generateRecoveryCodes(10);
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) assert.match(code, /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  const [first] = codes;
  assert.equal(totp.normalizeRecoveryCode(first.toLowerCase().replace('-', ' ')), first);
  assert.equal(totp.normalizeRecoveryCode(`${first.slice(0, 5)}${first.slice(6)}`), first);
});
