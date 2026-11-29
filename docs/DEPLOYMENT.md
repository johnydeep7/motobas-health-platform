# Deployment guide (Docker + automatic TLS)

Status: the Dockerfiles and compose file were written and checked for syntax and for `npm ci` against the lockfile, but **not built or run** (no Docker in the build environment). Do a first deploy on a staging server before pointing real users at it.

## What you need
- A Linux VPS (2 vCPU / 2-4 GB RAM is enough to start), Docker + Docker Compose plugin.
- A domain with an A/AAAA record pointing at the server. Ports 80 and 443 open.
- A WhatsApp/SMS delivery adapter (see "Messaging") or booking OTP will return 503.

## Steps
1. Copy the project to the server. `cp infra/.env.production.example infra/.env.production` and replace every `CHANGE_ME` (generate secrets with `openssl rand -hex 32`). Never commit this file.
2. `docker compose --env-file infra/.env.production -f infra/docker-compose.prod.yml up -d --build`
3. Caddy gets the TLS certificate by itself (Let's Encrypt) on first request. Check `https://YOUR_DOMAIN/api/v1/health`.
4. Create the first platform administrator (one time): `docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production exec -e PLATFORM_ADMIN_EMAIL=you@example.com -e PLATFORM_ADMIN_PASSWORD='a long passphrase' -e PLATFORM_ADMIN_NAME='Your name' api node scripts/create-platform-admin.mjs`
5. Log in at `https://YOUR_DOMAIN/admin`, verify organizations and doctors, then staff use `/staff` or the mobile app.

## How it is wired
- Caddy terminates TLS and sends `/api/*` to the API and everything else to the web app. One domain, so the browser cookies are same-origin.
- Postgres and Redis have no published ports. Only Caddy listens publicly.
- The API container runs `prisma migrate deploy` on start. Keep one API replica while deploying a migration.
- `WEB_ORIGIN` must be exactly `https://YOUR_DOMAIN` (CSRF origin allow-list). `TRUST_PROXY=1` is set because exactly one proxy (Caddy) sits in front.
- The web image bakes `NEXT_PUBLIC_API_BASE_URL` at build time. Changing the domain means rebuilding the web image.

## Mobile app against production
- Build the app with `EXPO_PUBLIC_API_BASE_URL=https://YOUR_DOMAIN/api/v1` (see `apps/mobile/README.md`, EAS build).
- Push notifications: create an EAS project (`eas init`), add its id to `apps/mobile/app.json` under `expo.extra.eas.projectId`, set `PUSH_PROVIDER=expo` on the API. Without the project id the app simply skips push.

## Messaging (WhatsApp / SMS)
`MESSAGING_PROVIDER=webhook` posts `{to,text,channel,kind}` to `MESSAGING_WEBHOOK_URL` with `Authorization: Bearer MESSAGING_WEBHOOK_SECRET`. Write a small adapter that calls your WhatsApp Cloud API (needs a Meta business account and approved templates for OTP) or an Egyptian SMS gateway. No account is connected in this project.

## Public directory page
`/directory` is off by default. Set `PUBLIC_DIRECTORY_ENABLED=true` in `infra/.env.production` and restart the web container; the page, the nav link and the empty states follow that value per request, so no rebuild is needed. Rebuild the web image only if you also want `/directory` in `sitemap.xml` (that file is generated at build). The page shows admin-verified places first; places gathered from public sources also appear, marked «لسه بيتأكد», unless `DIRECTORY_SHOW_UNVERIFIED=false` is set on the API. `NEXT_PUBLIC_SITE_URL` is a build arg for the `sitemap.xml` absolute URLs and the `robots.txt` sitemap line; `robots.txt` also keeps `/admin`, `/staff`, `/provider`, `/manage-booking` and `/book` out of search engines.

## Backups and updates
- `scripts/backup-db.sh` from cron (see OPERATIONS.md), copy off the server, test a restore monthly.
- Update: pull the new code, re-run the `up -d --build` command. Take a backup first.
- Logs: `docker compose ... logs -f api`.
- Monitoring (free): add an UptimeRobot HTTP monitor on https://YOUR_DOMAIN/api/v1/health (50 monitors, 5-minute checks on the free plan). See docs/FREE-STACK.md for the full list of free options and limits.

## Not covered
Autoscaling, a CDN, a managed database, log shipping and alerting. For a start, an uptime monitor on `/api/v1/health` is the minimum.


## رسائل تليجرام (مجانية)
لو ستستخدم بوت تليجرام بدل واتساب: اتبع `docs/TELEGRAM.md`، وضع `MESSAGING_PROVIDER=telegram` و`TELEGRAM_BOT_TOKEN` و`TELEGRAM_BOT_USERNAME` في `.env`، ثم اختر webhook (مع `TELEGRAM_WEBHOOK_SECRET`) أو `TELEGRAM_POLLING=true` لنسخة API واحدة.
