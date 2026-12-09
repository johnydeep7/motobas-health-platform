# 0.43.1

## The admin's own records say who acted

0.43.0 let the owner cancel and delete any booking from `/admin/manage`. This release closes the small gaps that
release left open, without touching what a patient or a clinic sees.

- **The booking event names the administrator.** A cancellation written by an admin used to leave `actor_user_id`
  empty, so the patient timeline read it as a system event. The event now carries the administrator's id in a new
  `actor_platform_admin_id` column, and the audit row keeps saying `ADMIN`.
- **Any payment keeps the booking.** Deletion was refused only for a `PAID` or `REFUND_DUE` payment. It is now refused
  for every payment row except a `FAILED` attempt, so a pending or refunded payment cannot disappear with the booking.
- **One API client for every panel page.** The admin and staff pages each carried their own copy of the JSON call
  and its CSRF token; they now share one client, so a page only says which API path it talks to.
- **The booking lists share their helpers.** The admin list and the staff list now use one date-range reader, one page
  size and one payment shape instead of repeating them, which brings duplication on new code back under the 3% gate.
- **The web build's `tsconfig.tsbuildinfo` is no longer committed.** It changes on every build and would have polluted
  every later diff.

Tests: one more integration case for a pending payment that keeps the booking, and one assertion that the cancellation
event carries the administrator.
