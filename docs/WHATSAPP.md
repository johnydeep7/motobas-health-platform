# WhatsApp for the patient (built, switched off)

The platform can tell a patient about a booking on WhatsApp. It is **built and switched off**: `WHATSAPP_ENABLED`
ships `false`, no number is opened, no Meta account is created and nothing is paid. While the switch is off every
patient message is queued and shown in the admin panel as «مشتبك» — held, not lost — so the owner can see the queue
and the bill it would become before he decides.

This page is the whole picture: what the numbers are, what was built, and what is still unproven.

## What it costs (Meta's own rate card)

Source: [Pricing on the WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/pricing), and the
USD rate card the page links to (effective **1 October 2026**, read 27 December 2026). Meta charges **per delivered
message**, by the message category and the recipient's country code. Messages a patient sends to the clinic are free.

Egypt (+20), per delivered message, in USD:

| Category | Rate | What it is |
| --- | --- | --- |
| Marketing | 0.0644 | Promotional templates (offers, win-back) |
| **Utility** | **0.0036** | Booking confirmations, appointment reminders — what this feature sends |
| Authentication | 0.0036 | One-time codes |
| Authentication-international | 0.065 | Codes from a business based outside Egypt |
| Service | 0.0036 | Free-form replies inside the 24-hour customer window |
| Meta Business Agent | $2.00 / 1M tokens | Meta's own AI agent replies (not used here) |

Egypt utility volume tiers (same rate card): 0–100,000 messages a month at 0.0036; 100,001–1,000,000 at 0.0034;
1,000,001–4,500,000 at 0.0032; 4,500,001–40,000,000 at 0.0031. Tiers reset monthly. A clinic in Mutubas will never
leave the first tier.

**Free allowances.** There is no free monthly allowance for utility templates. Two things are free:

- **1,000 service messages a month per business phone number** (replies inside the customer window, reset monthly, no
  roll-over). As of 1 October 2026 Meta charges for service messages after that 1,000, and a utility template sent
  inside an open customer window is charged too.
- **The free entry point window**: a patient who arrives from a click-to-WhatsApp ad and gets a reply opens a window
  (up to 7 days) in which marketing, utility, authentication and service messages are not charged.

**Fixed monthly fees.** None from Meta for the Cloud API or for a WhatsApp Business Account. The costs around it are
the owner's time (business verification, template review) and — if a provider sits in front of Meta — that provider's
own fee, which is why this is built directly against the Cloud API.

### What a clinic would cost

Two messages per booking (confirmation + the 24-hour reminder), all utility, at 0.0036:

| Bookings a month | Messages | Cost / month (USD) | ≈ EGP / month |
| --- | --- | --- | --- |
| 50 | 100 | 0.36 | ≈ 19 |
| 300 | 600 | 2.16 | ≈ 116 |
| 1,000 | 2,000 | 7.20 | ≈ 386 |

The third message — «دورك قرّب» — is optional and adds one message per visit that uses the queue. A 300-booking
clinic that sends all three pays 0.0036 × 900 = **3.24 USD ≈ 174 EGP a month**.

The EGP column is an approximation at about 53.6 EGP to the dollar; Meta bills Egypt in US dollars and publishes no
EGP rate card. Any local tax Meta adds on the invoice is on top of these list rates and is not shown here.

### What it costs to start

- **Business verification**: free (documents about the business, reviewed by Meta). It is what raises the sending
  limit and is required before other businesses can be messaged; a business that only messages its own patients can
  start on the unverified limit.
- **A phone number**: a number that can receive a code and is not already on WhatsApp (or one migrated from the
  WhatsApp Business app). Meta charges nothing for the number itself.
- **A payment method in Meta's Billing Hub**: needed to send templates at all, and required for service messages past
  the free 1,000. Without one, Meta delivers inside the free tier only.
- **Template approval**: free, and reviewed by Meta. Utility templates usually clear within a day; a rejection is a
  wording problem, not a fee.

### The free alternatives, honestly

| Way | Cost | What it gives, and what it does not |
| --- | --- | --- |
| Reception sends on WhatsApp Web by hand | Free | Works today, no approval, no template. It is a person's minute per booking, it stops when the desk is busy, and nothing is recorded as sent. |
| A `wa.me` link the patient taps | Free | One tap opens the patient's own WhatsApp with the clinic's message ready. Nothing is delivered automatically, and it needs the patient to be on the page. |
| Browser push (already built) | Free | The evening-before and one-hour reminders, plus «فاضل ٣ على دورك», with no account and no number — but only for a patient who subscribed from that browser. |
| Local SMS | Paid per message | Reaches every phone. Priced per message by the gateway, no template review, but no delivery/read signal and a much lower ceiling on what a message can say. |
| **WhatsApp Cloud API (this)** | **0.0036 per message** | Automatic, arrives in the app the patient already uses, with delivery status. Needs the number, the verification, the payment method and template approval. |

## What was built

- `apps/api/src/messaging/whatsapp/whatsapp.config.ts` — the switch (`WHATSAPP_ENABLED`, default `false`), the phone
  number id, the token, the Graph version, and the list of settings still missing when the switch is on.
- `whatsapp.templates.ts` — the four Arabic templates submitted for approval: `booking_received_ar`,
  `booking_confirmed_ar`, `booking_reminder_ar`, `queue_soon_ar`. All `UTILITY`, all `ar`, each with the exact body,
  what every `{{n}}` carries, and sample values for the review screen.
- `whatsapp.provider.ts` — one interface (`PatientWhatsAppChannel`) and one implementation (Meta Cloud API). The send
  refuses to build a request when the settings are incomplete, and maps Meta's answers into "retry" and "do not retry"
  (unreachable number, unapproved template, bad token).
- `whatsapp.service.ts` — turns an outbox event and a booking into the message, and gives the panel its copy.
- `outbox.dispatcher.ts` — WhatsApp is tried first when the switch is on and the event has a template. When nothing can
  deliver, the row is **held** (`WHATSAPP_HELD`) instead of being written off; turning the switch on releases the last
  24 hours of held messages and closes older ones (`WHATSAPP_HELD_STALE`) so a reminder for a passed appointment is
  never sent.
- `«دورك قرّب»` is now queued by the dispatcher itself (`enqueueQueueSoon`), so it reaches a patient with no browser
  open as well, and the queue is the one place that knows what is waiting.
- The admin panel («حالة الأتمتة») shows the switch, the missing settings, the number of held messages and the Arabic
  text of every template.

## Turning it on (when the owner approves the cost)

1. Create the WhatsApp Business Account and the app in Meta's dashboard, verify the business, add the payment method.
2. Open a business phone number and take its **phone number id** and a permanent **System User token**.
3. Submit the four templates from `whatsapp.templates.ts` in WhatsApp Manager, category `UTILITY`, language `ar`.
4. Set on the API: `WHATSAPP_ENABLED=true`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`.
5. Watch «حالة الأتمتة»: the switch reads «شغال», the held queue drains, and the first sends appear in Meta's own
   message log.

## Still unproven

- No message has ever been sent through Meta from this code: there is no account, no number and no token. The provider
  is proven against a stub (request shape, error mapping, and that nothing is called while the switch is off), not
  against Meta.
- Delivery receipts (Meta's status webhooks) are not consumed yet: a send records Meta's message id and nothing more.
- Template approval is not guaranteed for any of the four bodies; Meta may ask for wording changes, and a change means
  a re-submission.
- The EGP figures above are a conversion of Meta's USD rates, not a price Meta publishes.
