# 0.44.0 — the policies are real, and Google can find the site

The privacy page was a five-line draft that called itself a draft, and there was no terms page at all.
Both are now written for what this platform actually is: a directory of medical places in Mutubas and a
booking form that stores a name, a phone number and an appointment, under Egypt's Personal Data
Protection Law 151 of 2020.

## What a reader gets

- `/privacy` — what is collected (booking name/phone/service/slot/status, staff accounts, payment amount
  and status, the network address used for rate limits, cookieless visit counts), what is never collected
  (national ID, medical history, test results, no patient account and no password), why, the legal basis,
  who sees it (the clinic, platform support under an audit log, named categories of providers), that the
  data is stored outside Egypt, how long it is kept (24 months after the appointment, 30 days of daily
  backups), every right under the law, the 30-day answer on access/correction/deletion, security, children,
  and how to complain to the Personal Data Protection Centre.
- `/terms` — what the service is and is not (not a clinic, not medical advice, not for emergencies; the
  ambulance number 123 is on the page), the booking is a request until the clinic confirms it, it is free
  for the patient, price and payment rules, how directory information is gathered and what "verified"
  means, clinic obligations, the review rules for when reviews exist, prohibited use, staff accounts,
  limits of liability, changes, and Egyptian law.
- Both pages share one shell (`LegalDoc`) and cross-link each other. The home footer now links the terms
  next to the privacy page, both are in the sitemap, and both are counted as public pages.

## Verification

- New test file `apps/web/test/routes/public-legal.test.tsx` (7 tests): the law reference, the retention
  period, that card data never reaches the server, the deletion request, the emergency number, that the
  old draft wording is gone, the canonical links and that both pages are in the sitemap.
- Web suite 331 tests green, web typecheck clean.
- Live pages checked in the deployed site after this shipped.

## Not in this change

- Lawyer review is still open (docs/LEGAL-COMPLIANCE-CHECKLIST.md). The pages state the platform's actual
  practices; the retention period and the operator's identity are the owner's to confirm.
- Consent capture at booking is still not built (the checklist item), so the policy does not claim one.
