#!/usr/bin/env node
// Applies pending Prisma migrations before the API starts taking traffic.
//
// Why this exists instead of calling the Prisma CLI directly: a connection string that
// arrives from a dashboard or a secret store can carry a leading newline or surrounding
// quotes from a paste. `pg` tolerates that, so the app connects fine, while Prisma rejects
// it with "P1013 ... the scheme is not recognized" and the deploy dies for a reason that
// looks nothing like the actual cause. This trims the value and fails with a message that
// names the problem when the value still is not a postgres URL.
import { spawnSync } from 'node:child_process';

function cleanConnectionString(raw) {
  let value = (raw ?? '').trim();
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      value = value.slice(1, -1).trim();
    }
  }
  return value;
}

const url = cleanConnectionString(process.env.DATABASE_URL);

if (!/^postgres(ql)?:\/\//.test(url)) {
  const shape = url.length === 0 ? 'empty' : `length ${url.length}, starts with ${JSON.stringify(url.slice(0, 1))}`;
  console.error(`DATABASE_URL is not a postgres connection string (${shape}). It must start with postgresql:// or postgres://.`);
  process.exit(1);
}

console.log('Applying pending migrations before the service starts.');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(npx, ['--no-install', 'prisma', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});

if (result.error) {
  console.error(`Could not run the Prisma CLI: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
