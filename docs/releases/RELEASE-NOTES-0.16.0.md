# 0.16.0
Payment choice: cash at the clinic (default) or online. See docs/PAYMENTS.md.

API: `paymentMethod` on booking, `payments` table (migration 20261126060000_payments), provider interface with mock and Paymob adapters, signed webhooks, unpaid-online expiry, refund-due marking, clinic opt-in endpoint, directory `onlinePaymentAvailable`. The services list now hides unverified prices (it showed them before).
Web and app: payment choice on the booking form, pay-now button, payment status on the manage page and staff lists.
Tests: 51 integration tests (7 new payment tests).
Not run: real Paymob (sandbox or live), real card payment, refunds, Docker, native app run.
