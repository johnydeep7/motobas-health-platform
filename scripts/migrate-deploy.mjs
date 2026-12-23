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
  // Nothing derived from the value is printed. A deploy log is read more widely than the secret itself, and the shape
  // of the value (its length, its first character) is a property of the secret: SonarQube's S8689 flagged the earlier
  // version of this line for exactly that. The message below is static and still names every cause this check exists
  // to catch, so the operator keeps the diagnosis without the disclosure.
  console.error(
    'DATABASE_URL is not a postgres connection string. It must start with postgresql:// or postgres://. ' +
      'Check the value set on the service for a leading newline or space, surrounding quotes, a missing scheme, ' +
      'or a variable that was never set.',
  );
  process.exit(1);
}

// Prisma's migrate takes a session-level advisory lock, which a pooled (pgbouncer) Neon connection cannot hold:
// it fails with P1002 after 10 seconds. The migration therefore uses the direct host (no "-pooler" in the name);
// the running API keeps the pooled URL. DIRECT_DATABASE_URL overrides this if it is ever set.
const direct = (process.env.DIRECT_DATABASE_URL ?? '').trim() || url.replace(/(@[^/:?]*?)-pooler(\.)/, '$1$2');
console.log(
  direct === url
    ? 'Applying pending migrations before the service starts.'
    : 'Applying pending migrations (direct connection) before the service starts.',
);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(npx, ['--no-install', 'prisma', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: direct },
});

if (result.error) {
  console.error(`Could not run the Prisma CLI: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
