# Payments: cash at the clinic (default) or online

## What the patient sees
- Every booking defaults to **cash at the clinic**. Nothing changes for clinics that do nothing.
- **Online** shows up only for a service when all three are true: a payment provider is configured on the server, the clinic owner or manager turned it on for that service, and the price was verified (`priceVerifiedAt`).
- After booking online, the confirmation screen shows the booking reference and a "pay now" button that opens the provider's own checkout page. We never see card numbers.
- Unpaid online bookings are cancelled after `PAYMENT_HOLD_MINUTES` (default 30) and the slot is released.

## Money rules in the code
- Amount comes from the service price on the server, never from the browser. It is stored in piasters (`amount_cents`).
- A payment is marked PAID only after the provider's webhook signature is verified and the amount and currency match what we requested. A mismatch is logged and not marked paid.
- Webhooks are idempotent. A repeat does nothing.
- Cancelling a paid booking, or a payment that arrives after the booking was cancelled, sets the payment to `REFUND_DUE`. **Refunds are manual**: the clinic (or the platform owner) refunds in the provider dashboard. There is no refund API call yet. Staff see "مستحق رد المبلغ" on the booking.
- Provider failure while starting a payment cancels the booking and tells the patient to choose cash or retry.

## Providers (`PAYMENT_PROVIDER`)
- `none` (default): online payment is off.
- `mock`: local sandbox with a fake checkout page and signed webhook. Refuses to start when `NODE_ENV=production`.
- `paymob`: Paymob Accept (Egypt). Each clinic chooses where its online money goes (`Organization.paymentDestination`):
  - `CLINIC` (default): the clinic's own Paymob account. The OWNER saves its keys with `PUT /payments/organizations/:org/account` (`publicKey`, `secretKey`, `hmacSecret`, `integrationIds`). Secrets are AES-256-GCM encrypted at rest with `PAYMENT_CREDENTIALS_KEY` (32 bytes, base64; the API refuses to start in paymob mode without it) and never returned. `GET` shows only a key hint, `DELETE` removes the account and turns online payment off. Paymob calls `PUBLIC_API_BASE_URL/payments/webhook/paymob/:organizationId`, verified with that clinic's HMAC secret. Money goes straight to the clinic, no platform payout.
  - `PLATFORM`: the platform owner's account, from env `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_IDS` (comma list), `PAYMOB_HMAC_SECRET`. Webhook: `/payments/webhook/paymob-platform`. Only a platform administrator can switch a clinic to it (`PUT /payments/admin/organizations/:org/destination` `{"destination":"PLATFORM"|"CLINIC"}`), because the platform then holds the money and owes the clinic a payout (manual, outside the code). The clinic OWNER can always switch back to `CLINIC` (`PUT /payments/organizations/:org/destination`).
  - Switching turns off online payment on the clinic's services (the clinic opts in again). Existing payments keep the destination they were created with, and a webhook only settles payments of its own destination and clinic.
  - Other env: optional `PAYMOB_BASE_URL` (default https://accept.paymob.com), `PUBLIC_API_BASE_URL`, `PAYMENT_RETURN_URL`.
  Sources read: create intention https://developers.paymob.com/paymob-docs/api-reference/intention-api/create-intention ; HMAC for the transaction callback https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback ; HMAC sent as the `hmac` query parameter https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac ; base URL and checkout URL pattern from Paymob's own integration guide on GitHub https://github.com/paymobaccept/paymob-ai-integration-skill/blob/main/skills/paymob-integration/references/intention-api.md (secondary to their docs site).
  **Status: not run against a real Paymob account.** The HMAC string is tested against the example in their docs, and the intention request against a local fake server. Their sandbox with real test keys is the first thing to do before going live.
- Another provider (Fawry, Kashier, ...) means one new class implementing `PaymentProvider` in `apps/api/src/payments/payment.provider.ts`.

## Turning it on for a service
`POST /bookings/organizations/:org/branches/:branch/services/:serviceId/online-payment` with `{"enabled": true}` (OWNER or MANAGER). Refused unless the price is verified. The web owner screen has this switch per service.

## Open before real money
- Decided by the user: the clinic refunds and pays refund fees; the clinic's own account is the default, platform account is the option. Refunds stay manual in the provider dashboard (status REFUND_DUE). For PLATFORM clinics the platform refunds and must recover the cost from the clinic in the payout (not coded).
- Paymob account approval, KYC per clinic, and fees (read their current pricing, not assumed here).
- Owner screen exists on the web (/staff, clinic-wide OWNER, button "الدفع الأونلاين"): enter or replace the clinic's Paymob keys, delete them, go back to CLINIC destination, switch online payment per service. Mobile app has no such screen. The admin switch to PLATFORM is API only (`PUT /payments/admin/organizations/:org/destination`), no screen.
- Payout accounting for PLATFORM clinics is not built.
- Idempotent replay of an online booking request returns the booking without a new checkout link (the patient can re-book).
- Legal and tax review. No online payment has been made with real money.

## Screens (0.22.0)
Owner: web /staff "الدفع الأونلاين" and mobile staff tab "الدفع" (clinic-wide owner only). Admin: web /admin "الدفع ودليل الأماكن" and mobile admin tab "الدفع". The mobile screens are typechecked only.
