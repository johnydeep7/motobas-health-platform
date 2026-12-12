# 0.17.0: payments go to the doctor's account (or the platform's, per clinic)
- Per-clinic payment destination: CLINIC (default, own Paymob keys, encrypted at rest) or PLATFORM (admin only).
- Owner-only account endpoints, per-clinic webhook URL, platform webhook URL.
- Cross-clinic and cross-destination settlement blocked.
- Tests: 57 integration tests pass (mock provider and a local fake Paymob). Not run against real Paymob. No owner or admin screen yet.
See docs/PAYMENTS.md.
