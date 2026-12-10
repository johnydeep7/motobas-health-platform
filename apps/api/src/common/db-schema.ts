/**
 * Raw SQL has to name the schema itself.
 *
 * Prisma qualifies the tables in the queries it generates, so the typed client works whatever a session's
 * search_path happens to be. Raw statements are sent exactly as written, so an unqualified table name only
 * resolves when the session's search_path points at the app schema. The pooled Neon endpoint the API runs on does
 * not: it starts every session with an empty search_path (docs/OPERATIONS.md, "Pooled connections"). On that
 * connection `SELECT ... FROM availability_slots` answers 42P01 while every Prisma model query on the same
 * connection keeps working, which is how a patient choosing an open time slot got a 500: the slot allocation is a
 * single raw UPDATE, so the timed booking path failed while requested bookings and staff phone bookings went
 * through. `sqlTable('availability_slots')` renders `"public"."availability_slots"`, and that resolves on a pooled
 * connection, a direct connection and a local database alike.
 *
 * prisma/schema.prisma declares no `schemas`, so every table lives in `public`. The integration test
 * apps/api/test/pooled-schema.integration.test.mjs runs the API against sessions with an empty search_path, so a
 * raw statement that forgets this helper fails there instead of in production.
 */
export const APP_SCHEMA = 'public';

/** One table name, quoted and schema-qualified, for a raw SQL statement. */
export function sqlTable(name: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`sqlTable() takes a plain table name, got: ${name}`);
  return `"${APP_SCHEMA}"."${name}"`;
}
