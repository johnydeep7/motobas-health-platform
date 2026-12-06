#!/usr/bin/env bash
# A throwaway PostgreSQL for the integration suite, the same way CI does it (a postgres:16
# service container). Nothing here outlives the run: the container is removed with --rm.
#
#   npm run test:db:up     start it, apply the migrations, print the DATABASE_URL to export
#   npm run test:db:down   remove it
#
# The suite refuses to run against a non-local DATABASE_URL (scripts/assert-test-db.mjs),
# so this is the local default path and the live connection string stays for deliberate checks.
set -euo pipefail

NAME="${TEST_DB_CONTAINER:-motobas-test-db}"
PORT="${TEST_DB_PORT:-55432}"
URL="postgresql://motobas:motobas@localhost:${PORT}/motobas?schema=public"

command -v docker >/dev/null 2>&1 || {
  echo "docker is needed for a throwaway test database; install it, or point DATABASE_URL at any local PostgreSQL and run the migrations yourself." >&2
  exit 1
}

case "${1:-up}" in
  up)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --rm --name "$NAME" \
      -e POSTGRES_USER=motobas -e POSTGRES_PASSWORD=motobas -e POSTGRES_DB=motobas \
      -p "${PORT}:5432" postgres:16 >/dev/null
    for _ in $(seq 1 60); do
      docker exec "$NAME" pg_isready -U motobas -d motobas >/dev/null 2>&1 && break
      sleep 1
    done
    DATABASE_URL="$URL" npx prisma migrate deploy --schema prisma/schema.prisma
    echo
    echo "Throwaway database ready. In this shell:"
    echo "  export DATABASE_URL='$URL'"
    echo "  npm run test:integration:coverage"
    echo "Then remove it with: npm run test:db:down"
    ;;
  down)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    echo "Throwaway test database removed."
    ;;
  *)
    echo "usage: scripts/test-db.sh [up|down]" >&2
    exit 2
    ;;
esac
