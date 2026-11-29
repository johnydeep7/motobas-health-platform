# Implementation Gates v1.0

## Gate 1 — UX and scope
- [ ] Arabic RTL wireframes reviewed at 360px and desktop widths.
- [ ] Patient booking journey tested without account creation.
- [ ] Pending request language clearly differs from confirmed booking.
- [ ] Reception daily workflow tested with a real clinic receptionist.
- [ ] Service-specific lab/radiology request flows reviewed with providers.

## Gate 2 — Database and API
- [ ] Prisma schema validated and generated against pinned Prisma version.
- [ ] SQL constraints applied and migration rollback reviewed.
- [ ] Tenant/branch scoping tests cover every provider endpoint.
- [ ] Booking idempotency and concurrent capacity tests pass.
- [ ] API contract reviewed before frontend integration.

## Gate 3 — Security and privacy
- [ ] Threat model completed.
- [ ] Egyptian legal review of personal/health data processing completed.
- [ ] Consent purposes and message channels are independently recorded.
- [ ] Data retention/deletion policy approved.
- [ ] Authentication, session revocation, rate limiting, CSRF/CORS, and password reset tested.
- [ ] Logs contain no passwords, access tokens, full message bodies, or unnecessary health data.

## Gate 4 — Operations and launch
- [ ] Production provider verification workflow staffed.
- [ ] Backups and restore drill completed.
- [ ] Monitoring and alerting active.
- [ ] SMS and official WhatsApp provider contracts/templates/webhooks validated.
- [ ] At least one pilot provider per activated booking workflow has trained staff.
- [ ] Support process and cancellation/no-show policies published.
