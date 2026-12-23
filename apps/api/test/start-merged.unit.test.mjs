import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

test('merged startup overrides the Blueprint API URL for Next at runtime', async (t) => {
  const bin = await mkdtemp(join(tmpdir(), 'merged-start-'));
  t.after(() => rm(bin, { recursive: true, force: true }));
  await writeFile(
    join(bin, 'node'),
    `#!/bin/sh
case "$*" in
  *apps/api/dist/main.js*) printf 'api:%s:%s\\n' "$API_HOST" "$API_PORT" ;;
  *scripts/wait-for-url.mjs*) printf 'wait:%s\\n' "$2" ;;
  *next\\ start*) printf 'next:%s\\n' "$API_INTERNAL_URL" ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o700 },
  );
  const { stdout } = await exec('sh', ['scripts/start-merged.sh'], {
    cwd: new URL('../../../', import.meta.url),
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      API_PORT: '4000',
      PORT: '10000',
      API_INTERNAL_URL: 'https://legacy-api.invalid',
    },
  });
  assert.deepEqual(stdout.trim().split('\n').sort(), [
    'api:127.0.0.1:4000',
    'next:http://127.0.0.1:4000',
    'wait:http://127.0.0.1:4000/api/v1/health',
  ]);
});
