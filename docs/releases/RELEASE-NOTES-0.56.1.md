# 0.56.1

## The hour a patient picked is on the screen, and the desk can confirm from the day it is looking at

An end-to-end audit of the patient and clinic screens on the live site found five defects. Each one is a screen saying
something the data behind it did not say, or a control that could not be reached on a phone.

### What it fixes

- **The time is on the booking form and on the confirmation.** A link from «مواعيد متاحة النهاردة» names an hour, and
  the request carried it while the page showed only the day: «اليوم المطلوب (غير مؤكد بعد): الثلاثاء، ١٥ ديسمبر ٢٠٢٦»
  with no 10:20. The form now says «الوقت المطلوب: ١٠:٢٠ ص» and the confirmation repeats it with
  «الميعاد النهائي بتأكده العيادة على رقمك». A direct booking says «الميعاد المختار» as soon as a slot is picked.
- **A pressed hour no longer survives a change of day.** The request used to send the hour from the link even after the
  patient picked another day, so asking for Thursday could book Tuesday's time. Changing the day drops the hour and the
  request falls back to that day's own placeholder.
- **The teal button is no longer a teal box.** `.manage-panel a` painted the brand colour over every `.btn` inside a
  panel, so «حجوزاتي · افتح الحجز دون رمز» was `rgb(15,107,102)` on `rgb(15,107,102)`. The rule now leaves buttons to
  their own kind, which also repairs the ghost links and the orange «ادفع» button on the same screens.
- **The day screen stops saying it is empty when it is not.** The empty state was drawn from the list under the
  next-patient card, which is empty on any day with exactly one confirmed booking. It is drawn from the day now.
- **«تأكيد» on a request, on the day screen.** A pending request offered only «اتصل» and «تذكير», so reception had to
  leave the day screen to do the day's main job. The button opens the service's open slots for the day the patient
  asked for, pre-filled, and confirms in one tap. Owner, manager and reception hold it; a doctor does not, because the
  API does not give them that action.
- **The panel's tab bar fits a 390 phone.** It scrolled sideways behind a mask and clipped whichever item was at the
  edge. The three-way switch (شاشة اليوم / كل الحجوزات / كل الحالات) now shares the first row and everything else wraps
  under it, so nothing is off-screen and nothing is faded out.
- **The patient's name and the status badge are separate boxes** on a day card, so the badge cannot sit on the time
  underneath it.

`GET /bookings/organizations/{org}/branches/{branch}/day` now returns `branchServiceId` on each booking. It is additive:
the mobile app and every existing caller keep working, and it is what lets the day screen load the right slots without
a second lookup.

### Tests

Two new day-screen cases (a single confirmed booking is not an empty day; confirming a request from the day screen
loads the slots and posts `/confirm`), one that a role without the action does not see the button, and two booking-page
cases (the pressed time is shown and sent; it is dropped when the day changes). The web suite is 585 cases, all passing,
and both typechecks and both production builds are clean.

### Not touched

The doctor profile and booking-to-doctor assignment, the desktop admin hub navigation and the map, all waiting on
product decisions.
