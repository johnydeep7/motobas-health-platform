# 0.22.0

- Mobile owner payments screen (tab "الدفع" for a clinic-wide owner): connect the clinic's own Paymob keys (write-only), delete them, back to clinic destination, per-service online payment toggle.
- Mobile admin screen "الدفع": per-clinic destination switch (CLINIC or PLATFORM), admin only.
- Both reuse the existing server rules (price must be verified, account must be connected, PLATFORM is admin only).
- Checked: typecheck for mobile and web, full API suite, web admin screens in Chrome at 360px. Mobile screens are typechecked only, not run on a device or in a simulator.
