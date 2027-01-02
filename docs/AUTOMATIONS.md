# Automations

What the platform does on its own, what it needs to be able to do it, and where to see whether it is working.
Everything here runs inside the API or on GitHub's free runners: no paid service, no extra server.

## What runs

| What | When | Where | Notes |
| --- | --- | --- | --- |
| Booking expiry | every 5 minutes | `BookingExpiryJob` | Expires stale pending requests and cancels unpaid online bookings. |
| Notification queue | every 30 seconds | `OutboxDispatcher` | Queues one reminder per confirmed booking, then sends what is queued. |
| Appointment reminder | 24h before the visit | `OutboxDispatcher.enqueueReminders` | A booking made less than `REMINDER_MIN_AGE_HOURS` (default 3) ago is skipped: the patient just got the confirmation. |
| New-booking push to the clinic | on booking | `OutboxDispatcher.pushToStaff` | Expo Push, free. Reaches staff phones that signed in to the app. |
| Daily digest | on a 10-minute cadence, first tick ~20s after boot | `AutomationJobs` | Saves the day that ended. Idempotent, so a sleeping free server catches up instead of losing the day. |
| Data retention | every 6 hours, first pass ~5 min after boot | `RetentionJobs` | Counts the three periods the published privacy policy states: bookings, visit notes and attachments past 24 months; contact and partner messages and «طلبات الاستلام» past 12 months from the last reply, or from arrival when nobody replied; accounts past 90 days from the last end of access (a revocation or a facility suspension). Deletes only with `RETENTION_DELETE_ENABLED=true`. A booking with a payment, a dental case or a physio plan is never deleted; an account that is also a patient's own is counted as `held-patient` and never deleted; a suspension with no date is counted as `held-owner`. Removing an account removes the login only, never the facility. See `docs/OPERATIONS.md`. |
| Nightly database backup | 02:00 UTC (04:00 Cairo) | `.github/workflows/backup-db.yml` | Custom-format dump kept as a private artifact for 30 days. |
| Uptime and database check | every 5 minutes | UptimeRobot → `/api/v1/health` | The health endpoint runs `SELECT 1`, so a database outage fails the check too. |

## Where to see it

Admin panel (`/admin`) → **حالة الأتمتة والتقرير اليومي**. It shows:

- whether patient messaging and mobile push can actually deliver, and why not;
- the notification queue: waiting, retrying, sent, failed, and the last errors;
- reminders due in the next 24 hours;
- the last run of each background job and whether it succeeded;
- alerts (no channel configured, failed messages, no registered devices, missing digest);
- the digest of any day, with bookings, visits, no-shows, new places, new clinics, new patients and the busiest clinics.

The same data is available to an admin session at `GET /api/v1/platform-admin/automation/status`,
`/digest?date=YYYY-MM-DD` and `/digests?limit=7`.

## Turning on patient messages

Nothing is sent to a patient until a channel is configured. Without one, queued messages are marked
`NO_CHANNEL` once (instead of retrying six times) and the panel says so. Two free options:

1. **Telegram bot** (`MESSAGING_PROVIDER=telegram`): create a bot with BotFather, set `TELEGRAM_BOT_TOKEN`,
   and a patient who starts the bot is linked by phone number (`docs/TELEGRAM.md`).
2. **Your own gateway** (`MESSAGING_PROVIDER=webhook`): point `MESSAGING_WEBHOOK_URL` at an adapter that speaks
   the WhatsApp Cloud API or an SMS provider, with `MESSAGING_WEBHOOK_SECRET` as a bearer token.

Until then, the staff panel has a **واتساب للمريض** button on every pending and confirmed booking: one tap opens
WhatsApp with the reminder already written, which is how most local clinics already work.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `MESSAGING_PROVIDER` | `none` in production | `none`, `console` (dev only), `telegram`, `webhook`. |
| `WHATSAPP_ENABLED` | `false` | `true` sends patient messages on WhatsApp instead. Off means every patient message is held in the queue as «مشتبك», with no network call. See `docs/WHATSAPP.md`. |
| `PUSH_PROVIDER` | `expo` | `expo` (free), `none`, `console` (dev only). |
| `EXPO_ACCESS_TOKEN` | unset | Optional, only if Expo push security is enabled. |
| `REMINDER_HOURS` | `24` | How far ahead a reminder is queued. |
| `REMINDER_MIN_AGE_HOURS` | `3` | Bookings younger than this do not get a reminder. |
| `OUTBOX_INTERVAL_MS` | `300000` | Queue pass interval (5 min: a faster pass keeps the free Neon compute awake). New bookings still dispatch at once through `kick()`. |
| `WAITLIST_INTERVAL_MS` | `300000` | Waitlist expiry sweep interval (5 min, same reason). |
| `AUTOMATION_INTERVAL_MS` | `600000` | Daily digest check interval. |
| `AUTOMATION_BOOT_DELAY_MS` | `20000` | First digest check after the process starts. |
| `DISABLE_OUTBOX_DISPATCHER`, `DISABLE_BOOKING_EXPIRY_JOB`, `DISABLE_AUTOMATION_JOBS` | unset | Switch a job off (tests use these). |
| `RETENTION_DELETE_ENABLED` | unset | `true` opens the delete side of the retention job, for all three periods. Anything else keeps it counting only. |
| `RETENTION_INTERVAL_MS` | `21600000` | Retention pass interval (6 hours). |
| `RETENTION_BOOT_DELAY_MS` | `300000` | First retention pass after the process starts. |
| `RETENTION_BATCH_SIZE` | `200` | Rows deleted per batch, for each of the three periods. |
| `RETENTION_MAX_BATCHES` | `20` | Batches per retention pass. |
| `DISABLE_RETENTION_JOB` | unset | Switch the retention job off (tests use this). |

## Checking it by hand

```bash
# one pass of the queue in a dev shell
MESSAGING_PROVIDER=console npm run dev:api

# the digest job is idempotent: it saves the previous Cairo day once and says so in the heartbeat
# the site and the API are one Render service, so this is the merged host; the old motobas-api host is suspended
curl -s -H "authorization: Bearer $ADMIN_TOKEN" \
  https://motobas-web.onrender.com/api/v1/platform-admin/automation/status | jq .jobs
```
