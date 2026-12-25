// The password rule and the generator every admin-set and self-chosen password goes through.
// Run: node --test apps/api/test/password-policy.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  generateStrongPassword,
  MIN_PASSWORD_LENGTH,
  PASSWORD_RULE_AR,
  passwordProblem,
  passwordRuleText,
} from '../dist/auth/password-policy.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a generated password is long, mixed and never repeats itself', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const pw = generateStrongPassword();
    assert.ok(pw.length >= 20, `generated password is ${pw.length} characters`);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[0-9]/);
    assert.match(pw, /[!@#$%*\-_=+?]/);
    assert.equal(passwordProblem(pw), null, 'the generator can never produce something the rule refuses');
    // Characters that are read off a screen and typed into a phone are left out on purpose.
    assert.doesNotMatch(pw, /[lIO01]/);
    seen.add(pw);
  }
  assert.equal(seen.size, 200, 'every generated password is different');
});

test('a short typed password is refused, and the refusal states the rule', () => {
  const problem = passwordProblem('short');
  assert.ok(problem);
  assert.match(problem, new RegExp(String(MIN_PASSWORD_LENGTH)));
  assert.match(problem, /12 حرف على الأقل/);
  assert.equal(passwordProblem('a'.repeat(MIN_PASSWORD_LENGTH - 1))?.includes('12 حرف'), true);
  assert.equal(passwordProblem('abcdefghijkl'), null, 'exactly the minimum is accepted');
});

test('a long password that is obviously guessable is refused too', () => {
  assert.ok(passwordProblem('aaaaaaaaaaaaaa'), 'one repeated character is not a password');
  assert.ok(passwordProblem('password1234'));
  assert.ok(passwordProblem('PASSWORD1234'));
  assert.ok(passwordProblem('motobas123456'));
  assert.ok(passwordProblem('x'.repeat(200)), 'longer than the storage limit is refused');
});

test('a password equal to the account it protects is refused', () => {
  const identity = { email: 'owner@clinic.test', displayName: 'عيادة النور الجديدة' };
  assert.ok(passwordProblem('owner@clinic.test', identity));
  assert.ok(passwordProblem('عيادة النور الجديدة', identity));
  assert.equal(passwordProblem('Clinic-Own-2026', identity), null);
});

test('the panel and the API agree on the minimum length', () => {
  const web = readFileSync(path.join(root, '../../apps/web/app/_lib/password.ts'), 'utf8');
  const match = /MIN_PASSWORD_LENGTH = (\d+)/.exec(web);
  assert.ok(match, 'the web rule is a named constant');
  assert.equal(Number(match[1]), MIN_PASSWORD_LENGTH, 'the screen promises exactly what the server enforces');
});

test('the minimum length comes from the caller, so «قواعد المنصة» can move it without a deploy', () => {
  const value = 'Abcdefgh1234';
  assert.equal(passwordProblem(value, { email: 'someone@example.com' }, 12), null);
  assert.match(passwordProblem(value, { email: 'someone@example.com' }, 16), /16 حرف/);
  assert.match(passwordProblem(value, { email: 'someone@example.com' }, 16), /12 حرف بس/);
});

test('the rule is said in the number that is in force, not the number the code shipped with', () => {
  assert.equal(passwordRuleText(), PASSWORD_RULE_AR);
  assert.match(passwordRuleText(16), /16 حرف/);
});
