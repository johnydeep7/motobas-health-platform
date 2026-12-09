#!/usr/bin/env bash
# A throwaway PostgreSQL for the integration suite. Nothing here outlives the run.
#
#   npm run test:db:up     start it, apply the migrations, print the DATABASE_URL to export
#   npm run test:db:down   remove it
#
# Docker is the preferred path because it matches CI's postgres:16 service container. Machines
# without a running docker daemon fall back to a real PostgreSQL started by
# scripts/test-db-embedded.mjs, so the suite can still run there.
#
# The suite refuses to run against a non-local DATABASE_URL (scripts/assert-test-db.mjs),
# so this is the local default path and the live connection string stays for deliberate checks.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="${TEST_DB_CONTAINER:-motobas-test-db}"
PORT="${TEST_DB_PORT:-55432}"
URL="postgresql://motobas:motobas@127.0.0.1:${PORT}/motobas?schema=public"

docker_ready() {
  command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1
}

migrate() {
  local prisma_bin="$ROOT/node_modules/.bin/prisma"
  if [[ ! -x "$prisma_bin" ]]; then
    prisma_bin="$ROOT/apps/api/node_modules/.bin/prisma"
  fi
  if [[ ! -x "$prisma_bin" ]]; then
    echo "prisma CLI not found under node_modules; run npm ci first" >&2
    exit 1
  fi
  DATABASE_URL="$URL" "$prisma_bin" migrate deploy --schema "$ROOT/prisma/schema.prisma"
}

case "${1:-up}" in
  up)
    if docker_ready; then
      echo "using docker (postgres:16), the same image CI runs"
      docker rm -f "$NAME" >/dev/null 2>&1 || true
      docker run -d --rm --name "$NAME" \
        -e POSTGRES_USER=motobas -e POSTGRES_PASSWORD=motobas -e POSTGRES_DB=motobas \
        -p "${PORT}:5432" postgres:16 >/dev/null
      for _ in $(seq 1 60); do
        docker exec "$NAME" pg_isready -U motobas -d motobas >/dev/null 2>&1 && break
        sleep 1
      done
    else
      echo "docker is not available here; starting a throwaway PostgreSQL with embedded-postgres instead"
      node scripts/test-db-embedded.mjs up
    fi
    migrate
    echo
    echo "Throwaway database ready. In this shell:"
    echo "  export DATABASE_URL='$URL'"
    echo "  npm run test:integration:coverage"
    echo "Then remove it with: npm run test:db:down"
    ;;
  down)
    if docker_ready; then docker rm -f "$NAME" >/dev/null 2>&1 || true; fi
    node scripts/test-db-embedded.mjs down
    ;;
  *)
    echo "usage: scripts/test-db.sh [up|down]" >&2
    exit 2
    ;;
esac
