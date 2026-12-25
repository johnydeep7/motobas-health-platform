# The data model

**The authoritative list of tables is `architecture/data-model-v1.md`.** It holds one entry per table: the real
PostgreSQL name, the Prisma model name where it differs, what the table holds, and what it links to. Read it
there and do not re-derive it. This file says how that document is organised, which invariants matter when you
touch it, and how to keep it true.

Counts at the commit this pack was generated from: **57 models in `prisma/schema.prisma`, 57 tables created by
37 migrations, 55 foreign keys declared in the migrations.** `architecture/data-model-v1.md` was generated on
2026-12-13 at commit `ee759634` and updated in the same change as this pack to add `homepage_settings`, which
landed in #102 after it was first written.

## How the document is organised

| Group | Tables | What it covers |
|---|---|---|
| Identity and access | 11 | `users` (staff, owners, managers, doctors), their sessions and refresh tokens, `patient_profiles`, `phone_verifications`, the platform administrator and his sessions, recovery codes, login challenges, device tokens, `organization_memberships`. |
| Geography | 3 | `governorates` → `districts` → `villages`. A facility sits at a village. |
| Facilities | 7 | `organizations`, `branches`, `branch_hours`, `branch_photos`, `facility_items`, `facility_offers`, `facility_submissions`. |
| Doctors, services and scheduling | 9 | `doctor_profiles`, `specialties`, `doctor_specialties`, `doctor_organization_links`, `medical_services`, `branch_services`, `schedule_rules`, `schedule_exceptions`, `availability_slots`. |
| Booking and payment | 6 | `bookings`, `booking_events`, `booking_consents`, `patient_push_subscriptions`, `payments`, `payment_accounts`. |
| Directory | 3 | `directory_listings`, `directory_listing_hours`, `directory_claims`. |
| Notifications and messages | 8 | `notification_outbox`, `notification_logs`, `staff_notifications`, `staff_notification_reads`, `device_tokens`, `consent_records`, `telegram_links`, `inbound_messages`. |
| Admin, analytics and audit | 15 | `platform_admin_push_subscriptions`, `security_events`, `audit_logs`, `analytics_events`, `announcements`, `rate_limit_counters`, `site_contact_settings`, `site_nav_settings`, `site_appearance_settings`, `report_settings`, `plan_settings`, `clinic_plan_settings`, `ad_slots`, `feature_switches`, `homepage_settings`. |

## Invariants that matter when you change the schema

- **A booking points at a slot through a composite, service-aware key.** A booking cannot reference a slot that
  belongs to a different branch service. `architecture/booking-transaction-design-v1.md` explains the capacity
  allocation: the slot is taken with a conditional `UPDATE ... WHERE booked_count < capacity` inside the same
  transaction as the booking, its event and its outbox row.
- **`availability_slots.slot_key` makes slot generation idempotent.** Running the generator twice for the same
  day cannot double the inventory. `availability_slots` is the live inventory, not an optional extra.
- **A patient is not a user.** There is no patient login. A booking carries its own name and phone snapshot,
  and `patient_profiles` is an optional record behind a booking, not an account. Do not add a password path for
  patients without the owner deciding it.
- **Nothing is published until the owner approves it.** `facility_submissions` holds what a facility proposed;
  approving copies the values into the live tables, and that copy is the only path that publishes.
- **Settings rows are nullable on purpose.** `homepage_settings`, `site_contact_settings`, `plan_settings`,
  `clinic_plan_settings` and the feature switches read a missing row or a cleared column as the default in code,
  so the page still renders on a fresh database and after a rollback. `plan_settings` holds the trial length
  (a null reads as 28 days) and whether the plan prices may show on the site (a null reads as no);
  `clinic_plan_settings` holds one row per level — its Arabic name, its lines and its monthly price — and a null
  price is «غير محدد», never a number nobody set.
- **Photos live in the database** (`branch_photos`), because the free hosting has no file storage. The public
  page reads them from a cacheable endpoint.
- **Every status change goes through the state machine** in `apps/api/src/booking/booking.state.ts`, not through
  a bare update. The allowed transitions are PENDING → CONFIRMED/CANCELLED/EXPIRED/REJECTED, CONFIRMED →
  CONFIRMED (reschedule)/CHECKED_IN/CANCELLED/NO_SHOW/COMPLETED, CHECKED_IN → COMPLETED/NO_SHOW, and the four
  terminal states move nowhere.
- **Migrations are append-only.** Never edit an applied migration; add a new one. Every migration so far is
  additive: new tables, new nullable columns, new indexes. A deploy that needs a backfill is a different kind of
  change and needs its own plan.

## Keeping the table list true

`architecture/data-model-v1.md` states its own staleness check. From the repository root:

```bash
grep -c '^model ' prisma/schema.prisma                                     # 57
grep -rho 'CREATE TABLE [^(]*' prisma/migrations | sed 's/CREATE TABLE //;s/"//g' | sort -u | wc -l   # 57
grep -rho 'CONSTRAINT "[a-z_]*_fkey"' prisma/migrations | sort -u | wc -l  # 55
```

If one of them moves, the same change must add or remove the matching entry in that document. The last section
of that document lists the errors of the version it replaced (14 tables that were never built, 35 real tables
it never mentioned, and `availability_slots` described as optional). Do not reintroduce them.

## Where the data actually comes from

- **Directory places** (119 today) were gathered from public sources and are stored in `directory_listings`.
  They are marked confirmed on the owner's word, not by calling each place; 59 of them have no phone number.
  A listing can be hidden from the site and app without being deleted.
- **Bookable places** are a much smaller set: an `organization` with a `VERIFIED` state, an active `branch`, and
  at least one active `branch_service`. On 2026-12-13 the public API returned 3 bookable branches.
- **Figures on the home page** are counted at load from these tables: places, villages, published phones, and
  bookings this month only above a minimum the owner sets (see `09-configuration.md` for the switches and
  `10-conventions.md` for the rule that no figure is invented).
