# The project pack: what an AI needs to work on Motobas

Read this page first. It is the entry point to a set of files that describe the whole project, written so that
an AI assistant that has never seen it can understand it and start working without asking its owner anything.

## What this pack is, and what it is not

This pack **describes** the project. It holds no code.

- **What it gives you on its own:** what the product does and for whom, how the repository is laid out, which
  libraries and tools are in use and why, every database table, every API route and who may call it, every web
  route and the journeys through them, how a person is identified and what a role allows, how a change reaches
  production, every environment variable by name, the conventions a change must follow, and an honest list of
  what does not work yet. It also says which parts are deliberately switched off and which have never been
  proven in production, which the code alone cannot tell you.
- **What the repository gives you on its own:** the truth of the code at its current commit. It does not tell
  you why a thing is the way it is, which of several similar code paths is the live one, what is behind a
  feature switch that is currently off, or what has never been tested.
- **Use them together.** Give the AI this pack and the repository. Read this page, then the file that matches
  the work at hand.
- **When the two disagree, the code wins on behaviour.** Then re-derive the affected part of the pack and say
  that you did. A pack that is silently out of date is worse than no pack, so the next section gives the
  commands that detect it.

The product, in one sentence: Motobas is an Arabic-first health directory and clinic booking site and app for
Mutubas district in Kafr El-Sheikh, Egypt. A patient finds a place, books an appointment without creating an
account, and tracks their turn; a clinic manages its page, hours, services and bookings from one staff screen;
the owner runs the whole platform from an admin panel.

## Where this pack was generated from, and when

- Repository: `johnydeep7/motobas-health-platform`, commit `0ade383` (2026-12-13), the state of `main` when this
  page was written.
- Read from the tree: `prisma/schema.prisma`, `prisma/migrations/`, every controller in `apps/api/src`, every
  page in `apps/web/app`, the `package.json` of each workspace, `.github/workflows/`, `render.yaml`, `scripts/`.
- Read from the live service on 2026-12-13 between 13:53 and 13:56 UTC: `/healthz`, `/api/v1/health`,
  `/api/v1/public/homepage`, `/api/v1/public/features`, `/api/v1/bookings/otp/config`, `/api/v1/directory/places`,
  `/sitemap.xml`, the GitHub Actions workflow states and the check runs on the last three commits.
- Read from the older documents in `docs/` and `architecture/`, which are named where they are the source.

### How to tell this pack has gone stale

Each number below was true at the commit above. Run the commands from the repository root. If a number moved,
the part of the pack that describes it needs the same edit in the same change.

| What | At this commit |
|---|---|
| Prisma models | 58 |
| tables created by the migrations | 58 |
| foreign keys declared in the migrations | 55 |
| API route decorators in the controllers | 247 |
| web pages, plus one route handler (`healthz`) | 25 and 1 |
| workflow files under `.github/workflows` | 13 |

```bash
grep -c '^model ' prisma/schema.prisma
grep -rho 'CREATE TABLE [^(]*' prisma/migrations | sed 's/CREATE TABLE //;s/"//g' | sort -u | wc -l
grep -rho 'CONSTRAINT "[a-z_]*_fkey"' prisma/migrations | sort -u | wc -l
grep -rhoE '@(Get|Post|Put|Patch|Delete)\(' apps/api/src --include=*.controller.ts | wc -l
find apps/web/app -name page.tsx | wc -l; find apps/web/app -name route.ts | wc -l
ls .github/workflows | wc -l
```

## 1. The product in one page

**What it is.** A directory of the health places in Mutubas (مطوبس) and its villages, and a booking system for
the places that publish bookable services. It is not a marketplace and it does not take a fee from a patient.

**Who uses it, and what each can do.**

- **Patient.** No account, no password, no app install required. Opens the site or the app, searches by
  speciality, place name or test, or browses the directory by village; opens a place page (address, phone,
  WhatsApp, directions, hours, services with prices, photos, offers); picks a free slot and books with a name
  and a phone number. The booking returns a public reference (like `MTB-C9A807A2F0`) and a manage token. With
  those two the patient follows the booking, sees their position in the day's queue, reschedules or cancels
  until a cutoff before the visit, and can erase their own booking. They can also turn on browser reminders for
  the appointment. `apps/web/app/book` and `apps/web/app/manage-booking` are these two screens.
- **Clinic staff.** One login for five roles: OWNER, MANAGER, DOCTOR, RECEPTION, STAFF. At `/staff` they see the
  day's list, check a patient in, mark a visit complete or a no-show, take a booking by phone, edit their
  page, hours, services, prices, offers and photos, read reports, and receive the bell notifications. A staff
  member tied to one branch sees only that branch. A doctor has a smaller screen at `/staff/me` for their own
  hours, slots and profile.
- **Platform owner (admin).** A separate identity from any clinic account, at `/admin` and `/admin/manage`, with
  TOTP available. Approves facilities, branches, services, doctors and directory claims; edits or hides any
  directory place; manages every organization, branch, service, doctor, specialty, village and user; reads
  analytics, audit log, reports, the message inbox and the automation status; edits the home page copy and
  section order; flips feature switches; runs announcements and ad spaces.

**Constraints that shape every decision.**

- **Arabic is the product language.** Every user-facing string in the API, the site and the app is Arabic.
  Engineering documents are English. Search folds Arabic spelling variants so «اسنان» and «أسنان» find the same
  place.
- **Mobile first.** The reference width for design checks is 390 px. The clinic screens are used on a phone at
  a reception desk.
- **Free tier only.** Render, Neon, Expo and GitHub Actions free plans. No paid service is used and none may be
  added without the owner approving the cost first. This is why there is one merged service, no Redis, no file
  storage (photos are stored in the database) and no paid SMS or WhatsApp channel.
- **A price is a promise, and a figure is a measurement.** No number on a page is invented: every figure is
  counted at load, a paid position is labelled «إعلان» or «مميز», and an offer shows a price line only when both
  of its prices exist. This is enforced in code and covered by tests, not a style preference.
- **Patient health data is sensitive** under Egyptian law 151/2020. It is never put in a fixture, a log line, a
  screenshot or a support message. Legal review of the consent and privacy text is still outstanding.

## What is in the pack

| File | What question it answers |
|---|---|
| `PROJECT-PACK.md` (this page) | What the product is, who uses it, what the pack is, and how to tell it is stale. |
| `project-pack/02-repository-and-stack.md` | How the monorepo is laid out, which way dependencies run, and how the pieces run in production and in development. |
| `project-pack/03-toolchain.md` | Every library and tool in use with its pinned version, one line on why it is there, and the commands to install, run, test, build and typecheck each app. |
| `project-pack/04-data-model.md` | Every table: what it holds and what it links to. The authoritative list is `architecture/data-model-v1.md`; this file says how to read it and what its invariants are. |
| `project-pack/05-api.md` | Every API route: method, path, who may call it, and what it is for. Also the conventions every route follows. |
| `project-pack/06-web-routes-and-journeys.md` | Every web route, and the four real journeys end to end: patient booking, staff check-in, clinic registration and approval, admin panel. |
| `project-pack/07-auth-and-roles.md` | How a patient is identified without an account, how staff and admin sessions work, what each role may do, and what the OTP switch does today. |
| `project-pack/08-deployment-and-operations.md` | How a change reaches production, the rollback path, the health endpoints, the backup, the keep-awake window, and the background runners. |
| `project-pack/09-configuration.md` | Every environment variable by name, what it is for, and which service needs it. Names only, never values. |
| `project-pack/10-conventions.md` | The rules a change must follow: testing, Arabic copy, labels on paid positions, no fabricated figures, migrations, and the one push that cannot be made with the automation token. |
| `project-pack/11-gaps-and-roadmap.md` | What does not work yet, what has never been proven, what is deliberately off, and the order the owner agreed for what comes next. |
| `project-pack/12-scaling-costs.md` | What the project costs today, at 10 clinics, at 50 and at 200, which limit breaks first at each step, what stays free and what cannot — every price read from the provider's own page on 27 December 2026, with the link. |

## How to use it

- **Starting fresh on the project:** this page, then `02`, `04`, `05`, `06`. That is enough to answer most
  questions about how the product works.
- **Changing a screen or a flow:** `06`, then `10`, then the code.
- **Changing the database:** `04`, then the migration rules in `10`. Migrations are append-only.
- **Adding or changing an endpoint:** `05`, then `07` for who may call it, then `10`.
- **Shipping or debugging production:** `08`, then `09`.
- **Deciding what to build next:** `11`, and nothing from it is approved until the owner says so.

**مفاتيح الميزات:** الجدول الكامل لكل مفتاح (اسمه في اللوحة، حالته الافتراضية، المرحلة اللي بيفتح فيها، واللي بيعمله) في `docs/project-pack/13-feature-switches.md`.
