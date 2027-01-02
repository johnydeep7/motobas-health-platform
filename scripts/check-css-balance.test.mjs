// The checker exists because a stylesheet with an unclosed block went green through every gate: the page rendered,
// the suites passed, and the CSS was inside a media query almost nobody matched. A check like that is only worth
// having while it still fails on the shape it was written for, so these four cases are the contract: two files it
// must refuse, two it must leave alone. Each case writes its own stylesheet, so nothing here depends on the repo.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CHECKER = fileURLToPath(new URL('./check-css-balance.mjs', import.meta.url));

function run(css) {
  const dir = mkdtempSync(join(tmpdir(), 'css-balance-'));
  try {
    writeFileSync(join(dir, 'sample.css'), css);
    const result = spawnSync(process.execPath, [CHECKER, dir], { encoding: 'utf8' });
    return { code: result.status, out: result.stdout, err: result.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a stylesheet whose braces balance passes', () => {
  const result = run('.a { color: red; }\n.b { color: blue; }\n');
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /balance/i);
});

test('a block that is never closed fails and names the line it was opened on', () => {
  // Line 2 is the @media: the line the message must point at, not the end of the file.
  const result = run('.a { color: red; }\n@media (prefers-reduced-motion: reduce) {\n.b { animation: none; }\n');
  assert.equal(result.code, 1);
  assert.match(result.err, /sample\.css:2\b/);
  assert.match(result.err, /never closed/);
});

test('braces inside an unquoted url() are not counted', () => {
  const result = run('.a { background: url(data:image/svg+xml,<svg>{x}</svg>); }\n');
  assert.equal(result.code, 0, result.err);
});

test('a brace inside a string is not counted', () => {
  const result = run('.a { content: "}"; }\n.b { content: "}"; }\n');
  assert.equal(result.code, 0, result.err);
});
