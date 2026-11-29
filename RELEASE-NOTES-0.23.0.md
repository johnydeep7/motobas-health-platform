# 0.23.0

## Security upgrades
- next 15.5.9 -> 16.4.6: clears the postcss advisories (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849). No config changes were needed.
- prisma + @prisma/client 6.19.0 -> 7.10.1 with a pinned override of effect to 3.22.5 (fixes GHSA-7589-6fvf-x4pw; @prisma/config pins effect 3.20.0, so the override is in the root package.json).
- `npm audit --omit=dev` now reports 0 vulnerabilities.

## Prisma 7 migration
- New `prisma.config.ts` at the repo root (datasource url moved out of the schema, per Prisma 7).
- Schema generator is now `prisma-client` emitting to `apps/api/src/generated/prisma`.
- `PrismaService` and the integration tests construct the client through `@prisma/adapter-pg` with the pool session timezone forced to UTC. This matters: the pg adapter serializes DateTime as offset-less UTC strings, so a non-UTC database session would silently shift every stored instant.

## Verified
- `npm audit --omit=dev`: 0 vulnerabilities.
- Typecheck: api, web, mobile all pass.
- Integration tests: 70/70 pass (PostgreSQL + Redis, OTP off).
- Web `next build` passes on Next 16.
- Chrome e2e of the main flows (search, booking + OTP, manage-booking move/cancel, staff confirm, owner payments screen, admin payment switch, admin directory) passes with no console errors and no horizontal overflow at 360px.

## Still not run
- Docker / docker compose: no Docker or Podman in this environment; compose remains untested.
- Real Telegram, real Paymob (not even its sandbox), real money, refunds, push to a device, native Android/iOS runs.
- Legal/tax review and an independent security review remain open.
