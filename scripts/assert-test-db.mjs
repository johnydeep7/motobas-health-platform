// The integration suite creates organizations, doctors, bookings, users and analytics rows,
// so it must never run against the live database. CI points DATABASE_URL at its own Postgres
// service; a local run points it at a throwaway one (scripts/test-db.sh). Anything else is a
// mistake, so this stops before the first test file loads.
// ALLOW_LIVE_TEST_DB=1 is the deliberate escape hatch for a live check someone actually wants.

/** Only a plain hostname can be reported back, so nothing else from the URL is echoed. */
const HOSTNAME = /^[a-z0-9]([a-z0-9.-]{0,251})$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const url = process.env.DATABASE_URL;
if (!url) {
  fail('DATABASE_URL is not set. Start a throwaway database with `npm run test:db:up` and export the URL it prints.');
}

let host = '';
try {
  host = new URL(url).hostname.toLowerCase();
} catch {
  fail('DATABASE_URL is not a valid connection string, so the suite cannot tell which database it would write to.');
}

if (LOCAL_HOSTS.has(host)) process.exit(0);
if (process.env.ALLOW_LIVE_TEST_DB === '1') process.exit(0);

const shown = HOSTNAME.test(host) ? host : 'the configured database host';
fail(
  `Refusing to run the integration suite against ${shown}: the suite writes real rows into whatever database DATABASE_URL names.\n` +
    'Use `npm run test:db:up` for a throwaway database, or set ALLOW_LIVE_TEST_DB=1 when you mean to test the live one on purpose.',
);
