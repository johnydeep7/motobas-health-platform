# 0.55.0

## One switch per facility: does a booking confirm instantly, or wait for the clinic?

The owner asked for this as a choice on the institution rather than a per-service edit: «ظبطها زي اختيار كدا المؤسسة
اللي تقبل ولا اتوماتيك». The per-service setting stays, but it is no longer the thing a person has to find.

### What it adds

- On every organisation card in «المنشآت والفروع», a control named «قبول الحجز» with two states, «تلقائي» and «يحتاج
  تأكيد من العيادة», each with the sentence a patient would experience: «المريض بياخد ميعاد مؤكد على طول» and «المريض
  بيبعت طلب، والاستقبال يأكد الميعاد».
- Choosing one applies to every service of that facility that takes bookings, in a single transaction, and is audited
  as `ORGANIZATION_BOOKING_ACCEPTANCE_UPDATED` the same way a per-service change is audited.
- A contact-only service is left alone: a facility saying «تلقائي» does not turn a phone-only service into an online
  one.
- The state is read from the services themselves, never from a stored label, so the switch cannot claim something the
  services do not do. Services that disagree are shown as exactly that, with neither state pressed and a line saying so;
  choosing one resolves them.
- `organizations.booking_acceptance` records the last stated policy and is the default a service added later inherits,
  so a facility that chose «تلقائي» does not quietly grow request-only services. Null means no policy was ever stated,
  and every existing facility keeps behaving exactly as its services say until someone touches the switch.
- `PATCH /platform-admin/manage/organizations/{id}/booking-acceptance` with `{ acceptance: "AUTO" | "CONFIRM" }`.

### Tests

Four API integration cases against a real database: the switch changes every bookable service of one facility and
leaves the contact-only one and the other facility alone, with the audit row's exact metadata; switching back restores
instant confirmation and a service added afterwards follows the facility's policy; a facility with no stated policy is
untouched; an unknown facility, an unknown value and an anonymous caller are refused. Four web cases: all-confirm,
disagreement shown as disagreement, contact-only ignored, and the one call the control makes.
