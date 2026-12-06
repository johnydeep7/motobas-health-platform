// The integration suite creates organizations, doctors, bookings, users and analytics rows,
// so it must never run against the live database. CI points DATABASE_URL at its own Postgres
// service; a local run points it at a throwaway one (scripts/test-db.sh). Anything else is a
// mistake, so this stops before the first test file loads.
// ALLOW_LIVE_TEST_DB=1 is the deliberate escape hatch for a live check someone actually wants.
const url = process.env.DATABASE_URL;

if (!url) {
  console.error('DATABASE_URL is not set. Start a throwaway database with `npm run test:db:up` and export the URL it prints.');
  process.exit(1);
}

let host = '';
try {
  host = new URL(url).hostname;
} catch {
  console.error('DATABASE_URL is not a valid connection string, so the suite cannot tell which database it would write to.');
  process.exit(1);
}

const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
if (!isLocal && process.env.ALLOW_LIVE_TEST_DB !== '1') {
  console.error(
    `Refusing to run the integration suite against ${host}: the suite writes real rows into whatever database DATABASE_URL names.\n` +
      'Use `npm run test:db:up` for a throwaway database, or set ALLOW_LIVE_TEST_DB=1 when you mean to test the live one on purpose.',
  );
  process.exit(1);
}
