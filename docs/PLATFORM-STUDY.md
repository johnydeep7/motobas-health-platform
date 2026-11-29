# Platform study: ideas for Motobas and its villages

Written in our own words. No code, text or branding was copied. Each row lists only a feature seen on a page I actually opened (URL given).
"Small town" means Metoubes and the villages around it (low typing comfort, phone-first, WhatsApp everywhere, long trips).

| Platform | Feature (source) | Fits Metoubes and villages? | Free to build? | Decision in v0.15.0 |
|---|---|---|---|---|
| Zocdoc | Real-time availability, search by location, office photos, verified reviews, instant booking (https://www.zocdoc.com/patient-help/en/articles/8724654-how-does-zocdoc-work) | Availability and clear profiles: yes. Insurance filter: no, private insurance is rare here. | Yes (our own database) | Adopted: public provider page, "next available" on cards. Insurance filter skipped. |
| Practo | Real-time slots, automatic notifications to patient and doctor, a call option when a practice does not take bookings (https://help.practo.com/practo-search/what-is-practo-instant/) | Yes, call button matters most for villages | Yes. Telegram or webhook for messages. | Adopted: booking reminder 24 h before the visit. Call button kept on every card. |
| Doctolib | Patient moves or cancels online until a cutoff before the visit; after the cutoff they phone (https://doctolibpatient.zendesk.com/hc/de/articles/14141937839516-I-want-to-move-my-appointment) | Yes. Frees slots when a patient cannot travel. | Yes | Adopted: reschedule and cancel by link, cutoff 2 h (setting CHANGE_CUTOFF_HOURS). After it, the page shows the clinic phone. |
| Healthgrades | Reviews policy: guidelines, flagging, no paying for good reviews or removal of bad ones (https://www.healthgrades.com/about/patient-reviews) | Policy yes. Reviews feature itself: too early, few users. | Policy text free; moderation costs staff time | Adopted as a plain policy page (/trust). Reviews not built. |
| Docplanner | Provider profile plus slots, confirm, move or cancel by message. Seen only in a third-party review, not primary (https://www.itechguides.com/products/docplanner/) | Same as above | n/a | Nothing taken beyond what Practo and Doctolib already showed. |
| Vezeeta | Browse by specialty and area, clinic visit, home visit, call or video (https://www.vezeeta.com/en). I did not verify pay-at-clinic. | Specialty plus area browsing: yes, and village chips are the key part. Video: not now. | Yes | Adopted: village chips, search by village name. Video not built. |
| One Medical | Same-day and next-day booking in the app, paid membership (https://health.amazon.com/onemedical/) | Membership: no. | No (needs billing) | Not adopted. The "next available" idea was taken from Zocdoc. |
| Hello Doctor | Not verified. The only match I found may be a different product (App Store "HelloDoc"). | Unknown | Unknown | Not used. |

## Built in v0.15.0
- `GET /directory/villages`, village chips on web and in the app, search by village or district name (covers the surrounding villages).
- `GET /directory/services/:id` public profile. A price shows only when the clinic confirmed it (`priceVerifiedAt`). Otherwise the page says to ask the clinic.
- `nextSlotAt` on every directory card.
- Reminder 24 h before a confirmed visit (REMINDER_HOURS), one per start time, through the existing outbox, so it uses Telegram or the webhook.
- `POST /bookings/manage/reschedule`, cutoff on public reschedule and cancel (`409 TOO_LATE_TO_CHANGE` with the clinic phone).
- Manage link: the confirmation page gives a link with the secret after `#` (the browser never sends that part to the server) and a WhatsApp share button that carries only the booking reference.
- `/trust` page. The reviews rules in it are a draft policy for the owner to approve. No reviews exist yet.

## Not built, with reason
- Waitlist: with few doctors in a village, the clinic phone and rescheduling cover it. Revisit when a clinic has full days.
- Insurance filter: rare locally.
- Reviews: need moderation staff and enough patients first.
- Distance sorting: needs coordinates for each village. Village chips cover the need now.
- Online payment: added in 0.16.0 as an option next to cash at the clinic (docs/PAYMENTS.md).
