// One-off: take the bare-digest visitor addresses out of directory_claims.ip_hash.
//
// Before the claim form was keyed, «أنا صاحب المكان» stored the visitor address as a plain SHA-256 of it. An IPv4
// address has about four billion values, so those values are the address to anyone holding this table. They cannot be
// re-keyed (the salt was not there when they were written, and the address itself is not stored anywhere), so the
// choice is to leave the address in the table or take it out. The column only ever existed to spot one sender claiming
// many places, and the claims it holds have already been decided, so it comes out.
//
// What is touched: values of 64 hex characters, which is what the bare digest was. The keyed helper writes 32, and the
// clinic sign-up writes the same column through it, so keyed rows are left exactly as they are.
//
// Run it with the connection string of the database you mean (it prints the number of rows it cleared, read back from
// RETURNING rather than counted afterwards, so the number in the log is the number that happened):
//
//   DATABASE_URL=... node scripts/null-unkeyed-claim-ip-hashes.mjs --dry-run   # how many rows it would clear
//   DATABASE_URL=... node scripts/null-unkeyed-claim-ip-hashes.mjs             # clear them
//
// Running it twice is harmless: the second run finds nothing to clear.
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required: this is a one-off against one database, not a migration.');
  process.exit(1);
}
const dryRun = process.argv.includes('--dry-run');
const BARE = `length(ip_hash) = 64`;

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  if (dryRun) {
    const { rows } = await client.query(`SELECT count(*)::int AS rows FROM directory_claims WHERE ${BARE}`);
    console.log(`would clear ${rows[0].rows} row(s) with a bare digest in directory_claims.ip_hash`);
  } else {
    const { rows } = await client.query(
      `WITH cleared AS (UPDATE directory_claims SET ip_hash = '' WHERE ${BARE} RETURNING id)
       SELECT count(*)::int AS rows FROM cleared`,
    );
    console.log(`cleared ${rows[0].rows} row(s) with a bare digest in directory_claims.ip_hash`);
    const { rows: after } = await client.query(
      `SELECT count(*) FILTER (WHERE ${BARE})::int AS bare,
              count(*) FILTER (WHERE ip_hash <> '')::int AS kept
       FROM directory_claims`,
    );
    console.log(`after: ${after[0].bare} bare digest(s) left, ${after[0].kept} keyed value(s) kept`);
  }
} finally {
  await client.end();
}
